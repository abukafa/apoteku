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

  onMount(() => {
    // Hanya muat profil tenant saat sudah login agar halaman publik /login tidak terkena 401/503 Maintenance overlay
    if (authStore.user) {
      tenantStore.fetchTenant();
    }
    pwaInstallStore.init();
  });
</script>

{#if !isInScopedLayout && systemErrorStore.activeError}
  <DynamicErrorView errorInput={systemErrorStore.activeError} />
{:else}
  {@render children()}
{/if}

<!-- GLOBAL REUSABLE ALERT & TOAST HOST -->
<AlertHost />
