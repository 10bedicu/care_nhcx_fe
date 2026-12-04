import { useLocation, useRouter } from "@tanstack/react-router";
import {
  type ComponentPropsWithoutRef,
  forwardRef,
  useCallback,
  useMemo,
} from "react";

/*
 * Navigation through the host's router (`@tanstack/react-router` is shared
 * with care_fe, see vite.config.mts). The plugin's URLs are built at runtime
 * and carry query strings, so these mirror care_fe's `HrefLink` and
 * `navigate({ href })` (care_fe/src/lib/router) and not the typed `Link`.
 */

function isAbsoluteUrl(url: string) {
  return /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(url);
}

/**
 * Makes `href` an app path (`/path?query#hash`). A relative `href`
 * (`claims/new?use=claim`) resolves against `currentHref`, as in the browser.
 * Returns `null` for a URL on another origin.
 */
function toAppHref(href: string, currentHref: string): string | null {
  if (href.startsWith("/") && !href.startsWith("//")) return href;
  const url = new URL(href, window.location.origin + currentHref);
  if (isAbsoluteUrl(href) && url.origin !== window.location.origin) {
    return null;
  }
  return url.pathname + url.search + url.hash;
}

export interface NavigateOptions {
  /** Replace the current history entry, not push a new one. */
  replace?: boolean;
}

/** Returns `navigate(href)`; a URL on another origin loads that page. */
export function useNavigate() {
  const router = useRouter();
  return useCallback(
    (href: string, { replace }: NavigateOptions = {}) => {
      const appHref = toAppHref(href, router.history.location.href);
      if (appHref === null) {
        window.location.assign(href);
        return;
      }
      void router.navigate({ href: appHref, replace });
    },
    [router],
  );
}

/** The query string of the current page; every value is a string. */
export function useQueryParams(): [Record<string, string>] {
  const searchStr = useLocation({ select: (location) => location.searchStr });
  const params = useMemo(
    () => Object.fromEntries(new URLSearchParams(searchStr).entries()),
    [searchStr],
  );
  return [params];
}

export interface HrefLinkProps extends ComponentPropsWithoutRef<"a"> {
  /** An app path, a relative URL or a URL on another origin. */
  href: string;
  replace?: boolean;
}

/**
 * A plain anchor whose left click goes through the router, so the page does
 * not reload. Other clicks (new tab, modifier keys) keep the browser default.
 */
export const HrefLink = forwardRef<HTMLAnchorElement, HrefLinkProps>(
  function HrefLink({ href, replace, onClick, ...props }, ref) {
    const navigate = useNavigate();
    return (
      <a
        {...props}
        href={href}
        ref={ref}
        onClick={(event) => {
          onClick?.(event);
          const isPlainLeftClick =
            !event.defaultPrevented &&
            event.button === 0 &&
            !(props.target && props.target !== "_self") &&
            !(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey);
          if (!isPlainLeftClick) return;
          event.preventDefault();
          navigate(event.currentTarget.href, { replace });
        }}
      />
    );
  },
);

/** The claims tab of an encounter: where both plugin pages return to. */
export function encounterClaimsPath(
  facilityId: string,
  patientId: string,
  encounterId: string,
) {
  return `/facility/${facilityId}/patient/${patientId}/encounter/${encounterId}/claims`;
}
