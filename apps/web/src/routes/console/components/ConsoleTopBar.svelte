<script lang="ts">
  import { goto } from "$app/navigation";
  import { Menu, ChevronDown } from "lucide-svelte";
  import { authStore } from "$lib/stores/authStore.svelte";

  interface Props {
    onToggleSidebar: () => void;
  }

  let { onToggleSidebar }: Props = $props();
  let showProfileMenu = $state(false);

  const isSuperAdmin = $derived(authStore.user?.role === "SUPERADMIN");
</script>

<header class="h-16 bg-white border-b border-slate-200/90 text-slate-800 px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
  <!-- LEFT HAMBURGER + TITLE -->
  <div class="flex items-center gap-3 min-w-0">
    <button
      type="button"
      class="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
      onclick={onToggleSidebar}
      aria-label="Toggle Sidebar"
      title="Sembunyikan / Tampilkan Sidebar"
    >
      <Menu class="w-5 h-5" />
    </button>

    <div class="min-w-0">
      <div class="text-sm font-bold text-slate-900 truncate">
        {isSuperAdmin ? "Apoteku Console" : "Portal Tenant Apoteku"}
      </div>
      <div class="text-[11px] text-slate-500 hidden sm:block truncate">
        {isSuperAdmin ? "Pusat Kendali Platform SaaS" : "Ringkasan Cabang & Langganan"}
      </div>
    </div>
  </div>

  <!-- RIGHT PROFILE -->
  <div class="flex items-center gap-2.5 shrink-0">
    {#if !isSuperAdmin}
      <a
        href="/store"
        class="hidden sm:inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition-colors"
      >
        Kembali ke Store
      </a>
    {/if}

    <div class="relative">
      <button
        type="button"
        class="px-2 py-1.5 rounded-xl hover:bg-slate-100 flex items-center gap-2.5 transition-colors"
        onclick={() => (showProfileMenu = !showProfileMenu)}
        aria-label="Profil Pengguna"
      >
        <div class="w-8 h-8 rounded-full bg-[#4F46E5] text-white text-xs font-bold flex items-center justify-center uppercase">
          {(authStore.user?.fullName || "H").slice(0, 1)}
        </div>
        <div class="hidden sm:block text-left leading-tight">
          <div class="text-xs font-semibold text-slate-900">{authStore.user?.fullName || "Admin"}</div>
          <div class="text-[10px] text-slate-500">
            {isSuperAdmin ? "Super Admin" : "Owner Apotek"}
          </div>
        </div>
        <ChevronDown class="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
      </button>

      {#if showProfileMenu}
        <div class="absolute right-0 mt-2 w-48 rounded-xl bg-white border border-slate-200 shadow-lg py-1.5 text-xs z-50">
          <div class="px-3 py-2 border-b border-slate-100">
            <p class="font-semibold text-slate-900 truncate">{authStore.user?.fullName}</p>
            <p class="text-[11px] text-slate-500 truncate">{authStore.user?.email}</p>
          </div>
          {#if !isSuperAdmin}
            <a
              href="/store"
              class="block px-3 py-2 text-slate-700 hover:bg-slate-50"
              onclick={() => (showProfileMenu = false)}
            >
              Masuk ke /store
            </a>
          {/if}
          <button
            type="button"
            class="w-full text-left px-3 py-2 text-rose-600 hover:bg-rose-50 font-medium"
            onclick={() => {
              showProfileMenu = false;
              authStore.clearSession();
              goto("/login");
            }}
          >
            Keluar (Logout)
          </button>
        </div>
      {/if}
    </div>
  </div>
</header>
