<script lang="ts">
  import { Lock, AlertCircle, Eye, EyeOff } from "lucide-svelte";
  import { portal } from "$lib/actions/portal";
  import { authStore } from "$lib/stores/authStore.svelte";

  let {
    open = $bindable(false),
    lockPasswordInput = $bindable(""),
    lockPasswordError = "",
    isUnlockingTerminal = false,
    onUnlock,
    onSwitchAccount
  }: {
    open?: boolean;
    lockPasswordInput?: string;
    lockPasswordError?: string;
    isUnlockingTerminal?: boolean;
    onUnlock: () => void;
    onSwitchAccount: () => void;
  } = $props();

  let showLockPassword = $state(false);
  let lockPasswordInputEl: HTMLInputElement | null = $state(null);

  function handleModalKeydown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      lockPasswordInput = "";
      return;
    }
  }

  $effect(() => {
    if (open) {
      setTimeout(() => lockPasswordInputEl?.focus(), 50);
    }
  });
</script>

{#if open}
  <div
    use:portal
    data-modal-overlay
    class="modal-overlay print:!hidden fixed inset-0 bg-slate-950/95 backdrop-blur-xl z-[120] flex items-center justify-center p-4 overflow-y-auto"
    role="dialog"
    tabindex="-1"
    onkeydown={handleModalKeydown}
  >
    <div class="bg-white/10 border border-white/20 rounded-3xl p-6 sm:p-8 max-w-sm w-full text-center text-white space-y-4 shadow-2xl backdrop-blur-2xl">
      <div class="w-16 h-16 rounded-full bg-gradient-to-tr from-rose-600 to-blue-600 mx-auto flex items-center justify-center shadow-lg border border-white/30">
        <Lock class="w-7 h-7 text-white" />
      </div>

      <div>
        <h3 class="text-base font-bold">Terminal Kasir Terkunci (F12)</h3>
        <p class="text-xs text-slate-300 mt-1">Masukkan password akun untuk membuka kunci</p>
      </div>

      <!-- Kasir Info Card -->
      <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-3 text-left">
        <div class="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-500 to-indigo-600 text-white font-bold text-xs flex items-center justify-center border border-white/20 overflow-hidden flex-shrink-0">
          {#if authStore.user?.avatarUrl}
            <img src={authStore.user.avatarUrl} alt="Avatar" class="w-full h-full object-cover" />
          {:else}
            <span>{(authStore.user?.fullName || "Kasir").slice(0, 2).toUpperCase()}</span>
          {/if}
        </div>
        <div class="min-w-0 flex-1">
          <div class="text-xs font-bold text-white truncate">{authStore.user?.fullName || "Kasir Bertugas"}</div>
          <div class="text-[11px] text-blue-300 font-mono truncate">@{authStore.user?.username || "kasir"} &bull; {authStore.user?.branchName || "Apotek"}</div>
        </div>
      </div>

      {#if lockPasswordError}
        <div class="text-xs font-semibold text-rose-200 bg-rose-500/20 py-2 px-3 rounded-xl border border-rose-400/30 text-left flex items-center gap-2">
          <AlertCircle class="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{lockPasswordError}</span>
        </div>
      {/if}

      <!-- Form Password -->
      <form onsubmit={(e) => { e.preventDefault(); onUnlock(); }} class="space-y-3">
        <div class="relative">
          <input
            bind:this={lockPasswordInputEl}
            type={showLockPassword ? "text" : "password"}
            bind:value={lockPasswordInput}
            placeholder="Password akun Anda"
            autocomplete="current-password"
            class="w-full pl-4 pr-10 py-3 bg-white/10 border border-white/20 rounded-2xl text-xs text-white placeholder-slate-400 focus:bg-white/20 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent transition-all"
          />
          <button
            type="button"
            onclick={() => (showLockPassword = !showLockPassword)}
            class="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white p-1 cursor-pointer"
            title={showLockPassword ? "Sembunyikan password" : "Lihat password"}
          >
            {#if showLockPassword}
              <EyeOff class="w-4 h-4" />
            {:else}
              <Eye class="w-4 h-4" />
            {/if}
          </button>
        </div>

        <button
          type="submit"
          disabled={isUnlockingTerminal || !lockPasswordInput.trim()}
          class="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 active:from-blue-700 active:to-indigo-700 disabled:opacity-50 text-white font-bold rounded-2xl text-xs transition-all shadow-lg shadow-blue-900/40 cursor-pointer flex items-center justify-center gap-2"
        >
          {#if isUnlockingTerminal}
            <span class="inline-block w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
            <span>Memverifikasi...</span>
          {:else}
            <span>Buka Kunci Layar (Enter)</span>
          {/if}
        </button>
      </form>

      <div class="pt-1 border-t border-white/10">
        <button
          type="button"
          onclick={onSwitchAccount}
          class="text-xs text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          Bukan Anda? <span class="text-blue-300 underline font-semibold">Ganti Akun Kasir</span>
        </button>
      </div>
    </div>
  </div>
{/if}
