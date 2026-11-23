<script lang="ts">
  import { Building2, Phone, MapPin, Edit3, Trash2 } from "lucide-svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import SortableTh from "$lib/components/ui/SortableTh.svelte";
  import Select from "$lib/components/ui/Select.svelte";
  import type { SupplierState } from "../supplierController.svelte";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

<DataTable
  title="Daftar Distributor PBF"
  subtitle="Database rekanan PBF, kontak logistik, dan jenis kerjasama vendor"
  searchPlaceholder="Cari nama distributor, kode, atau kontak..."
  bind:searchValue={ctrl.searchQuery}
  totalCount={ctrl.filteredSuppliers.length}
  currentPage={ctrl.supplierPage}
  totalPages={ctrl.supplierTotalPages}
  pageSize={ctrl.pageSize}
  onPageChange={(p) => (ctrl.supplierPage = p)}
  emptyText="Belum ada data distributor PBF"
  emptyIcon={Building2}
>
  {#snippet titleContent()}
    <div class="flex items-center gap-2.5">
      <div class="w-9 h-9 rounded-xl bg-blue-50 text-[#1d63d8] flex items-center justify-center font-bold">
        <Building2 class="w-5 h-5" />
      </div>
      <div>
        <h3 class="text-sm sm:text-base font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <span>Daftar Distributor PBF</span>
          <span class="px-2 py-0.5 rounded-full text-xs font-bold bg-blue-50 text-[#1d63d8] border border-blue-200/60">
            {ctrl.filteredSuppliers.length} Vendor
          </span>
        </h3>
        <p class="text-[11px] text-slate-500 font-medium">Database rekanan PBF, kontak logistik, dan jenis kerjasama vendor</p>
      </div>
    </div>
  {/snippet}

  {#snippet filters()}
    <div class="w-48 shrink-0">
      <Select
        value={ctrl.supplierTypeFilter}
        onchange={(val) => {
          ctrl.supplierTypeFilter = val as typeof ctrl.supplierTypeFilter;
          ctrl.supplierPage = 1;
        }}
        options={[
          { value: "ALL", label: "Semua Jenis PBF" },
          { value: "REGULAR", label: "Faktur Reguler" },
          { value: "CONSIGNMENT", label: "Konsinyasi" }
        ]}
      />
    </div>
  {/snippet}

  {#snippet header()}
    <SortableTh key="code" label="Kode" sortKey={ctrl.supplierSortKey} sortDirection={ctrl.supplierSortDirection} onsort={ctrl.handleSupplierSort} />
    <SortableTh key="name" label="Nama PBF" sortKey={ctrl.supplierSortKey} sortDirection={ctrl.supplierSortDirection} onsort={ctrl.handleSupplierSort} />
    <SortableTh key="phone" label="Kontak" sortKey={ctrl.supplierSortKey} sortDirection={ctrl.supplierSortDirection} onsort={ctrl.handleSupplierSort} />
    <SortableTh key="address" label="Alamat / Wilayah" sortKey={ctrl.supplierSortKey} sortDirection={ctrl.supplierSortDirection} onsort={ctrl.handleSupplierSort} />
    <th class="py-3 px-4 text-center">Kerjasama</th>
    <SortableTh key="isActive" label="Status" align="center" sortKey={ctrl.supplierSortKey} sortDirection={ctrl.supplierSortDirection} onsort={ctrl.handleSupplierSort} />
    <th class="py-3 px-4 text-center">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#if ctrl.paginatedSuppliers.length === 0}
      <tr>
        <td colspan="7" class="text-center py-12 text-slate-400">
          <Building2 class="w-10 h-10 mx-auto mb-2 opacity-30" />
          <p class="font-medium text-sm">Belum ada data distributor PBF</p>
          <p class="text-xs text-slate-400">Gunakan tombol "Tambah PBF Baru" untuk mendaftarkan distributor rekanan.</p>
        </td>
      </tr>
    {:else}
      {#each ctrl.paginatedSuppliers as s}
        <tr class="hover:bg-blue-50/40 transition-colors">
          <td class="py-3.5 px-4 font-mono font-bold text-slate-900">
            <span class="px-2 py-0.5 rounded-lg bg-slate-100 font-mono text-[11px]">
              {s.code || "-"}
            </span>
          </td>
          <td class="py-3.5 px-4 font-bold text-slate-800">
            <div>{s.name}</div>
            {#if s.contactPerson}
              <div class="text-[10px] text-slate-400 font-normal">PIC: {s.contactPerson}</div>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-slate-600 font-mono text-xs">
            {#if s.phone}
              <div class="flex items-center gap-1">
                <Phone class="w-3 h-3 text-slate-400 shrink-0" />
                <span>{s.phone}</span>
              </div>
            {/if}
            {#if s.email}
              <div class="text-[10px] text-slate-400">{s.email}</div>
            {/if}
            {#if !s.phone && !s.email}
              <span class="text-slate-400">-</span>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-slate-500 text-xs max-w-xs truncate">
            {#if s.address}
              <div class="flex items-center gap-1">
                <MapPin class="w-3 h-3 text-slate-400 shrink-0" />
                <span class="truncate">{s.address}</span>
              </div>
            {:else}
              <span class="text-slate-400">-</span>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if s.isConsignment}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700">
                KONSINYASI
              </span>
            {:else}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700">
                TEMPO ({s.paymentTermDays ?? 30} HARI)
              </span>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if s.isActive !== false}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                AKTIF
              </span>
            {:else}
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500">
                NONAKTIF
              </span>
            {/if}
          </td>
          <td class="py-3.5 px-4 text-center">
            {#if ctrl.canManageSupplier}
              <div class="flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onclick={() => ctrl.openEditSupplierModal(s)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-brand-blue transition-colors"
                  title="Edit Data PBF"
                >
                  <Edit3 class="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onclick={() => ctrl.handleDeleteSupplier(s)}
                  class="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-slate-600 hover:text-rose-600 transition-colors"
                  title="Hapus / Nonaktifkan PBF"
                >
                  <Trash2 class="w-3.5 h-3.5" />
                </button>
              </div>
            {:else}
              <span class="text-xs text-slate-400">Hanya Lihat</span>
            {/if}
          </td>
        </tr>
      {/each}
    {/if}
  {/snippet}
</DataTable>
