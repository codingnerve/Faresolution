import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Container } from "@/components/ui/Container";
import { adminLogoutAction } from "@/lib/admin/actions";
import { requireAdmin } from "@/lib/admin/require-admin";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Shows the admin chrome only to a signed-in admin and redirects anyone else.
 * This does not protect what is below: every page there must call
 * `requireAdmin()` itself, and so must every admin Server Action
 * (see `lib/admin/require-admin.ts`).
 */
async function AdminGate({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <>
      <div className="border-b border-line bg-surface-alt print:hidden">
        <Container className="flex items-center justify-between gap-4 py-3">
          <p className="type-label">Demo admin</p>
          <form action={adminLogoutAction}>
            <Button type="submit" variant="secondary" size="sm">
              Log out
            </Button>
          </form>
        </Container>
      </div>
      {children}
    </>
  );
}

/** The session is read from the request, so it streams in behind the static frame. */
export default function ProtectedAdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <Container className="py-10">
          <p className="type-body text-subtle">Checking your admin session&hellip;</p>
        </Container>
      }
    >
      <AdminGate>{children}</AdminGate>
    </Suspense>
  );
}
