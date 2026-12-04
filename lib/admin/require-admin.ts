import { redirect } from "next/navigation";
import { isAdminAuthenticated } from "./session";

/**
 * The admin gate. Call it first in every page under `app/admin/(protected)` and
 * in every admin Server Action (or check `isAdminAuthenticated()` there and
 * return a refusal). The layout's own check is not enough: layouts do not
 * re-run on navigation between their pages, they never run for actions, and a
 * page that does not call this is still rendered into the response a signed-out
 * request gets, even as the layout redirects it.
 *
 * Call it before reading any admin data. It is request-time work, so under
 * Cache Components it belongs behind `<Suspense>`.
 */
export async function requireAdmin(): Promise<void> {
  if (!(await isAdminAuthenticated())) redirect("/admin/login");
}
