/**
 * Pure URL query-param tab resolution and transition helpers.
 * Centralizes `?tab=...` parsing, clean lowercase slug mapping (without `_`),
 * query preservation (e.g. `branch_id`), and loop-free two-way transitions.
 */

export function getUrlTabSlug<T extends string>(
  tab: T,
  slugs?: Partial<Record<T, string>>
): string {
  return (slugs?.[tab] ?? tab).trim().toLowerCase();
}

export function resolveUrlTab<T extends string>(
  rawParam: string | null | undefined,
  allowedTabs: readonly T[],
  defaultTab: T,
  slugs?: Partial<Record<T, string>>
): T {
  const normalized = (rawParam ?? "").trim().toLowerCase();
  if (!normalized) return defaultTab;

  if (slugs) {
    const slugMatched = allowedTabs.find(
      (tab) => (slugs[tab] ?? "").trim().toLowerCase() === normalized
    );
    if (slugMatched) return slugMatched;
  }

  const matched = allowedTabs.find((tab) => tab.toLowerCase() === normalized);
  return matched ?? defaultTab;
}

export function buildUrlWithTab(
  currentUrl: URL,
  tabSlug: string,
  paramName = "tab"
): string {
  const next = new URL(currentUrl.href);
  next.searchParams.set(paramName, tabSlug);
  return `${next.pathname}${next.search}${next.hash}`;
}

export interface UrlTabTransitionInput<T extends string> {
  urlRaw: string | null;
  currentTab: T;
  lastUrlRaw: string | null | undefined;
  lastAppliedTab: T | undefined;
  allowedTabs: readonly T[];
  defaultTab: T;
  slugs?: Partial<Record<T, string>>;
}

export interface UrlTabTransitionResult<T extends string> {
  nextTab: T | null;
  shouldReplaceUrl: boolean;
  nextUrlTab: string | null;
  nextLastUrlRaw: string | null;
  nextLastAppliedTab: T;
}

/**
 * Resolves two-way sync between `?tab=` in URL and local component/controller `activeTab`:
 * - Initial mount or external URL change (`<a href="/store/pengaturan?tab=profil">`, Back/Forward,
 *   or `<a href="/store/pengaturan">` stripping `?tab=`) updates `activeTab` from URL without goto.
 * - Direct UI/RBAC tab changes (`activeTab = "..."`) update URL via `goto(..., { replaceState: true })`
 *   using clean lowercase slugs while keeping other query params (such as `branch_id`).
 */
export function decideUrlTabTransition<T extends string>(
  input: UrlTabTransitionInput<T>
): UrlTabTransitionResult<T> {
  const {
    urlRaw,
    currentTab,
    lastUrlRaw,
    lastAppliedTab,
    allowedTabs,
    defaultTab,
    slugs
  } = input;

  // 1. Inisialisasi awal atau navigasi URL dari luar (termasuk klik link pada route yang sama)
  if (lastUrlRaw === undefined || urlRaw !== lastUrlRaw) {
    const resolvedFromUrl = resolveUrlTab(urlRaw, allowedTabs, defaultTab, slugs);
    return {
      nextTab: resolvedFromUrl !== currentTab ? resolvedFromUrl : null,
      shouldReplaceUrl: false,
      nextUrlTab: null,
      nextLastUrlRaw: urlRaw,
      nextLastAppliedTab: resolvedFromUrl
    };
  }

  // 2. Perubahan tab dari tombol UI, jump aksi antar-tab, atau fallback RBAC
  if (lastAppliedTab !== undefined && currentTab !== lastAppliedTab) {
    const validatedTab = resolveUrlTab(currentTab, allowedTabs, defaultTab, slugs);
    const nextSlug = getUrlTabSlug(validatedTab, slugs);
    const normalizedUrlRaw = (urlRaw ?? "").trim().toLowerCase();
    const urlNeedsUpdate = normalizedUrlRaw !== nextSlug;

    return {
      nextTab: validatedTab !== currentTab ? validatedTab : null,
      shouldReplaceUrl: urlNeedsUpdate,
      nextUrlTab: urlNeedsUpdate ? nextSlug : null,
      nextLastUrlRaw: urlNeedsUpdate ? nextSlug : urlRaw,
      nextLastAppliedTab: validatedTab
    };
  }

  return {
    nextTab: null,
    shouldReplaceUrl: false,
    nextUrlTab: null,
    nextLastUrlRaw: urlRaw,
    nextLastAppliedTab: currentTab
  };
}
