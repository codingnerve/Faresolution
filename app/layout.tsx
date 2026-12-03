import type { Metadata } from "next";
import { Geist, Geist_Mono, Newsreader } from "next/font/google";
import { Toaster } from "sonner";
import { CompareTray } from "@/components/compare/CompareTray";
import { CartCatalogProvider } from "@/components/layout/CartCatalogProvider";
import { Footer } from "@/components/layout/Footer";
import { Header } from "@/components/layout/Header";
import { SearchIndexProvider } from "@/components/layout/SearchIndexProvider";
import { getCartCatalog } from "@/lib/cart/catalog";
import { getSearchIndex } from "@/lib/search/get-index";
import { OG_LOCALE } from "@/lib/seo";
import { SITE_NAME, SITE_URL } from "@/lib/utils";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME}: Find. Compare. Choose Better.`,
    template: `%s | ${SITE_NAME}`,
  },
  description:
    "Find the software that moves your business forward. Browse categories, compare products side by side and shortlist the right tools for your team.",
  applicationName: SITE_NAME,
  // Fallback for routes without their own metadata (such as the 404 page).
  // Pages set a complete Open Graph object through buildMetadata (lib/seo.ts),
  // which replaces this one: Next.js merges metadata shallowly.
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: OG_LOCALE,
  },
  twitter: { card: "summary" },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Built once from static data; no request-time APIs, so the shell prerenders.
  // Shared through context so every SearchBox reuses one serialised copy.
  const searchIndex = await getSearchIndex();
  // Same idea for the cart: product name/price/brand lookups built once here,
  // shared through context so cart-aware components never re-fetch products.
  const cartCatalog = await getCartCatalog();
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${newsreader.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col bg-surface font-sans text-ink">
        <SearchIndexProvider index={searchIndex}>
          <CartCatalogProvider catalog={cartCatalog}>
            <Header />
            <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col focus:outline-none">
              {children}
            </main>
            <Footer />
            <CompareTray />
            <Toaster />
          </CartCatalogProvider>
        </SearchIndexProvider>
      </body>
    </html>
  );
}
