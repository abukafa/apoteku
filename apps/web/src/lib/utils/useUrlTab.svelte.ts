import { onMount } from "svelte";
import { page } from "$app/stores";
import { goto } from "$app/navigation";
import type { Page } from "@sveltejs/kit";
import { buildUrlWithTab, decideUrlTabTransition } from "./urlTab";

export interface BindUrlTabOptions<T extends string> {
  allowedTabs: readonly T[];
  defaultTab: T;
  getTab: () => T;
  setTab: (tab: T) => void;
  slugs?: Partial<Record<T, string>>;
  paramName?: string;
}

/**
 * Mengikat state `activeTab` halaman/controller dengan parameter query `?tab=...` secara dua arah:
 * - Mendukung deep-link (`/store/pengaturan?tab=profil`) baik saat load awal maupun klik link saat sudah berada di route yang sama.
 * - Memakai `goto(..., { replaceState: true, keepFocus: true, noScroll: true })` agar `$page.url` dan address bar
 *   selalu sinkron tanpa shallow-routing URL lama dan tanpa menumpuk history tombol Back.
 * - Mendukung mapping slug URL pendek huruf kecil tanpa `_` via opsi `slugs`.
 */
export function bindUrlTab<T extends string>(options: BindUrlTabOptions<T>): void {
  const paramName = options.paramName ?? "tab";
  let currentPage = $state<Page | null>(null);
  let routerReady = false;
  let pendingSync: { href: string; pathname: string } | null = null;
  let expectedPathname: string | null = null;
  let lastUrlRaw: string | null | undefined = undefined;
  let lastAppliedTab: T | undefined = undefined;

  function applyUrlSync(href: string, targetPathname: string) {
    if (typeof window === "undefined" || window.location.pathname !== targetPathname) {
      return;
    }
    const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
    if (currentHref === href) return;

    void goto(href, {
      replaceState: true,
      keepFocus: true,
      noScroll: true
    }).catch(() => {
      window.history.replaceState(window.history.state, "", href);
    });
  }

  onMount(() => {
    routerReady = true;
    if (pendingSync) {
      const queued = pendingSync;
      pendingSync = null;
      applyUrlSync(queued.href, queued.pathname);
    }
  });

  $effect(() => {
    return page.subscribe((value) => {
      currentPage = value;
    });
  });

  $effect(() => {
    const p = currentPage;
    if (!p) return;

    if (expectedPathname === null) {
      expectedPathname = p.url.pathname;
    } else if (p.url.pathname !== expectedPathname) {
      // Abaikan flush transisi saat SvelteKit berpindah ke route berbeda
      return;
    }

    const urlRaw = p.url.searchParams.get(paramName);
    const currentTab = options.getTab();

    const transition = decideUrlTabTransition({
      urlRaw,
      currentTab,
      lastUrlRaw,
      lastAppliedTab,
      allowedTabs: options.allowedTabs,
      defaultTab: options.defaultTab,
      slugs: options.slugs
    });

    lastUrlRaw = transition.nextLastUrlRaw;
    lastAppliedTab = transition.nextLastAppliedTab;

    if (transition.nextTab !== null) {
      options.setTab(transition.nextTab);
    }

    if (transition.shouldReplaceUrl && transition.nextUrlTab !== null && typeof window !== "undefined") {
      const nextHref = buildUrlWithTab(p.url, transition.nextUrlTab, paramName);
      const targetPathname = expectedPathname;

      queueMicrotask(() => {
        if (!routerReady) {
          pendingSync = { href: nextHref, pathname: targetPathname };
          return;
        }
        applyUrlSync(nextHref, targetPathname);
      });
    }
  });
}
