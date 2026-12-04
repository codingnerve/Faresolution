import type { Metadata } from "next";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";
import { ReloadAfterAdmin } from "@/components/admin/ReloadAfterAdmin";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Container } from "@/components/ui/Container";
import { buildMetadata } from "@/lib/seo";

const title = "Demo admin sign in";
const description = "Sign-in for the operator of Faresolution's demo checkout, to look at test orders.";

// Not for visitors: noindex, out of the sitemap and with no canonical URL to offer.
export const metadata: Metadata = {
  ...buildMetadata({ title, description, path: "/admin/login", noindex: true, nofollow: true }),
  alternates: undefined,
};

export default function AdminLoginPage() {
  return (
    <>
      <ReloadAfterAdmin />
      <header className="border-b border-line bg-surface-alt">
        <Container width="narrow" className="py-8 sm:py-12">
          <Breadcrumbs items={[{ label: "Home", href: "/" }, { label: title }]} />
          <p className="type-label mt-6">Test mode</p>
          <h1 className="type-h1 mt-2 text-navy">{title}</h1>
          <p className="type-body mt-3 text-subtle">
            This is a demo admin account for looking at test orders. It is not a customer account system: shoppers
            don&rsquo;t sign in here, and there is nothing to register.
          </p>
        </Container>
      </header>

      <Container width="narrow" className="py-10 sm:py-14">
        <div className="max-w-md rounded-lg border border-line bg-surface p-5 shadow-card sm:p-7">
          <AdminLoginForm />
        </div>
      </Container>
    </>
  );
}
