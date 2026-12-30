<script lang="ts">
  import { LayoutGrid, Lock } from "lucide-svelte";
  import { evaluateOfflineRouteAccess } from "@apoteku/core";
  import { networkStore } from "$lib/stores/networkStore.svelte";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  const menus = [
    { name: "Penjualan", href: "/store/penjualan", icon: "/img/icon-penjualan.png" },
    { name: "Pembelian", href: "/store/pembelian", icon: "/img/icon-pembelian.png" },
    { name: "Stok Obat", href: "/store/stok", icon: "/img/icon-obat.png" },
    { name: "Pelayanan Kefarmasian", href: "/store/pelayanan", icon: "/img/icon-pelayanan.png" },
    { name: "Retur", href: "/store/retur", icon: "/img/icon-return.png" },
    { name: "Pelanggan", href: "/store/pelanggan", icon: "/img/icon-pelanggan.png" },
    { name: "Supplier / PBF", href: "/store/supplier", icon: "/img/icon-suplier.png" },
    { name: "Keuangan", href: "/store/keuangan", icon: "/img/icon-keuangan.png" },
    { name: "Laporan", href: "/store/laporan", icon: "/img/icon-laporan.png" },
    { name: "Pengaturan", href: "/store/pengaturan", icon: "/img/icon-pengaturan.png" }
  ];
</script>

<div class="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
  <div class="flex items-center gap-2 mb-4">
    <LayoutGrid class="w-4 h-4 text-[#0c2e7a]" />
    <h3 class="text-sm font-bold text-slate-800">Menu Utama</h3>
  </div>

  <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
    {#each menus as m}
      {@const offlineEval = evaluateOfflineRouteAccess(m.href, networkStore.effectiveOnline)}
      {#if !offlineEval.allowed}
        <button
          type="button"
          onclick={() =>
            alertStore.toast({
              title: "Butuh Koneksi Internet",
              message: `Menu "${m.name}" membutuhkan koneksi online.`,
              type: "warning",
              duration: 2800
            })}
          title={`${m.name} membutuhkan koneksi internet`}
          class="relative flex flex-col items-center justify-center p-3.5 rounded-2xl bg-slate-50 border border-slate-200/80 opacity-50 cursor-not-allowed text-center"
        >
          <span class="absolute top-2 right-2 inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
            <Lock class="w-2.5 h-2.5" />
          </span>
          <div class="w-12 h-12 flex items-center justify-center mb-2 grayscale">
            <img
              src={m.icon}
              alt={m.name}
              class="w-full h-full object-contain drop-shadow-sm"
            />
          </div>
          <span class="text-xs font-bold text-slate-500 leading-tight line-clamp-2">
            {m.name}
          </span>
        </button>
      {:else}
        <a
          href={m.href}
          class="group flex flex-col items-center justify-center p-3.5 rounded-2xl bg-[#f8faff] hover:bg-white border border-blue-100/70 hover:border-blue-300 hover:shadow-md transition-all duration-200 text-center"
        >
          <div class="w-12 h-12 flex items-center justify-center mb-2 group-hover:scale-110 transition-transform duration-200">
            <img
              src={m.icon}
              alt={m.name}
              class="w-full h-full object-contain drop-shadow-sm"
            />
          </div>
          <span class="text-xs font-bold text-slate-700 group-hover:text-[#0c2e7a] transition-colors leading-tight line-clamp-2">
            {m.name}
          </span>
        </a>
      {/if}
    {/each}
  </div>
</div>
