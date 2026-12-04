import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/AdminNav";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { adminLogoutAction } from "@/lib/admin/actions";

/**
 * The chrome of the signed-in demo admin: brand, navigation, log out and the
 * reminder that it is all test data. It adds no wrapper around the page, so a
 * printable record stays a direct child of `<main>` (see globals.css), and the
 * chrome itself does not print.
 *
 * It checks nothing: every page inside must call `requireAdmin()`.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <>
      {/* The mark is how the sign-in page knows an admin page was left in the document (ReloadAfterAdmin). */}
      <div data-admin-chrome="" className="border-b border-line bg-surface-alt print:hidden">
        <Container className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
            <p className="text-sm font-semibold text-navy">Faresolution Admin (Demo)</p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <AdminNav />
              <form action={adminLogoutAction}>
                <Button type="submit" variant="secondary" size="sm">
                  Log out
                </Button>
              </form>
            </div>
          </div>
          <p className="type-meta mt-2">Test mode. Every order here is demo test data and no real money moves.</p>
        </Container>
      </div>
      {children}
    </>
  );
}
