"use client";

import { useLayoutEffect } from "react";

/** Reloads when `page` still holds a signed-in admin page, marked by `AdminShell`. */
export function reloadIfAdminRemains(page: Pick<Document, "querySelector">, reload: () => void): void {
  if (page.querySelector("[data-admin-chrome]")) reload();
}

/**
 * For the sign-in page. Logging out (or an expired session) arrives there without
 * a new document, and Cache Components keeps the admin pages that were open in it,
 * hidden but complete with customer details. Loading the sign-in page afresh drops
 * them and the router's copies. This is tidying only: access is decided on the
 * server. The effect runs again each time the kept sign-in page is shown.
 */
export function ReloadAfterAdmin() {
  useLayoutEffect(() => reloadIfAdminRemains(document, () => window.location.reload()), []);
  return null;
}
