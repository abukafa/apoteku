<script lang="ts">
  import { onMount } from "svelte";
  import { page } from "$app/stores";
  import { afterNavigate } from "$app/navigation";
  import "../app.css";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { systemErrorStore } from "$lib/stores/systemErrorStore.svelte";
  import AlertHost from "$lib/components/ui/AlertHost.svelte";
  import DynamicErrorView from "$lib/components/ui/DynamicErrorView.svelte";

  let { children } = $props();

  const isInScopedLayout = $derived(
    $page.url.pathname.startsWith("/store") || $page.url.pathname.startsWith("/console")
  );

  afterNavigate(() => {
    systemErrorStore.clear(false);
  });

  onMount(() => {
    tenantStore.fetchTenant();
  });
</script>

{#if !isInScopedLayout && systemErrorStore.activeError}
  <DynamicErrorView errorInput={systemErrorStore.activeError} />
{:else}
  {@render children()}
{/if}

<!-- GLOBAL REUSABLE ALERT & TOAST HOST -->
<AlertHost />
