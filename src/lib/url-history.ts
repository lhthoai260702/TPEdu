/**
 * Helpers for synchronizing in-page tabs, folders, and drill-down views
 * with the browser History API (pushState / popstate) so that native
 * browser Back buttons and Safari/Chrome swipe-back gestures navigate
 * to the previous view inside the app instead of exiting the site.
 */

export function pushUrlParams(
  updates: Record<string, string | null | undefined>,
  options?: { replace?: boolean }
): void {
  if (typeof window === "undefined") return;
  const current = new URL(window.location.href);
  const next = new URL(window.location.href);

  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined || value === "") {
      next.searchParams.delete(key);
    } else {
      next.searchParams.set(key, value);
    }
  }

  const currentStr = `${current.pathname}${current.search}${current.hash}`;
  const nextStr = `${next.pathname}${next.search}${next.hash}`;
  if (currentStr === nextStr) return;

  if (options?.replace) {
    window.history.replaceState(null, "", nextStr);
  } else {
    window.history.pushState(null, "", nextStr);
  }
}

export function getUrlSearchParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  return new URLSearchParams(window.location.search);
}
