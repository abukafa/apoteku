<script lang="ts">
  import { onMount } from "svelte";
  import { Plus, Tag, Trash2 } from "lucide-svelte";
  import { formatRupiah } from "@apoteku/core";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import DataTable from "$lib/components/ui/DataTable.svelte";

  let vouchers = $state<any[]>([]);
  let isLoading = $state(true);
  let showCreate = $state(false);
  let code = $state("");
  let description = $state("");
  let discountType = $state("PERCENT");
  let discountValue = $state(10);
  let duration = $state("FIRST_MONTH");
  let maxUses = $state(0);
  let isSaving = $state(false);

  async function loadVouchers() {
    isLoading = true;
    try {
      const res = await api.console.listVouchers();
      if (res?.success && res.data) {
        vouchers = res.data;
      }
    } catch {
      vouchers = [];
    } finally {
      isLoading = false;
    }
  }

  async function handleCreate(e: Event) {
    e.preventDefault();
    isSaving = true;
    try {
      const res = await api.console.createVoucher({
        code,
        description: description || undefined,
        discountType,
        discountValue: Number(discountValue),
        duration,
        maxUses: Number(maxUses)
      });
      if (res?.success) {
        alertStore.success("Voucher Dibuat", `Kode promo ${code.toUpperCase()} aktif.`);
        code = "";
        description = "";
        showCreate = false;
        await loadVouchers();
      } else {
        alertStore.danger("Gagal membuat voucher", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal membuat voucher", err?.message || "Terjadi kesalahan");
    } finally {
      isSaving = false;
    }
  }

  async function handleToggle(v: any) {
    const res = await api.console.toggleVoucher(v.id, !v.isActive);
    if (res?.success) {
      await loadVouchers();
    }
  }

  async function handleDelete(v: any) {
    const confirmed = await alertStore.confirm({
      title: "Hapus Voucher?",
      message: `Kode voucher ${v.code} akan dihapus permanen dan tidak lagi dapat digunakan saat checkout.`,
      confirmText: "Hapus",
      cancelText: "Batal"
    });
    if (!confirmed) return;
    try {
      const res = await api.console.deleteVoucher(v.id);
      if (res?.success) {
        alertStore.success("Voucher Dihapus", `Kode promo ${v.code} berhasil dihapus.`);
        await loadVouchers();
      } else {
        alertStore.danger("Gagal menghapus voucher", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal menghapus voucher", err?.message || "Terjadi kesalahan");
    }
  }

  onMount(() => {
    void loadVouchers();
  });
</script>

<DataTable
  title="Voucher Promo & Diskon Langganan"
  subtitle="Kode voucher yang dapat dimasukkan Owner saat checkout upgrade atau perpanjangan"
  showSearch={false}
  {isLoading}
  totalCount={vouchers.length}
  currentPage={1}
  totalPages={1}
  pageSize={vouchers.length || 25}
  emptyText="Belum ada kode voucher promo."
>
  {#snippet actions()}
    <button
      type="button"
      onclick={() => (showCreate = !showCreate)}
      class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold"
    >
      <Plus class="w-3.5 h-3.5" />
      <span>Tambah Voucher</span>
    </button>
  {/snippet}

  {#snippet header()}
    <th class="py-3 px-4">Kode</th>
    <th class="py-3 px-3">Potongan</th>
    <th class="py-3 px-3">Durasi</th>
    <th class="py-3 px-3 text-center">Pemakaian</th>
    <th class="py-3 px-3">Status</th>
    <th class="py-3 px-4 text-right">Aksi</th>
  {/snippet}

  {#snippet rows()}
    {#each vouchers as v (v.id)}
      <tr class="hover:bg-slate-50/70 text-xs">
        <td class="py-3 px-4">
          <div class="inline-flex items-center gap-1.5 font-mono font-bold text-indigo-700">
            <Tag class="w-3.5 h-3.5" />
            <span>{v.code}</span>
          </div>
          {#if v.description}
            <div class="text-[11px] text-slate-500">{v.description}</div>
          {/if}
        </td>
        <td class="py-3 px-3 font-semibold text-slate-900">
          {v.discountType === "PERCENT" ? `${v.discountValue}%` : formatRupiah(Number(v.discountValue))}
        </td>
        <td class="py-3 px-3 text-slate-600">{v.duration}</td>
        <td class="py-3 px-3 text-center text-slate-700">
          {v.usedCount} / {v.maxUses === 0 ? "∞" : v.maxUses}
        </td>
        <td class="py-3 px-3">
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold {v.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}">
            {v.isActive ? "Aktif" : "Nonaktif"}
          </span>
        </td>
        <td class="py-3 px-4 text-right">
          <div class="inline-flex items-center justify-end gap-1.5">
            <button
              type="button"
              onclick={() => void handleToggle(v)}
              class="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px]"
            >
              {v.isActive ? "Nonaktifkan" : "Aktifkan"}
            </button>
            <button
              type="button"
              onclick={() => void handleDelete(v)}
              title="Hapus Voucher"
              aria-label="Hapus Voucher"
              class="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"
            >
              <Trash2 class="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>

{#if showCreate}
  <form onsubmit={handleCreate} class="bg-white rounded-xl border border-slate-200 p-4 space-y-3 text-xs mt-4">
    <div class="font-bold text-slate-900">Buat Voucher Promo Baru</div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <input required bind:value={code} placeholder="KODE (mis. HEMAT20)" class="px-3 py-2 rounded-lg border border-slate-200 uppercase font-mono" />
      <select bind:value={discountType} class="px-3 py-2 rounded-lg border border-slate-200">
        <option value="PERCENT">Persentase (%)</option>
        <option value="FIXED">Nominal Tetap (Rp)</option>
      </select>
      <input type="number" min="1" required bind:value={discountValue} placeholder="Nilai potongan" class="px-3 py-2 rounded-lg border border-slate-200" />
    </div>
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
      <select bind:value={duration} class="px-3 py-2 rounded-lg border border-slate-200">
        <option value="FIRST_MONTH">Bulan Pertama</option>
        <option value="RECURRING">Tiap Bulan (Recurring)</option>
        <option value="ONCE">Sekali Pakai</option>
      </select>
      <input type="number" min="0" bind:value={maxUses} placeholder="Maks pemakaian (0 = ∞)" class="px-3 py-2 rounded-lg border border-slate-200" />
      <input bind:value={description} placeholder="Keterangan singkat..." class="px-3 py-2 rounded-lg border border-slate-200" />
    </div>
    <div class="flex justify-end gap-2">
      <button type="button" onclick={() => (showCreate = false)} class="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600">Batal</button>
      <button type="submit" disabled={isSaving} class="px-4 py-1.5 rounded-lg bg-[#4F46E5] text-white font-semibold">
        {isSaving ? "Menyimpan..." : "Simpan Voucher"}
      </button>
    </div>
  </form>
{/if}
