import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AdminShell } from "@/components/admin/AdminShell";
import { StatTile } from "@/components/admin/StatTile";
import { adminLogoutAction } from "@/lib/admin/actions";

const route = vi.hoisted(() => ({ pathname: "/admin" }));

vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));
vi.mock("@/lib/admin/actions", () => ({ adminLogoutAction: async () => {} }));

const shell = () => renderToStaticMarkup(<AdminShell>{<p id="page">Page body</p>}</AdminShell>);

/** The opening tag of the link to `href`. */
const link = (html: string, href: string) => new RegExp(`<a [^>]*href="${href}"[^>]*>`).exec(html)?.[0] ?? "";

function findElements(node: ReactNode, type: string): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap((child) => findElements(child, type));
  if (!isValidElement<Record<string, unknown> & { children?: ReactNode }>(node)) return [];
  const own = node.type === type ? [node.props] : [];
  return [...own, ...findElements(node.props.children, type)];
}

beforeEach(() => {
  route.pathname = "/admin";
});

describe("AdminShell", () => {
  it("brands the area as a demo and says the orders are test data", () => {
    const html = shell();
    expect(html).toContain("Faresolution Admin (Demo)");
    expect(html).toContain("Every order here is demo test data");
  });

  it("links to the dashboard and the orders list from a labelled nav", () => {
    const html = shell();
    expect(html).toMatch(/<nav aria-label="Demo admin"/);
    expect(html).toMatch(/<a [^>]*href="\/admin"[^>]*>Dashboard<\/a>/);
    expect(html).toMatch(/<a [^>]*href="\/admin\/orders"[^>]*>Orders<\/a>/);
  });

  it.each([
    ["/admin", "page", null],
    ["/admin/orders", null, "page"],
    ["/admin/orders/abc", null, "true"],
  ])("marks the current item on %s", (pathname, dashboard, orders) => {
    route.pathname = pathname;
    const html = shell();
    const current = (tag: string) => /aria-current="([^"]*)"/.exec(tag)?.[1] ?? null;
    expect(current(link(html, "/admin"))).toBe(dashboard);
    expect(current(link(html, "/admin/orders"))).toBe(orders);
  });

  it("logs out with a form that posts to the logout action", () => {
    const [form, ...others] = findElements(AdminShell({ children: null }), "form");
    expect(others).toHaveLength(0);
    expect(form.action).toBe(adminLogoutAction);
    expect(shell()).toMatch(/<button type="submit"[^>]*>Log out<\/button>/);
  });

  it("keeps its chrome out of print and leaves the page unwrapped after it", () => {
    const html = shell();
    expect(html).toMatch(/^<div [^>]*class="[^"]*print:hidden[^"]*">/);
    // A sibling of the chrome: a printable record must stay a direct child of <main>.
    // (React appends its form-replay script after it.)
    expect(html).toMatch(/<\/div><p id="page">Page body<\/p>(<script>[\s\S]*<\/script>)?$/);
  });
});

describe("StatTile", () => {
  const tile = (props: Partial<Parameters<typeof StatTile>[0]> = {}) =>
    renderToStaticMarkup(<StatTile label="Total demo orders" value="12" {...props} />);

  it("pairs its label and value as a term and its description", () => {
    expect(tile()).toMatch(/<dt class="type-label[^"]*">Total demo orders<\/dt><dd [^>]*>12<\/dd>/);
  });

  it("adds an explanation when given one", () => {
    expect(tile()).not.toContain("type-meta");
    expect(tile({ hint: "Every test order." })).toMatch(/<dd class="type-meta[^"]*">Every test order\.<\/dd>/);
  });

  it("gives each tone its own accent and leaves the text in ink", () => {
    const accents = (["default", "success", "warning", "danger"] as const).map(
      (tone) => /^<div class="([^"]*)"/.exec(tile({ tone }))?.[1],
    );
    expect(new Set(accents).size).toBe(4);
    for (const tone of ["success", "warning", "danger"] as const) {
      expect(tile({ tone })).toMatch(/<dd class="[^"]*text-navy[^"]*">12<\/dd>/);
    }
  });
});
