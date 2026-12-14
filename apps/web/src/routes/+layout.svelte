<script lang="ts">
  import { onMount } from "svelte";
  import "../app.css";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import AlertHost from "$lib/components/ui/AlertHost.svelte";

  let { children } = $props();

  onMount(() => {
    tenantStore.fetchTenant();
  });
</script>

{@render children()}

<!-- GLOBAL REUSABLE ALERT & TOAST HOST -->
<AlertHost />
