import { isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AdminLoginPage from "@/app/admin/login/page";
import { AdminShell } from "@/components/admin/AdminShell";
import { ReloadAfterAdmin, reloadIfAdminRemains } from "@/components/admin/ReloadAfterAdmin";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin" }));
vi.mock("@/lib/admin/actions", () => ({ adminLoginAction: async () => ({}), adminLogoutAction: async () => {} }));

function contains(node: ReactNode, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((child) => contains(child, type));
  if (!isValidElement<{ children?: ReactNode }>(node)) return false;
  return node.type === type || contains(node.props.children, type);
}

/** A document that answers for the one selector, with or without a leftover admin page. */
const page = (left: boolean) => ({
  querySelector: (selector: string) => (left && selector === "[data-admin-chrome]" ? ({} as Element) : null),
});

describe("leaving the admin", () => {
  it("reloads the document when a signed-in admin page is still in it", () => {
    const reload = vi.fn();
    reloadIfAdminRemains(page(true), reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("leaves a clean document alone, so the reload happens once", () => {
    const reload = vi.fn();
    reloadIfAdminRemains(page(false), reload);
    expect(reload).not.toHaveBeenCalled();
  });

  it("finds the admin by a mark on the shell every signed-in page sits in", () => {
    expect(renderToStaticMarkup(<AdminShell>{null}</AdminShell>)).toMatch(/^<div [^>]*data-admin-chrome=""/);
  });

  it("is checked by the sign-in page, which itself never carries the mark", () => {
    expect(contains(AdminLoginPage(), ReloadAfterAdmin)).toBe(true);
    expect(renderToStaticMarkup(<AdminLoginPage />)).not.toContain("data-admin-chrome");
  });
});
