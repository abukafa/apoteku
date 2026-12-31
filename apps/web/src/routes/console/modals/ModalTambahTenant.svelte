<script lang="ts">
  import Select from "$lib/components/ui/Select.svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import { DISCOUNT_TYPE_OPTIONS, type ConsolePlan } from "../types";

  interface Props {
    open: boolean;
    plans: ConsolePlan[];
    onClose: () => void;
    onSuccess: () => void;
  }

  let { open, plans, onClose, onSuccess }: Props = $props();

  let name = $state("");
  let subdomain = $state("");
  let planCode = $state("");
  let ownerName = $state("");
  let ownerEmail = $state("");
  let ownerUsername = $state("");
  let ownerPassword = $state("");
  let phone = $state("");
  let discountType = $state("NONE");
  let discountValue = $state(0);
  let voucherCode = $state("");
  let discountNotes = $state("");
  let isSubmitting = $state(false);

  $effect(() => {
    if (open && plans.length > 0 && !plans.some((p) => p.code === planCode)) {
      planCode = plans[0].code;
    }
  });

  async function handleSubmit(e: Event) {
    e.preventDefault();
    isSubmitting = true;
    try {
      const res = await api.console.createTenant({
        name,
        subdomain,
        planCode,
        ownerName,
        ownerEmail,
        ownerUsername,
        ownerPassword,
        phone: phone || undefined,
        discountType,
        discountValue: Number(discountValue) || 0,
        voucherCode: voucherCode.trim() ? voucherCode.trim().toUpperCase() : undefined,
        discountNotes: discountNotes.trim() || undefined
      });
      if (res?.success) {
        alertStore.success("Tenant Baru Dibuat", `${name} (${subdomain}.apoteku.id) siap digunakan.`);
        name = "";
        subdomain = "";
        ownerName = "";
        ownerEmail = "";
        ownerUsername = "";
        ownerPassword = "";
        phone = "";
        discountType = "NONE";
        discountValue = 0;
        voucherCode = "";
        discountNotes = "";
        onSuccess();
        onClose();
      } else {
        alertStore.danger("Gagal membuat tenant", res?.error || "Periksa kembali data input.");
      }
    } catch (err: any) {
      alertStore.danger("Gagal membuat tenant", err?.message || "Terjadi kesalahan");
    } finally {
      isSubmitting = false;
    }
  }
</script>

{#if open}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2.5 sm:p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between">
        <h3 class="text-sm font-bold text-slate-900">Tambah Tenant Baru</h3>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm">✕</button>
      </div>
      <form onsubmit={handleSubmit} class="p-4 sm:p-5 space-y-3 text-xs">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="t-name">Nama Apotek</label>
            <input id="t-name" required bind:value={name} placeholder="Apotek Sehat Sentosa" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="t-sub">Subdomain</label>
            <div class="flex items-center">
              <input id="t-sub" required bind:value={subdomain} placeholder="sehatsentosa" class="w-full px-3 py-2 rounded-l-lg border border-slate-200" />
              <span class="px-2.5 py-2 bg-slate-100 border border-l-0 border-slate-200 rounded-r-lg text-slate-500">.apoteku.id</span>
            </div>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="t-plan">Paket Langganan</label>
            <Select
              id="t-plan"
              variant="white"
              bind:value={planCode}
              options={plans.map((p) => ({ value: p.code, label: p.name }))}
            />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="t-phone">No. WhatsApp / Telepon</label>
            <input id="t-phone" bind:value={phone} placeholder="08123456789" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
        </div>

        <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
          <div class="font-bold text-slate-700">Diskon / Voucher Awal (Opsional)</div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Select
              size="sm"
              variant="white"
              bind:value={discountType}
              options={DISCOUNT_TYPE_OPTIONS}
              ariaLabel="Tipe Diskon Awal"
            />
            <input
              type="number"
              min="0"
              max={discountType === "PERCENT" ? 100 : undefined}
              step={discountType === "PERCENT" ? "any" : "1"}
              inputmode={discountType === "PERCENT" ? "decimal" : "numeric"}
              disabled={discountType === "NONE"}
              bind:value={discountValue}
              placeholder={discountType === "PERCENT" ? "Contoh: 12.5" : "Nilai diskon"}
              class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100"
            />
            <input
              type="text"
              bind:value={voucherCode}
              placeholder="Kode Voucher"
              class="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white uppercase font-mono"
            />
          </div>
          {#if discountType !== "NONE" || voucherCode.trim()}
            <input
              type="text"
              bind:value={discountNotes}
              placeholder="Catatan promo / voucher (opsional)"
              class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
            />
          {/if}
        </div>

        <hr class="border-slate-100" />
        <p class="font-bold text-slate-800">Akun Owner Pertama</p>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="o-name">Nama Lengkap Owner</label>
            <input id="o-name" required bind:value={ownerName} placeholder="dr. Budi Santoso" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="o-email">Email Owner</label>
            <input id="o-email" type="email" required bind:value={ownerEmail} placeholder="owner@apotek.id" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="o-user">Username</label>
            <input id="o-user" required bind:value={ownerUsername} placeholder="owner_sehat" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="o-pass">Password Awal</label>
            <input id="o-pass" type="password" required bind:value={ownerPassword} placeholder="Min. 6 karakter" class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
        </div>

        <div class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={onClose} class="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50">
            Batal
          </button>
          <button type="submit" disabled={isSubmitting} class="px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-60">
            {isSubmitting ? "Menyimpan..." : "Buat Tenant"}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
