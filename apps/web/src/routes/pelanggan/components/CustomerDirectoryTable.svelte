<script lang="ts">
  import { Users, Edit3, Trash2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import type { CustomerState } from "../customerController.svelte";

  let { ctrl }: { ctrl: CustomerState } = $props();
</script>

<DataTable
  title="Daftar Pelanggan & Pasien"
  subtitle="Database pelanggan umum, resep, grosir, dan loyalitas member"
  searchPlaceholder="Cari nama pelanggan, kode member, atau nomor telepon..."
  bind:searchValue={ctrl.searchQuery}
  totalCount={ctrl.filteredCustomers.length}
  currentPage={ctrl.customerPage}
  totalPages={ctrl.customerTotalPages}
  pageSize={ctrl.pageSize}
  onPageChange={(p) => (ctrl.customerPage = p)}
  emptyText="Tidak ada data pelanggan yang cocok dengan kriteria pencarian."
  emptyIcon={Users}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
        <Users class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Daftar Pelanggan & Pasien</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
            {ctrl.filteredCustomers.length} Pelanggan
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Database pelanggan umum, resep, grosir, dan loyalitas member</p>
      </div>
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="code" label="Kode" sortKey={ctrl.custSortKey} sortDirection={ctrl.custSortDirection} onsort={ctrl.handleCustSort} />
    <SortableTh key="name" label="Pelanggan" sortKey={ctrl.custSortKey} sortDirection={ctrl.custSortDirection} onsort={ctrl.handleCustSort} />
    <SortableTh key="phone" label="Kontak" sortKey={ctrl.custSortKey} sortDirection={ctrl.custSortDirection} onsort={ctrl.handleCustSort} />
    <SortableTh key="address" label="Alamat" sortKey={ctrl.custSortKey} sortDirection={ctrl.custSortDirection} onsort={ctrl.handleCustSort} />
    <SortableTh key="customerType" label="Tipe" sortKey={ctrl.custSortKey} sortDirection={ctrl.custSortDirection} onsort={ctrl.handleCustSort} />
    <SortableTh key="pointBalance" label="Loyalitas" align="center" dataType="number" sortKey={ctrl.custSortKey} sortDirection={ctrl.custSortDirection} onsort={ctrl.handleCustSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedCustomers.length === 0}
      <tr>
        <td colspan="7" class="py-12 text-center text-xs text-slate-400">
          <div class="flex flex-col items-center justify-center gap-2">
            <Users class="w-8 h-8 text-slate-300" />
            <span>Tidak ada data pelanggan yang ditemukan.</span>
          </div>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedCustomers as c}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            <span class="px-2 py-0.5 rounded-lg bg-slate-100 font-mono text-[11px]">
              #{c.code || "-"}
            </span>
          </td>
          <td class="py-3.5 px-4 truncate max-w-[160px]">
            <div class="font-bold text-slate-800">{c.name}</div>
            {#if c.isActive === false}
              <span class="inline-block px-1.5 py-0.2 rounded bg-red-100 text-red-700 text-[9px] font-bold">NONAKTIF</span>
            {/if}
          </td>
          <td class="py-3.5 px-4 font-mono text-slate-600 text-xs">
            {c.phone || "-"}
          </td>
          <td class="py-3.5 px-4 text-slate-500 text-xs max-w-xs truncate">
            {c.address || "-"}
          </td>
          <td class="py-3.5 px-4">
            <span
              class="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase {(c.customerType || c.priceTier || '').toUpperCase() === 'MEMBER'
                ? 'bg-purple-100 text-purple-700'
                : (c.customerType || c.priceTier || '').toUpperCase() === 'GROSIR'
                ? 'bg-amber-100 text-amber-700'
                : (c.customerType || c.priceTier || '').toUpperCase() === 'RESEP'
                ? 'bg-blue-100 text-blue-700'
                : 'bg-slate-100 text-slate-600'}"
            >
              {c.customerType || c.priceTier || "UMUM"}
            </span>
          </td>
          <td class="py-3.5 px-4 text-center font-mono font-bold text-slate-700">
            {Number(c.pointBalance ?? c.loyaltyPoints ?? 0)} Poin
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if ctrl.canManageCustomer}
              <div class="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onclick={() => ctrl.openEditCustomerModal(c)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:border-brand-blue hover:bg-blue-50 text-slate-600 hover:text-brand-blue text-[11px] font-bold transition-all cursor-pointer"
                  title="Edit Data Pelanggan"
                >
                  <Edit3 class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onclick={() => ctrl.handleDeleteCustomer(c)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:border-red-400 hover:bg-red-50 text-slate-400 hover:text-red-600 text-[11px] font-bold transition-all cursor-pointer"
                  title="Hapus Pelanggan"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            {:else}
              <span class="text-[11px] text-slate-400 font-medium">Hanya Lihat</span>
            {/if}
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
