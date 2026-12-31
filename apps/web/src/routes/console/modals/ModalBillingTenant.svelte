<script lang="ts">
  import { Printer } from "lucide-svelte";
  import { formatRupiah, resolveInvoiceBreakdown } from "@apoteku/core";
  import { printSaasInvoice } from "../utils/printInvoice";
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
  <div class="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-2.5 sm:p-4">
    <div class="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
      <div class="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-100 flex items-center justify-between gap-2">
        <div class="min-w-0">
          <h3 class="text-sm font-bold text-slate-900 truncate">Billing — {tenant.name}</h3>
          <p class="text-[11px] text-slate-500 truncate">
            Paket: <strong>{tenant.planName || "Belum Ada Paket"}</strong> • <strong>{tenant.badge.label}</strong>
          </p>
        </div>
        <button type="button" onclick={onClose} class="text-slate-400 hover:text-slate-600 text-sm shrink-0">✕</button>
      </div>

      <div class="p-4 sm:p-5 text-xs space-y-3 max-h-[65vh] overflow-y-auto">
        {#if isLoading}
          <p class="text-center text-slate-400 py-6">Memuat riwayat tagihan...</p>
        {:else if invoices.length === 0}
          <div class="rounded-xl bg-slate-50 border border-slate-200 p-4 text-center text-slate-500">
            Belum ada invoice tagihan tercatat untuk tenant ini.
          </div>
        {:else}
          <div class="space-y-2.5">
            {#each invoices as inv (inv.id)}
              {@const bd = resolveInvoiceBreakdown(inv)}
              <div class="rounded-xl border border-slate-200 p-3 space-y-2">
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="min-w-0">
                    <div class="font-bold font-mono text-slate-900 truncate">{inv.invoiceNo}</div>
                    <div class="text-[11px] text-slate-500">
                      {inv.paymentMethod} • {new Date(inv.createdAt).toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                    </div>
                  </div>
                  <div class="flex items-center gap-1.5 sm:gap-2 shrink-0">
                    <button
                      type="button"
                      onclick={() =>
                        printSaasInvoice({
                          ...inv,
                          tenantName: tenant.name,
                          subdomain: tenant.subdomain
                        })}
                      title="Cetak Invoice"
                      aria-label="Cetak Invoice"
                      class="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 hover:text-slate-900"
                    >
                      <Printer class="w-3.5 h-3.5" />
                    </button>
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
                        class="px-2 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[10px] sm:text-[11px]"
                      >
                        <span class="sm:hidden">Lunas</span>
                        <span class="hidden sm:inline">Verifikasi Lunas</span>
                      </button>
                    {/if}
                  </div>
                </div>

                <!-- Rincian Harga Normal, Diskon & Total Ditagihkan -->
                <div class="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 space-y-1 text-[11px]">
                  <div class="flex items-center justify-between text-slate-600">
                    <span>Harga Normal</span>
                    <span class="font-medium text-slate-800">{formatRupiah(bd.normalAmount)}</span>
                  </div>
                  <div class="flex items-center justify-between {bd.hasDiscount ? 'text-emerald-700 font-medium' : 'text-slate-500'}">
                    <span>
                      Diskon{bd.voucherCode ? ` [${bd.voucherCode}]` : ""}{bd.discountPercent !== null ? ` (${bd.discountPercent}%)` : ""}
                    </span>
                    <span>{bd.hasDiscount ? `- ${formatRupiah(bd.discountAmount)}` : formatRupiah(0)}</span>
                  </div>
                  {#if bd.hasProration}
                    <div class="flex items-center justify-between text-indigo-700 font-medium">
                      <span>Kredit Sisa Masa</span>
                      <span>- {formatRupiah(bd.prorationCredit)}</span>
                    </div>
                  {/if}
                  <div class="flex items-center justify-between font-bold text-slate-900 pt-1 border-t border-slate-200/80 text-xs">
                    <span>Total Ditagihkan</span>
                    <span class="text-indigo-700">{formatRupiah(bd.totalBilled)}</span>
                  </div>
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>

      <div class="px-4 sm:px-5 py-3 border-t border-slate-100 flex justify-end">
        <button type="button" onclick={onClose} class="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs">
          Tutup
        </button>
      </div>
    </div>
  </div>
{/if}
