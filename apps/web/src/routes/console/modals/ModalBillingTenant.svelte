<script lang="ts">
  import { formatRupiah } from "@apoteku/core";
  import type { ConsoleInvoice, ConsoleTenantRow } from "../types";

  interface Props {
    tenant: ConsoleTenantRow | null;
    invoices: ConsoleInvoice[];
    isLoading: boolean;
    isSuperAdmin: boolean;
    onClose: () => void;
    onVerifyInvoice: (invoiceId: string) => void;
  }

  let { tenant, invoices, isLoading, isSuperAdmin, onClose, onVerifyInvoice }: Props = $props();
</script>

{#if tenant}
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
      <div class="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h3 class="text-sm font-bold text-slate-900">Billing & Tagihan — {tenant.name}</h3>
          <p class="text-[11px] text-slate-500">
            Paket: <strong>{tenant.planName || "Starter (Bulanan)"}</strong> • Status: <strong>{tenant.badge.label}</strong>
          </p>
        </div>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm">✕</button>
      </div>

      <div class="p-5 text-xs space-y-3 max-h-[65vh] overflow-y-auto">
        {#if isLoading}
          <p class="text-center text-slate-400 py-6">Memuat riwayat tagihan...</p>
        {:else if invoices.length === 0}
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center text-slate-500">
            Belum ada invoice tagihan tercatat untuk tenant ini.
          </div>
        {:else}
          <div class="space-y-2">
            {#each invoices as inv (inv.id)}
              <div class="rounded-xl border border-slate-200 p-3 flex items-center justify-between gap-3">
                <div>
                  <div class="font-bold text-slate-900">{inv.invoiceNo}</div>
                  <div class="text-[11px] text-slate-500">
                    {formatRupiah(Number(inv.amount || 0))} • {inv.paymentMethod}
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <span
                    class="px-2 py-0.5 rounded-full text-[10px] font-bold border {inv.status === 'PAID'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'}"
                  >
                    {inv.status}
                  </span>
                  {#if isSuperAdmin && inv.status === "PENDING_VERIFICATION"}
                    <button
                      type="button"
                      onclick={() => onVerifyInvoice(inv.id)}
                      class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px]"
                    >
                      Verifikasi Lunas
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <div class="px-5 py-3 border-t border-slate-100 flex justify-end">
        <button type="button" onclick={onClose} class="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs">
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}
