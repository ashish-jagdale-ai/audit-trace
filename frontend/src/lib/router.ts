/**
 * Lightweight History API router for AuditTrace AI routes.
 *
 * Supports `/`, `/signin` (with `?mode=login|signup`), `/customize`, and
 * `/dashboard` with zero extra dependencies and full back/forward navigation.
 */

import type { AppRoute, SignInMode } from "../types/audit";

const VALID_ROUTES = new Set<AppRoute>(["/", "/signin", "/customize", "/dashboard"]);

/**
 * Parse the current browser pathname into a supported AppRoute.
 */
export function readCurrentRoute(): AppRoute {
  const raw = window.location.pathname.replace(/\/+$/, "") || "/";
  if (VALID_ROUTES.has(raw as AppRoute)) {
    return raw as AppRoute;
  }
  return "/";
}

/**
 * Read the requested auth tab mode from the current query string.
 */
export function readSignInMode(): SignInMode {
  const params = new URLSearchParams(window.location.search);
  return params.get("mode") === "signup" ? "signup" : "login";
}

export interface NavigateOptions {
  replace?: boolean;
  query?: string;
}

/**
 * Navigate via the History API while preserving optional query strings such as
 * `?mode=signup` or `?mode=login`.
 */
export function navigateTo(route: AppRoute, options?: NavigateOptions | boolean): void {
  const replace = typeof options === "boolean" ? options : Boolean(options?.replace);
  const query = typeof options === "object" && options?.query ? options.query.replace(/^\?/, "") : "";
  const target = query ? `${route}?${query}` : route;
  const current = `${window.location.pathname.replace(/\/+$/, "") || "/"}${window.location.search}`;
  if (current === target) return;
  if (replace) {
    window.history.replaceState({}, "", target);
  } else {
    window.history.pushState({}, "", target);
  }
  window.scrollTo({ top: 0, behavior: "auto" });
}
