<script lang="ts">
  import Select from "$lib/components/ui/Select.svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";

  const paymentMethodOptions = [
    { value: "QRIS", label: "QRIS" },
    { value: "MIDTRANS", label: "Midtrans" },
    { value: "XENDIT", label: "Xendit" },
    { value: "TRANSFER", label: "Transfer Bank" }
  ];

  interface Props {
    open: boolean;
    tenants: { id: string; name: string; subdomain: string | null }[];
    onClose: () => void;
    onSuccess: () => void;
  }

  let { open, tenants, onClose, onSuccess }: Props = $props();

  let tenantId = $state("");
  let amount = $state(299000);
  let paymentMethod = $state("QRIS");
  let notes = $state("");
  let isSubmitting = $state(false);

  $effect(() => {
    if (open && !tenantId && tenants.length > 0) {
      tenantId = tenants[0].id;
    }
  });

  async function handleSubmit(e: Event) {
    e.preventDefault();
    if (!tenantId) return;
    isSubmitting = true;
    try {
      const res = await api.console.createInvoice({
        tenantId,
        amount: Number(amount),
        paymentMethod,
        notes: notes || undefined
      });
      if (res?.success) {
        alertStore.success("Invoice Dibuat", "Tagihan baru berhasil diterbitkan untuk tenant.");
        notes = "";
        onSuccess();
        onClose();
      } else {
        alertStore.danger("Gagal membuat invoice", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal membuat invoice", err?.message || "Terjadi kesalahan");
    } finally {
      isSubmitting = false;
    }
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2.5 sm:p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between">
        <h3 class="text-sm font-bold text-slate-900">Buat Invoice Baru</h3>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm">✕</button>
      </div>
      <form onsubmit={handleSubmit} class="p-4 sm:p-5 space-y-3 text-xs">
        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="inv-tenant">Tenant Apotek</label>
          <Select
            id="inv-tenant"
            variant="white"
            bind:value={tenantId}
            options={tenants.map((t) => ({ value: t.id, label: t.name }))}
            placeholder="Pilih tenant..."
          />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="inv-amount">Nominal (Rp)</label>
            <input id="inv-amount" type="number" min="0" required bind:value={amount} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="inv-method">Metode</label>
            <Select
              id="inv-method"
              variant="white"
              bind:value={paymentMethod}
              options={paymentMethodOptions}
            />
          </div>
        </div>

        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="inv-notes">Catatan</label>
          <input id="inv-notes" bind:value={notes} placeholder="Perpanjangan paket bulanan" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
        </div>

        <div class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={onClose} class="px-3.5 sm:px-4 py-2 rounded-lg border border-slate-200 text-slate-600">Batal</button>
          <button type="submit" disabled={isSubmitting} class="px-3.5 sm:px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-60">
            {#if isSubmitting}
              Proses...
            {:else}
              <span class="sm:hidden">Terbitkan</span>
              <span class="hidden sm:inline">Terbitkan Invoice</span>
            {/if}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
