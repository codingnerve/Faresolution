import { Bookmark } from "lucide-react";
import Link from "next/link";
import { CartLink } from "@/components/cart/CartLink";
import { Container } from "@/components/ui/Container";
import { Logo } from "@/components/ui/Logo";
import { getCategoryTree, getIndustries } from "@/lib/data";
import { DesktopNav } from "./DesktopNav";
import { HeaderSearch } from "./HeaderSearch";
import { MobileNav } from "./MobileNav";
import { buildNavModel, vendorsLink } from "./navigation";

/**
 * Sticky site header. The header element is the positioning context for the
 * full-width mega menu and search panel, so nothing between it and those
 * panels may be positioned. No account links: there is no visitor sign-in, and the admin area is not linked.
 */
export async function Header() {
  const [tree, industries] = await Promise.all([getCategoryTree(), getIndustries()]);
  const nav = buildNavModel(tree, industries);

  return (
    // Height from --header-h (globals.css): border-box, so the bar inside is 1px less.
    <header className="sticky top-0 z-40 h-(--header-h) border-b border-line bg-surface">
      <a
        href="#main-content"
        className="sr-only rounded-md bg-navy px-4 py-2 text-sm font-medium text-white focus:not-sr-only focus:absolute focus:top-3 focus:left-4 focus:z-50"
      >
        Skip to content
      </a>
      <Container className="flex h-full items-center gap-2 sm:gap-4 xl:gap-6">
        <Link href="/" aria-label="Faresolution home" className="flex h-11 min-w-10 shrink-0 items-center rounded-sm">
          {/* The lockup shrinks on phones so the icon row fits beside it. */}
          <Logo markOnly className="min-[22.5rem]:hidden" />
          <Logo size="sm" className="hidden min-[22.5rem]:inline-flex sm:hidden" />
          <Logo showTagline className="hidden sm:inline-flex" />
        </Link>
        <DesktopNav nav={nav} className="hidden lg:block" />
        {/* Never shrinks, so the targets keep their size: 40px wide on phones, 44px tall below lg. */}
        <div className="ml-auto flex shrink-0 items-center sm:gap-1 max-lg:[&>a]:h-11 max-lg:[&>button]:h-11 sm:max-lg:[&>a]:w-11 sm:max-lg:[&>button]:w-11">
          <HeaderSearch />
          <Link
            href="/saved"
            aria-label="Saved items"
            title="Saved items"
            className="inline-flex size-10 items-center justify-center rounded-md text-ink transition-colors hover:bg-surface-alt"
          >
            <Bookmark aria-hidden="true" className="size-5" strokeWidth={1.75} />
          </Link>
          <CartLink />
          {/* No room beside the full bar below xl; the Resources menu carries it there. */}
          <Link
            href={vendorsLink.href}
            className="ml-2 hidden h-9 items-center rounded-md border border-line-strong px-3.5 text-sm font-medium text-ink shadow-card transition-colors hover:border-muted/60 hover:bg-surface-alt xl:inline-flex"
          >
            {vendorsLink.label}
          </Link>
          <MobileNav nav={nav} className="lg:hidden" />
        </div>
      </Container>
    </header>
  );
}
