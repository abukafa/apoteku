<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/stores";
  import { afterNavigate } from "$app/navigation";
  import "../app.css";
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { systemErrorStore } from "$lib/stores/systemErrorStore.svelte";
  import { pwaInstallStore } from "$lib/stores/pwaInstallStore.svelte";
  import AlertHost from "$lib/components/ui/AlertHost.svelte";
  import DynamicErrorView from "$lib/components/ui/DynamicErrorView.svelte";

  let { children } = $props();

  const isInScopedLayout = $derived(
    $page.url.pathname.startsWith("/store") || $page.url.pathname.startsWith("/console")
  );

  afterNavigate(() => {
    systemErrorStore.clear(false);
    pwaInstallStore.maybeNotifyEligibleToast($page.url.pathname);
  });

  $effect(() => {
    if (typeof document === "undefined") return;
    const logo = tenantStore.current?.logoUrl?.trim();
    const appleIcon = document.querySelector<HTMLLinkElement>('link[rel="apple-touch-icon"]');
    if (appleIcon) {
      appleIcon.href = logo || "/img/apoteku-logo.png";
    }
  });

  onMount(() => {
    // Hanya muat profil tenant saat sudah login agar halaman publik /login tidak terkena 401/503 Maintenance overlay
    if (authStore.user) {
      tenantStore.fetchTenant();
    }
    pwaInstallStore.init();

    // Auto-fullscreen untuk PWA yang sudah terinstal (sekali saat launch / interaksi pertama)
    const isInstalledPwa =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      Boolean((window.navigator as { standalone?: boolean }).standalone);

    if (isInstalledPwa && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      const tryEnterFullscreen = () => {
        if (!document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
      };
      // Coba langsung (berhasil di beberapa kiosk/webview), dan siapkan fallback interaksi pertama (wajib Chrome/Edge)
      tryEnterFullscreen();
      window.addEventListener("pointerdown", tryEnterFullscreen, { once: true, capture: true });
      window.addEventListener("keydown", tryEnterFullscreen, { once: true, capture: true });
    }
  });
</script>

{#if !isInScopedLayout && systemErrorStore.activeError}
  <DynamicErrorView errorInput={systemErrorStore.activeError} />
{:else}
  {@render children()}
{/if}

<!-- GLOBAL REUSABLE ALERT & TOAST HOST -->
<AlertHost />
