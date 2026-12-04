/**
 * Backstop for the rule in `require-admin.ts`: the layout's gate does not keep a
 * page's output out of a signed-out response, so every admin page and route
 * handler has to check for itself, before anything else. This reads the source
 * (parsed, so comments and strings satisfy nothing) and demands one plain shape:
 *
 * - a page is `export default async function`, and its first statement is
 *   `await requireAdmin();`
 * - so is `generateMetadata`, where there is one
 * - a route handler starts the same way, or with
 *   `if (!(await isAdminAuthenticated())) return ...;`
 * - the order store is only touched inside a function that starts like that,
 *   and never from a layout, loading state or admin component; that covers a
 *   static import, `import()` and `require`, and it is never re-exported
 * - an inline `"use server"` function is an endpoint of its own, so it starts
 *   like a route handler, wherever it is declared
 * - nothing about admin or orders is cached or prerendered per parameter
 *
 * It cannot follow data read through some other module: keep admin reads in the
 * page that gates.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(__dirname, "../..");
const GATE_MODULE = "@/lib/admin/require-admin";
const SESSION_MODULE = "@/lib/admin/session";
const STORE_NAMES = ["orderStore", "createOrderStore"];
const HTTP_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"];
const METADATA_FUNCTIONS = ["generateMetadata", "generateViewport", "generateImageMetadata"];

type Kind = "page" | "route" | "other";

function parse(source: string): ts.SourceFile {
  return ts.createSourceFile("file.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

const specifierOf = (node: ts.ImportDeclaration) => (node.moduleSpecifier as ts.StringLiteral).text;
const isStoreModule = (specifier: string) => /(^|\/)(orders\/store|\.\/store)(\.[jt]s)?$/.test(specifier);

/** Local names of the value imports that `wanted` picks out. */
function imported(file: ts.SourceFile, wanted: (specifier: string, name: string) => boolean): Set<string> {
  const names = new Set<string>();
  for (const node of file.statements) {
    if (!ts.isImportDeclaration(node) || !node.importClause || node.importClause.isTypeOnly) continue;
    const specifier = specifierOf(node);
    const { name, namedBindings } = node.importClause;
    if (name && wanted(specifier, "default")) names.add(name.text);
    if (!namedBindings) continue;
    if (ts.isNamespaceImport(namedBindings)) {
      if (wanted(specifier, "*")) names.add(namedBindings.name.text);
      continue;
    }
    for (const element of namedBindings.elements) {
      if (!element.isTypeOnly && wanted(specifier, (element.propertyName ?? element.name).text)) {
        names.add(element.name.text);
      }
    }
  }
  return names;
}

function modifiers(node: ts.Node): readonly ts.Modifier[] {
  return ts.canHaveModifiers(node) ? (ts.getModifiers(node) ?? []) : [];
}
const has = (node: ts.Node, kind: ts.SyntaxKind) => modifiers(node).some((modifier) => modifier.kind === kind);

function unwrap(node: ts.Expression): ts.Expression {
  return ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node;
}

/** `await name()` where `name` is one of `names`. */
function isAwaitedCall(node: ts.Expression, names: Set<string>): boolean {
  const awaited = unwrap(node);
  if (!ts.isAwaitExpression(awaited)) return false;
  const call = unwrap(awaited.expression);
  return ts.isCallExpression(call) && ts.isIdentifier(call.expression) && names.has(call.expression.text);
}

function blockBody(node: ts.Node): ts.Block | null {
  const body = ts.isFunctionLike(node) ? (node as ts.FunctionLikeDeclaration).body : undefined;
  return body && ts.isBlock(body) ? body : null;
}

/** The string statements a body opens with, such as `"use server";`. */
function directives(body: ts.Block): string[] {
  const found: string[] = [];
  for (const statement of body.statements) {
    if (!ts.isExpressionStatement(statement) || !ts.isStringLiteral(statement.expression)) break;
    found.push(statement.expression.text);
  }
  return found;
}

function isInlineAction(node: ts.Node): boolean {
  const body = blockBody(node);
  return body !== null && directives(body).includes("use server");
}

/** `import(x)` or `require(x)`. */
function isLoadCall(node: ts.Node): node is ts.CallExpression {
  if (!ts.isCallExpression(node)) return false;
  const { expression } = node;
  return expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(expression) && expression.text === "require");
}

/** Whether `export ... from` hands out the order store, or something under its names. */
function reExportsStore(node: ts.ExportDeclaration): boolean {
  if (node.isTypeOnly || !node.moduleSpecifier) return false;
  const fromStore = isStoreModule((node.moduleSpecifier as ts.StringLiteral).text);
  const clause = node.exportClause;
  if (!clause || !ts.isNamedExports(clause)) return fromStore;
  return clause.elements.some(
    (element) => !element.isTypeOnly && (fromStore || STORE_NAMES.includes((element.propertyName ?? element.name).text)),
  );
}

function leaves(statement: ts.Statement): boolean {
  if (ts.isReturnStatement(statement) || ts.isThrowStatement(statement)) return true;
  if (!ts.isBlock(statement)) return false;
  const last = statement.statements.at(-1);
  return last !== undefined && leaves(last);
}

function problemsIn(source: string, kind: Kind): string[] {
  const file = parse(source);
  const problems: string[] = [];
  const gate = imported(file, (specifier, name) => specifier === GATE_MODULE && name === "requireAdmin");
  const session = imported(file, (specifier, name) => specifier === SESSION_MODULE && name === "isAdminAuthenticated");
  const data = imported(file, (specifier, name) => isStoreModule(specifier) || STORE_NAMES.includes(name));

  /** Whether the function checks for an admin before doing anything else. */
  function startsGated(node: ts.Node): boolean {
    const body = blockBody(node);
    if (!body || !has(node, ts.SyntaxKind.AsyncKeyword)) return false;
    const first = body.statements[directives(body).length];
    if (!first) return false;
    if (ts.isExpressionStatement(first)) return isAwaitedCall(first.expression, gate);
    // Route handlers and actions may refuse instead of redirecting.
    const mayRefuse = kind === "route" || isInlineAction(node);
    if (!mayRefuse || !ts.isIfStatement(first) || first.elseStatement) return false;
    const condition = unwrap(first.expression);
    return (
      ts.isPrefixUnaryExpression(condition) &&
      condition.operator === ts.SyntaxKind.ExclamationToken &&
      isAwaitedCall(condition.operand, session) &&
      leaves(first.thenStatement)
    );
  }

  const gatedExports = new Set<string>();
  const required = kind === "route" ? [...HTTP_METHODS, ...METADATA_FUNCTIONS] : METADATA_FUNCTIONS;

  for (const node of file.statements) {
    if (ts.isExportDeclaration(node) && reExportsStore(node)) problems.push("the order store is re-exported");
    if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      const clause = node.exportClause;
      if (!clause || !ts.isNamedExports(clause)) problems.push("`export *` hides what is exported");
      else {
        for (const { name } of clause.elements) {
          if ([...required, "default", "generateStaticParams"].includes(name.text)) {
            problems.push(`${name.text} must be declared here, not re-exported`);
          }
        }
      }
    }
    if (!has(node, ts.SyntaxKind.ExportKeyword)) continue;
    const declared = ts.isVariableStatement(node)
      ? node.declarationList.declarations.map((declaration) => declaration.name.getText(file))
      : ts.isFunctionDeclaration(node) && node.name
        ? [node.name.text]
        : [];
    if (declared.includes("generateStaticParams")) problems.push("generateStaticParams prerenders admin pages");
    const isDefault = has(node, ts.SyntaxKind.DefaultKeyword);
    for (const name of declared) {
      if (isDefault || !required.includes(name)) continue;
      if (ts.isFunctionDeclaration(node) && startsGated(node)) gatedExports.add(name);
      else problems.push(`${name} must be a function that checks for an admin first`);
    }
  }

  if (kind === "page") {
    const page = file.statements.find(
      (node) => ts.isFunctionDeclaration(node) && has(node, ts.SyntaxKind.DefaultKeyword),
    );
    if (!page || !startsGated(page)) {
      problems.push("the page must be `export default async function` starting with `await requireAdmin();`");
    }
  }
  if (kind === "route" && !HTTP_METHODS.some((method) => gatedExports.has(method))) {
    problems.push("no gated HTTP method found");
  }
  if (kind === "other" && data.size > 0) problems.push("only a gated page or route handler may use the order store");

  /** `import()`, `require`: the store is for checked bodies of pages and handlers only. */
  function checkLoad(specifier: ts.Node | undefined, gated: boolean) {
    if (!specifier || !ts.isStringLiteralLike(specifier)) {
      if (!gated) problems.push("a computed import() or require hides what is loaded");
    } else if (isStoreModule(specifier.text) && (!gated || kind === "other")) {
      problems.push("the order store is loaded without a check");
    }
  }

  function walk(node: ts.Node, gated: boolean) {
    if (ts.isImportDeclaration(node)) return;
    if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      if (!node.isTypeOnly) checkLoad(node.moduleReference.expression, gated);
      return;
    }
    if (isLoadCall(node)) checkLoad(node.arguments[0], gated);
    if (ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression)) {
      if (node.expression.text.startsWith("use cache")) problems.push(`"${node.expression.text}" caches admin data`);
    }
    if (ts.isIdentifier(node) && data.has(node.text) && !gated && kind !== "other") {
      problems.push(`${node.text} is used outside a function that checks for an admin first`);
    }
    if (isInlineAction(node)) {
      if (!startsGated(node)) problems.push("an inline server action must check for an admin first");
      // Anyone can call it, however well the code around it is protected.
      gated = false;
    }
    if (ts.isFunctionLike(node) && startsGated(node)) {
      const body = blockBody(node)!;
      const check = directives(body).length;
      // Everything up to the body (parameter defaults) runs before the check,
      // and so does the refusal branch of a route handler's check.
      ts.forEachChild(node, (child) => {
        if (child !== body) return walk(child, gated);
        body.statements.forEach((statement, index) => {
          walk(statement, gated || index > check);
        });
      });
      return;
    }
    ts.forEachChild(node, (child) => walk(child, gated));
  }
  walk(file, false);

  return [...new Set(problems)];
}

function sourceFiles(directory: string): string[] {
  return readdirSync(path.join(ROOT, directory), { recursive: true, encoding: "utf8" })
    .map((entry) => `${directory}/${entry.replaceAll("\\", "/")}`)
    .filter((entry) => /\.(ts|tsx|js|jsx)$/.test(entry) && !/\.test\.[jt]sx?$/.test(entry));
}

const baseName = (file: string) => path.posix.basename(file).replace(/\.[jt]sx?$/, "");
const kindOf = (file: string): Kind =>
  baseName(file) === "page" ? "page" : baseName(file) === "route" ? "route" : "other";
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

describe("every protected admin entry point checks for itself", () => {
  const files = sourceFiles("app/admin/(protected)");

  it("finds the pages it is meant to scan", () => {
    expect(files).toContain("app/admin/(protected)/page.tsx");
    expect(files).toContain("app/admin/(protected)/orders/page.tsx");
    expect(files).toContain("app/admin/(protected)/orders/[orderId]/page.tsx");
  });

  it.each(files)("%s", (file) => {
    expect(problemsIn(read(file), kindOf(file))).toEqual([]);
  });

  it("has no other admin page or handler outside the protected group", () => {
    const outside = sourceFiles("app/admin").filter(
      (file) => !file.startsWith("app/admin/(protected)/") && ["page", "route", "default"].includes(baseName(file)),
    );
    expect(outside).toEqual(["app/admin/login/page.tsx"]);
  });

  it("has no generated metadata files, which would answer without a check", () => {
    const names = /\/(opengraph-image|twitter-image|icon|apple-icon|sitemap|robots|manifest)\d*\.[a-z]+$/;
    const all = readdirSync(path.join(ROOT, "app/admin"), { recursive: true, encoding: "utf8" });
    expect(all.map((entry) => `/${entry.replaceAll("\\", "/")}`).filter((entry) => names.test(entry))).toEqual([]);
  });

  it.each(sourceFiles("components/admin"))("%s does not read the order store", (file) => {
    expect(problemsIn(read(file), "other")).toEqual([]);
  });

  it.each([...sourceFiles("lib/admin"), ...sourceFiles("lib/orders"), ...sourceFiles("app/admin/login")])(
    "%s caches nothing",
    (file) => {
      expect(problemsIn(read(file), "other").filter((problem) => problem.includes("caches"))).toEqual([]);
    },
  );
});

describe("the scan itself", () => {
  const GATE = 'import { requireAdmin } from "@/lib/admin/require-admin";\n';
  const SESSION = 'import { isAdminAuthenticated } from "@/lib/admin/session";\n';
  const STORE = 'import { orderStore } from "@/lib/orders/store";\n';
  const GOOD_PAGE = "export default async function Page() { await requireAdmin(); return orderStore.listOrders(); }";
  const page = (body: string) => problemsIn(GATE + STORE + body, "page");
  const route = (body: string) => problemsIn(GATE + SESSION + STORE + body, "route");

  it("accepts a page that checks first", () => {
    expect(page(GOOD_PAGE)).toEqual([]);
    expect(page(`export async function generateMetadata() { await requireAdmin(); return {}; }\n${GOOD_PAGE}`)).toEqual(
      [],
    );
  });

  it.each([
    ["no check", "export default async function Page() { return orderStore.listOrders(); }"],
    ["only a comment", "export default async function Page() { /* await requireAdmin(); */ return null; }"],
    ["no await", "export default async function Page() { requireAdmin(); return null; }"],
    [
      "a read first",
      "export default async function Page() { const all = await orderStore.listOrders(); await requireAdmin(); return all; }",
    ],
    ["JSX first", "export default async function Page() { const title = <h1 />; await requireAdmin(); return title; }"],
    ["a conditional check", "export default async function Page() { if (Math.random()) await requireAdmin(); return null; }"],
    ["a read in a parameter default", "export default async function Page(all = orderStore.listOrders()) { await requireAdmin(); return all; }"],
    ["a read at module level", `const all = orderStore.listOrders();\n${GOOD_PAGE}`],
    ["an ungated sibling", `async function Totals() { return orderStore.getOrderStats(); }\n${GOOD_PAGE}`],
    ["ungated metadata", `export async function generateMetadata() { return {}; }\n${GOOD_PAGE}`],
    ["static params", `export function generateStaticParams() { return []; }\n${GOOD_PAGE}`],
    ["a cache directive", `"use cache";\n${GOOD_PAGE}`],
    ["a re-exported page", 'export { default } from "./elsewhere";'],
  ])("rejects a page with %s", (_, body) => {
    expect(page(body)).not.toEqual([]);
  });

  it("rejects a look-alike check from another module", () => {
    expect(problemsIn(`const requireAdmin = async () => {};\n${GOOD_PAGE}`, "page")).not.toEqual([]);
  });

  it("follows a renamed store import", () => {
    const source = `${GATE}import { orderStore as db } from "../../lib/orders/store";
      const all = db.listOrders();
      export default async function Page() { await requireAdmin(); return all; }`;
    expect(problemsIn(source, "page")).not.toEqual([]);
  });

  it("accepts a route handler that refuses first", () => {
    expect(
      route(
        "export async function GET() { if (!(await isAdminAuthenticated())) return new Response(null, { status: 401 }); return Response.json(await orderStore.listOrders()); }",
      ),
    ).toEqual([]);
    expect(route("export async function GET() { await requireAdmin(); return Response.json(1); }")).toEqual([]);
  });

  it.each([
    ["an ignored result", "export async function GET() { await isAdminAuthenticated(); return Response.json(1); }"],
    ["a check that carries on", "export async function GET() { if (!(await isAdminAuthenticated())) console.log(1); return Response.json(1); }"],
    ["an unawaited check", "export async function GET() { if (!isAdminAuthenticated()) return new Response(); return Response.json(1); }"],
    ["a read in the refusal", "export async function GET() { if (!(await isAdminAuthenticated())) return Response.json(await orderStore.listOrders()); return Response.json(1); }"],
    ["one ungated method", "export async function GET() { await requireAdmin(); return new Response(); }\nexport async function POST() { return new Response(); }"],
    ["an arrow handler", "export const GET = async () => new Response();"],
  ])("rejects a route handler with %s", (_, body) => {
    expect(route(body)).not.toEqual([]);
  });

  const withGate = (body: string) => problemsIn(GATE + SESSION + body, "page");
  const gatedPage = (body: string) => `export default async function Page() { await requireAdmin(); ${body} }`;

  it("accepts an inline server action that checks for itself", () => {
    expect(
      page(gatedPage('async function save() { "use server"; await requireAdmin(); await orderStore.listOrders(); } return save;')),
    ).toEqual([]);
    expect(
      page(
        gatedPage(
          'const save = async () => { "use server"; if (!(await isAdminAuthenticated())) return; await orderStore.listOrders(); }; return save;',
        ).replace(/^/, SESSION),
      ),
    ).toEqual([]);
  });

  it.each([
    ["no check", 'async function save() { "use server"; await orderStore.listOrders(); } return save;'],
    ["no check and no store", 'const ping = async () => { "use server"; return 1; }; return ping;'],
    ["a late check", 'async function save() { "use server"; const all = await orderStore.listOrders(); await requireAdmin(); return all; } return save;'],
    ["an ignored check", 'async function save() { "use server"; await isAdminAuthenticated(); return 1; } return save;'],
    ["a read in a parameter default", 'async function save(all = orderStore.listOrders()) { "use server"; await requireAdmin(); return all; } return save;'],
    ["no check, nested in a checked one", 'async function outer() { "use server"; await requireAdmin(); return async () => { "use server"; return orderStore.listOrders(); }; } return outer;'],
  ])("rejects a gated page with an inline server action with %s", (_, body) => {
    expect(page(SESSION + gatedPage(body))).not.toEqual([]);
  });

  it("accepts the store loaded dynamically inside a checked body, and a type re-export", () => {
    expect(withGate(gatedPage('const { orderStore: db } = await import("@/lib/orders/store"); return db.listOrders();'))).toEqual([]);
    expect(problemsIn('export type { OrderStats } from "@/lib/orders/store";', "other")).toEqual([]);
    expect(problemsIn('export { type OrderStats } from "@/lib/orders/store";', "other")).toEqual([]);
    expect(problemsIn('const icons = import("lucide-react"); type Store = typeof import("@/lib/orders/store");', "other")).toEqual([]);
  });

  const GOOD = "export default async function Page() { await requireAdmin(); return null; }";

  it.each([
    ["a dynamic import at module level", `const store = import("@/lib/orders/store");
${GOOD}`],
    ["a dynamic import in an ungated helper", `async function load() { return import("../../lib/orders/store"); }
${GOOD}`],
    ["a dynamic import before the check", 'export default async function Page() { const m = await import("@/lib/orders/store"); await requireAdmin(); return m; }'],
    ["a require", `const db = require("@/lib/orders/store");
${GOOD}`],
    ["an import-equals require", `import db = require("@/lib/orders/store");
${GOOD}`],
    ["a computed dynamic import", `async function load(name: string) { return import(name); }
${GOOD}`],
    ["a dynamic import in an inline action without a check", gatedPage('return async () => { "use server"; return import("@/lib/orders/store"); };')],
  ])("rejects a page with %s", (_, body) => {
    expect(withGate(body)).not.toEqual([]);
  });

  it.each([
    'export { orderStore } from "@/lib/orders/store";',
    'export { orderStore as db } from "../../lib/orders/store";',
    'export { createOrderStore } from "@/lib/orders/actions";',
    'export * from "@/lib/orders/store";',
    'export * as db from "@/lib/orders/store";',
    'const db = import("@/lib/orders/store");',
    'async function load() { await requireAdmin(); return import("@/lib/orders/store"); }',
    'const db = require("@/lib/orders/store");',
    'export async function save() { return 1; } async function ping() { "use server"; return 1; }',
  ])("rejects %s outside a page", (body) => {
    expect(problemsIn(GATE + body, "other")).not.toEqual([]);
    if (body.startsWith("export {") || body.startsWith("export *")) {
      expect(problemsIn(`${GATE}${body}
${GOOD}`, "page")).not.toEqual([]);
    }
  });

  it("rejects the store anywhere else", () => {
    expect(problemsIn(`${STORE}export default function Layout() { return null; }`, "other")).not.toEqual([]);
    expect(problemsIn('import type { OrderStats } from "@/lib/orders/store";', "other")).toEqual([]);
  });
});
