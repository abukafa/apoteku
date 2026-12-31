<script lang="ts">
  import { calculateSubscriptionPricing, formatRupiah } from "@apoteku/core";
  import Select from "$lib/components/ui/Select.svelte";
  import { api } from "$lib/services/api";
  import { alertStore } from "$lib/stores/alertStore.svelte";
  import {
    DISCOUNT_TYPE_OPTIONS,
    SUBSCRIPTION_STATUS_OPTIONS,
    type ConsolePlan,
    type ConsoleTenantRow
  } from "../types";

  interface Props {
    tenant: ConsoleTenantRow | null;
    plans: ConsolePlan[];
    onClose: () => void;
    onSuccess: () => void;
  }

  let { tenant, plans, onClose, onSuccess }: Props = $props();

  let name = $state("");
  let planCode = $state("");
  let subscriptionStatus = $state("ACTIVE");
  let maxBranches = $state(1);
  let maxUsers = $state(3);
  let userQuotaPerBranch = $state(0);
  let discountType = $state("NONE");
  let discountValue = $state(0);
  let voucherCode = $state("");
  let discountNotes = $state("");
  let isActive = $state(true);
  let isSaving = $state(false);

  $effect(() => {
    if (tenant) {
      name = tenant.name;
      planCode = tenant.planCode || plans[0]?.code || "";
      subscriptionStatus = tenant.subscriptionStatus || "ACTIVE";
      maxBranches = tenant.maxBranches ?? 1;
      maxUsers = tenant.maxUsers ?? 3;
      userQuotaPerBranch = tenant.userQuotaPerBranch ?? 0;
      discountType = String(tenant.discountType || "NONE");
      discountValue = Number(tenant.discountValue || 0);
      voucherCode = tenant.voucherCode || "";
      discountNotes = tenant.discountNotes || "";
      isActive = tenant.isActive;
    }
  });

  function handlePlanSelectChange(nextCode: string) {
    planCode = nextCode;
    const matched = plans.find((p) => p.code === nextCode);
    if (matched) {
      maxBranches = matched.maxBranches;
      maxUsers = matched.maxUsers ?? 3;
      userQuotaPerBranch = matched.userQuotaPerBranch ?? 0;
    }
  }

  const selectedPlan = $derived(plans.find((p) => p.code === planCode));
  const previewPricing = $derived(
    calculateSubscriptionPricing({
      billingCycle: selectedPlan?.billingCycle || tenant?.billingCycle || "MONTHLY",
      unitPrice: Number(selectedPlan?.price ?? tenant?.planPrice ?? 0),
      pricingModel: selectedPlan?.pricingModel || tenant?.pricingModel || "FLAT",
      branchCount: Math.max(1, Number(tenant?.branchCount || 1)),
      discountType,
      discountValue
    })
  );

  async function handleSave(e: Event) {
    e.preventDefault();
    if (!tenant) return;
    isSaving = true;
    try {
      const res = await api.console.updateTenant(tenant.id, {
        name,
        planCode,
        subscriptionStatus,
        maxBranches: Number(maxBranches),
        maxUsers: Number(maxUsers),
        userQuotaPerBranch: Number(userQuotaPerBranch),
        discountType,
        discountValue: Number(discountValue) || 0,
        voucherCode: voucherCode.trim() ? voucherCode.trim().toUpperCase() : null,
        discountNotes: discountNotes.trim() || null,
        isActive
      });
      if (res?.success) {
        alertStore.success("Tenant Diperbarui", `Perubahan paket & diskon untuk ${name} telah disimpan.`);
        onSuccess();
        onClose();
      } else {
        alertStore.danger("Gagal menyimpan", res?.error || "Terjadi kesalahan");
      }
    } catch (err: any) {
      alertStore.danger("Gagal menyimpan", err?.message || "Terjadi kesalahan");
    } finally {
      isSaving = false;
    }
  }
</script>

{#if tenant}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2.5 sm:p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-sm font-bold text-slate-900 truncate">Kelola Tenant &amp; Diskon</h3>
          <p class="text-[11px] text-slate-500 font-mono truncate">{tenant.displaySubdomain}</p>
        </div>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm shrink-0">✕</button>
      </div>
      <form onsubmit={handleSave} class="p-4 sm:p-5 space-y-3 text-xs">
        <div>
          <label class="block font-semibold text-slate-700 mb-1" for="m-name">Nama Apotek</label>
          <input id="m-name" required bind:value={name} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-plan">Paket</label>
            <Select
              id="m-plan"
              variant="white"
              value={planCode}
              options={plans.map((p) => ({ value: p.code, label: p.name }))}
              onchange={(val) => handlePlanSelectChange(String(val))}
            />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-status">Status Langganan</label>
            <Select
              id="m-status"
              variant="white"
              bind:value={subscriptionStatus}
              options={SUBSCRIPTION_STATUS_OPTIONS}
            />
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-branch">Maks. Cabang (0 = ∞)</label>
            <input id="m-branch" type="number" min="0" max="500" bind:value={maxBranches} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-users">Maks. User Total</label>
            <input id="m-users" type="number" min="0" max="5000" bind:value={maxUsers} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
          <div>
            <label class="block font-semibold text-slate-700 mb-1" for="m-upb">User / Cabang</label>
            <input id="m-upb" type="number" min="0" max="100" bind:value={userQuotaPerBranch} class="w-full px-3 py-2 rounded-lg border border-slate-200" />
          </div>
        </div>

        <!-- Diskon Manual Superadmin / Voucher -->
        <div class="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-1">
            <span class="font-bold text-indigo-900">Diskon / Voucher</span>
            <span class="hidden sm:inline text-[10px] text-indigo-600 font-medium">Diterapkan ke tagihan upgrade &amp; auto-renewal</span>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label class="block text-[11px] font-semibold text-slate-600 mb-1" for="m-dtype">Tipe Diskon</label>
              <Select
                id="m-dtype"
                size="sm"
                variant="white"
                bind:value={discountType}
                options={DISCOUNT_TYPE_OPTIONS}
              />
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-slate-600 mb-1" for="m-dval">
                {discountType === "PERCENT" ? "Persentase (%)" : "Nominal (Rp)"}
              </label>
              <input
                id="m-dval"
                type="number"
                min="0"
                max={discountType === "PERCENT" ? 100 : undefined}
                step={discountType === "PERCENT" ? "any" : "1"}
                inputmode={discountType === "PERCENT" ? "decimal" : "numeric"}
                disabled={discountType === "NONE"}
                bind:value={discountValue}
                placeholder={discountType === "PERCENT" ? "Contoh: 12.5" : "Nominal"}
                class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white disabled:bg-slate-100"
              />
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-slate-600 mb-1" for="m-vcode">Kode Voucher</label>
              <input
                id="m-vcode"
                type="text"
                bind:value={voucherCode}
                placeholder="MISAL: PROMO20"
                class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white uppercase font-mono"
              />
            </div>
          </div>
          <div>
            <input
              type="text"
              bind:value={discountNotes}
              placeholder="Catatan diskon (mis. Diskon mitra launching 6 bulan)"
              class="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
            />
          </div>
          <div class="rounded-lg bg-white border border-indigo-100 px-3 py-2 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
            <div>
              <span class="text-slate-500">Dasar ({previewPricing.billableBranches} cbg):</span>
              <strong class="text-slate-800 ml-1">{formatRupiah(previewPricing.baseAmount)}</strong>
              {#if previewPricing.discountAmount > 0}
                <span class="text-rose-600 ml-1.5">- {formatRupiah(previewPricing.discountAmount)}</span>
              {/if}
            </div>
            <div>
              <span class="text-slate-500">Net:</span>
              <strong class="text-indigo-700 ml-1">{formatRupiah(previewPricing.finalAmount)}</strong>
            </div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
          <label class="inline-flex items-center gap-2 cursor-pointer">
            <input type="checkbox" bind:checked={isActive} class="rounded border-slate-300 text-indigo-600" />
            <span class="font-semibold text-slate-700">Tenant Aktif</span>
          </label>
          <span class="text-[11px] text-slate-500">
            Aktif s/d:
            <strong class="text-slate-800">
              {#if tenant.billingCycle === "LIFETIME"}
                Seumur Hidup
              {:else if tenant.currentPeriodEnd}
                {new Date(tenant.currentPeriodEnd).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
              {:else}
                -
              {/if}
            </strong>
          </span>
        </div>

        <div class="pt-3 flex justify-end gap-2">
          <button type="button" onclick={onClose} class="px-3.5 sm:px-4 py-2 rounded-lg border border-slate-200 text-slate-600">
            Batal
          </button>
          <button type="submit" disabled={isSaving} class="px-3.5 sm:px-4 py-2 rounded-lg bg-[#4F46E5] hover:bg-[#4338CA] text-white font-semibold disabled:opacity-60">
            {#if isSaving}
              Menyimpan...
            {:else}
              <span class="sm:hidden">Simpan</span>
              <span class="hidden sm:inline">Simpan Perubahan</span>
            {/if}
          </button>
        </div>
      </form>
    </div>
  </div>
{/if}
