"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { label: "Dashboard", href: "/admin" },
  { label: "Orders", href: "/admin/orders" },
];

/** "page" on the item's own page, "true" below it (an order under Orders). */
function currentFor(href: string, pathname: string | null): "page" | "true" | undefined {
  if (pathname === href) return "page";
  // Everything is below the dashboard's path, so it only matches itself.
  if (href !== "/admin" && pathname?.startsWith(`${href}/`)) return "true";
  return undefined;
}

function NavList({ pathname }: { pathname: string | null }) {
  return (
    <ul className="flex flex-wrap gap-1">
      {ITEMS.map(({ label, href }) => {
        const current = currentFor(href, pathname);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={current}
              className={cn(
                "inline-flex h-9 items-center rounded-md px-3 text-sm font-medium transition-colors",
                current ? "bg-navy text-white" : "text-ink hover:bg-surface",
              )}
            >
              {label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function CurrentNavList() {
  return <NavList pathname={usePathname()} />;
}

export function AdminNav() {
  return (
    <nav aria-label="Demo admin">
      {/* usePathname can suspend on routes with params that were not prerendered. */}
      <Suspense fallback={<NavList pathname={null} />}>
        <CurrentNavList />
      </Suspense>
    </nav>
  );
}
