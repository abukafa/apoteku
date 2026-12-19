<script lang="ts">
  import { authStore } from "$lib/stores/authStore.svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";
  import { parseHostContext } from "@apoteku/core";

  const sm = $derived(authStore.getSupportMode());

  function handleExitSupportMode() {
    authStore.clearSupportMode();
    if (typeof window !== "undefined") {
      const hostCtx = parseHostContext(window.location.host);
      window.location.href = `${hostCtx.rootOrigin}/console`;
    }
  }
</script>

{#if sm}
  <div
    class="fixed top-0 inset-x-0 z-[60] h-8 bg-amber-400 text-slate-950 text-center px-3 sm:px-5 text-[11px] font-semibold flex items-center justify-between gap-2 shadow-sm border-b border-amber-500/60"
  >
    <div class="flex items-center gap-2 min-w-0">
      <span
        class="px-1.5 py-0.5 rounded bg-slate-950 text-amber-300 uppercase tracking-wider text-[9px] font-bold shrink-0"
      >
        Support Mode
      </span>
      <span class="truncate">
        Mengakses <strong>{sm.tenantName || tenantStore.current.name}</strong> sebagai
        <strong>{sm.actorName || authStore.user?.fullName || "Super Admin"}</strong>
      </span>
    </div>
  </div>
{/if}
