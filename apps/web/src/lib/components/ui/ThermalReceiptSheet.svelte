<script module lang="ts">
  import { tick } from "svelte";
  import { tenantStore } from "$lib/stores/tenantStore.svelte";

  export interface ThermalReceiptBatch {
    batchNumber: string;
    expiryDate?: string | null;
  }

  export interface ThermalReceiptItem {
    name: string;
    unit?: string | null;
    quantity: number;
    unitPrice: number;
    subtotal: number;
    batches?: ThermalReceiptBatch[];
  }

  export interface ThermalReceiptData {
    storeName?: string;
    branchName?: string | null;
    branchAddress?: string | null;
    branchPhone?: string | null;
    sia?: string | null;
    pharmacistName?: string | null;
    invoiceNumber: string;
    transactionTime: string | Date;
    cashierName?: string | null;
    customerName?: string | null;
    priceTier?: string | null;
    patientName?: string | null;
    doctorName?: string | null;
    paymentMethod?: string | null;
    items: ThermalReceiptItem[];
    subtotal: number;
    discountAmount?: number;
    taxAmount?: number;
    tuslahAmount?: number;
    embalaseAmount?: number;
    shippingCost?: number;
    shippingCourier?: string | null;
    serviceFee?: number;
    serviceFeeNote?: string | null;
    roundingAmount?: number;
    grandTotal: number;
    paidAmount: number;
    changeAmount: number;
    isReprint?: boolean;
  }

  export function formatThermalDateTime(value: string | Date | null | undefined): string {
    if (!value) return "-";
    if (value instanceof Date) return value.toLocaleString("id-ID");
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toLocaleString("id-ID");
    return String(value);
  }

  export function isPrescriptionReceipt(data: Pick<ThermalReceiptData, "priceTier">): boolean {
    const tier = String(data?.priceTier || "").trim().toUpperCase();
    return tier === "RESEP" || tier === "PRESCRIPTION";
  }

  export function formatThermalRupiah(amount: number | string | null | undefined): string {
    const n = Math.round(Number(amount || 0));
    const abs = Math.abs(n).toLocaleString("id-ID");
    return n < 0 ? `-Rp ${abs}` : `Rp ${abs}`;
  }

  export function mapCheckoutToThermalReceipt(result: any, branch?: any): ThermalReceiptData {
    const p = result?.payload ?? {};
    const items: ThermalReceiptItem[] = (p.items || [])
      .filter((item: any) => !item.isVoided && Number(item.quantity ?? item.qty ?? 0) > 0)
      .map((item: any) => ({
        name: item.name || "Obat",
        unit: item.selectedUnit || item.unit || "",
        quantity: Number(item.quantity || 0),
        unitPrice: Number(item.unitPrice || 0),
        subtotal: Number(item.subtotal || 0),
        batches: Array.isArray(item.batches)
          ? item.batches.map((b: any) => ({
              batchNumber: b.batchNumber || "-",
              expiryDate: b.expiryDate || "-"
            }))
          : []
      }));

    const primaryPharmacist = Array.isArray(branch?.pharmacistName)
      ? (branch.pharmacistName[0] || "")
      : (branch?.pharmacistName || "");

    return {
      storeName: (tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase(),
      branchName: branch?.name || tenantStore.current?.name || "APOTEK HAFIDZ FARMA",
      branchAddress: branch?.address || tenantStore.current?.address || "",
      branchPhone: branch?.phone || tenantStore.current?.phone || "-",
      sia: branch?.siaNumber || branch?.sia || tenantStore.current?.siaNumber || "-",
      pharmacistName: primaryPharmacist || tenantStore.current?.pharmacistName || "-",
      invoiceNumber: result?.invoiceNumber || "-",
      transactionTime: result?.transactionTime || new Date().toISOString(),
      cashierName: p.cashierName || "Kasir Utama",
      customerName: p.customerName || "Umum",
      priceTier: (p.customerType || p.items?.[0]?.priceTier || "UMUM").toUpperCase(),
      patientName: p.patientName || null,
      doctorName: p.doctorName || null,
      paymentMethod: p.paymentMethod || "CASH",
      items,
      subtotal: Number(p.subtotal || 0),
      discountAmount: Number(p.invoiceDiscount || 0),
      taxAmount: Number(p.taxAmount || 0),
      tuslahAmount: Number(p.tuslahAmount || 0),
      embalaseAmount: Number(p.embalaseAmount || 0),
      shippingCost: Number(p.shippingCost || 0),
      shippingCourier: p.shippingCourier || p.deliveryCourier || null,
      serviceFee: Number(p.serviceFee || 0),
      serviceFeeNote: p.serviceFeeNote || null,
      roundingAmount: Number(p.roundingAmount || 0),
      grandTotal: Number(p.grandTotal || 0),
      paidAmount: Number(p.cashPaid || 0),
      changeAmount: Number(p.changeAmount || 0),
      isReprint: false
    };
  }

  export function mapSaleToThermalReceipt(trx: any, branchFallback?: any): ThermalReceiptData {
    const items: ThermalReceiptItem[] = (trx?.items || [])
      .filter((item: any) => !item.isVoided && Number(item.qty ?? item.quantity ?? 0) > 0)
      .map((item: any) => ({
        name: item.productName || item.name || "Obat",
        unit: item.unit || item.unitName || "",
        quantity: Number(item.qty ?? item.quantity ?? 0),
        unitPrice: Number(item.price ?? item.unitPrice ?? 0),
        subtotal: Number(item.subtotal ?? 0),
        batches: item.batchNo
          ? [{ batchNumber: item.batchNo, expiryDate: item.expDate || "-" }]
          : []
      }));

    const activeSubtotal = items.reduce((acc, it) => acc + it.subtotal, 0);
    const hasVoided = (trx?.items || []).some((it: any) => it.isVoided);
    let subtotal = Number(trx?.subtotal || 0);
    let taxAmount = Number(trx?.taxAmount || 0);
    let grandTotal = Number(trx?.grandTotal || 0);
    let paidAmount = Number(trx?.paidAmount || 0);

    if (hasVoided && items.length > 0 && Math.abs(activeSubtotal - subtotal) > 1) {
      subtotal = activeSubtotal;
      const taxRate = Number(trx?.taxPercent || 11);
      taxAmount = taxRate > 0 ? Math.round(activeSubtotal * (taxRate / 100)) : 0;
      const rawTotal =
        activeSubtotal -
        Number(trx?.discountAmount || 0) +
        taxAmount +
        Number(trx?.tuslahAmount || 0) +
        Number(trx?.embalaseAmount || 0);
      grandTotal = Math.round(rawTotal / 100) * 100;
      paidAmount = grandTotal;
    }

    const fallbackPharmacist = Array.isArray(branchFallback?.pharmacistName)
      ? (branchFallback.pharmacistName[0] || "")
      : (branchFallback?.pharmacistName || "");
    const trxPharmacist = Array.isArray(trx?.pharmacistName)
      ? (trx.pharmacistName[0] || "")
      : (trx?.pharmacistName || "");

    return {
      storeName: (tenantStore.current?.name || "APOTEK HAFIDZ FARMA").toUpperCase(),
      branchName: trx?.branchName || branchFallback?.name || tenantStore.current?.name || "APOTEK HAFIDZ FARMA",
      branchAddress: trx?.branchAddress || branchFallback?.address || tenantStore.current?.address || "",
      branchPhone: trx?.branchPhone || branchFallback?.phone || tenantStore.current?.phone || "-",
      sia: trx?.sia || trx?.branchSiaNumber || branchFallback?.siaNumber || branchFallback?.sia || tenantStore.current?.siaNumber || null,
      pharmacistName: trxPharmacist || fallbackPharmacist || tenantStore.current?.pharmacistName || null,
      invoiceNumber: trx?.invoiceNo || trx?.invoiceNumber || "-",
      transactionTime: trx?.transactionTime || trx?.createdAt || new Date().toISOString(),
      cashierName: trx?.cashierName || "Kasir Utama",
      customerName: trx?.customerName || "Umum",
      priceTier: (trx?.transactionType || "UMUM").toUpperCase(),
      patientName: trx?.patientName || null,
      doctorName: trx?.doctorName || null,
      paymentMethod: trx?.paymentMethod || "CASH",
      items,
      subtotal,
      discountAmount: Number(trx?.discountAmount || 0),
      taxAmount,
      tuslahAmount: Number(trx?.tuslahAmount || 0),
      embalaseAmount: Number(trx?.embalaseAmount || 0),
      shippingCost: Number(trx?.shippingCost || 0),
      shippingCourier: trx?.shippingCourier || null,
      serviceFee: Number(trx?.serviceFee || 0),
      serviceFeeNote: trx?.serviceFeeNote || null,
      roundingAmount: Number(trx?.roundingAmount || 0),
      grandTotal,
      paidAmount,
      changeAmount: Number(trx?.changeAmount || 0),
      isReprint: true
    };
  }

  export async function triggerThermalPrint(onAfterPrint?: () => void): Promise<() => void> {
    if (typeof window === "undefined") return () => {};
    await tick();
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

    const handleAfterPrint = () => {
      onAfterPrint?.();
    };

    window.addEventListener("afterprint", handleAfterPrint, { once: true });
    window.print();

    return () => {
      window.removeEventListener("afterprint", handleAfterPrint);
    };
  }
</script>

<script lang="ts">
  import { portal } from "$lib/actions/portal";

  interface Props {
    receipt: ThermalReceiptData | null;
    /**
     * "print" (default): lembar cetak tersembunyi di-portal ke <body> untuk window.print().
     * "preview": kartu preview kertas struk interaktif di layar (mis. Modal Struk / Tab Printer).
     */
    mode?: "print" | "preview";
    /** Lebar kertas untuk mode preview ("58mm" | "80mm", default "80mm") */
    paperWidth?: "58mm" | "80mm";
  }

  let { receipt, mode = "print", paperWidth = "80mm" }: Props = $props();

  $effect(() => {
    if (typeof document === "undefined" || mode !== "print" || !receipt) return;

    document.body.classList.add("printing-thermal-receipt");
    let pageStyle = document.getElementById("apoteku-thermal-page-style") as HTMLStyleElement | null;
    let created = false;
    if (!pageStyle) {
      pageStyle = document.createElement("style");
      pageStyle.id = "apoteku-thermal-page-style";
      pageStyle.textContent = "@media print { @page { margin: 0; } }";
      document.head.appendChild(pageStyle);
      created = true;
    }

    return () => {
      document.body.classList.remove("printing-thermal-receipt");
      if (created) {
        pageStyle?.remove();
      }
    };
  });
</script>

{#snippet receiptContent(data: ThermalReceiptData, isPreview: boolean)}
  <!-- HEADER STRUK (DINAMIS DARI NAMA APOTEK, CABANG, ALAMAT, KONTAK & LEGALITAS) -->
  <div class="text-center space-y-0.5 {isPreview ? 'mb-2 pb-1' : 'mb-1.5'}">
    <div
      class="tracking-wide uppercase break-words leading-tight {isPreview
        ? 'font-black text-xs sm:text-sm text-slate-900'
        : 'font-bold text-[12px]'}"
    >
      {data.branchName || data.storeName || tenantStore.current.name}
    </div>
    {#if data.branchAddress || tenantStore.current.address}
      <div class="font-semibold text-[10.5px] leading-tight break-words {isPreview ? 'text-slate-700' : ''}">
        {data.branchAddress || tenantStore.current.address}
      </div>
    {/if}
    <div class="break-words {isPreview ? 'text-[10px] text-slate-600' : 'text-[9.5px]'}">
      Telp/WA: {data.branchPhone || tenantStore.current.phone}
    </div>
    {#if data.sia || tenantStore.current.siaNumber}
      <div class="text-[9.5px] break-words {isPreview ? 'text-slate-500' : ''}">
        SIA: {data.sia || tenantStore.current.siaNumber}
      </div>
    {/if}
    {#if data.pharmacistName || tenantStore.current.pharmacistName}
      <div class="text-[9.5px] break-words {isPreview ? 'text-slate-500' : ''}">
        Apoteker: {data.pharmacistName || tenantStore.current.pharmacistName}
      </div>
    {/if}
    {#if data.isReprint}
      <div
        class="text-[9px] uppercase tracking-wider {isPreview
          ? 'font-black text-amber-800 bg-amber-50 py-0.5 px-1 rounded mt-1 border border-amber-200'
          : 'font-bold pt-0.5'}"
      >
        ** CETAK ULANG / COPY STRUK **
      </div>
    {/if}
    {#if data.paymentMethod === "TEMPO"}
      <div
        class="text-[9.5px] font-black uppercase tracking-wider {isPreview
          ? 'text-rose-800 bg-rose-50 py-0.5 px-1 rounded mt-1 border border-rose-200'
          : 'pt-0.5'}"
      >
        ** TRANSAKSI BON / TEMPO **
      </div>
    {/if}
  </div>

  <!-- DOUBLE DIVIDER -->
  <hr class="thermal-receipt-double-divider border-0 border-t-2 border-slate-900 my-2" />

  <!-- INFORMASI TRANSAKSI -->
  <div class="space-y-0.5 text-[10px] {isPreview ? 'text-slate-700' : ''}">
    <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
      <span class="flex-shrink-0 {isPreview ? 'text-slate-500' : ''}">No. Faktur</span>
      <span class="font-mono text-right break-all {isPreview ? 'font-bold text-slate-900' : 'font-semibold'}">
        {data.invoiceNumber}
      </span>
    </div>
    <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
      <span class="flex-shrink-0 {isPreview ? 'text-slate-500' : ''}">Waktu</span>
      <span class="text-right flex-shrink-0">{formatThermalDateTime(data.transactionTime)}</span>
    </div>
    <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
      <span class="flex-shrink-0 {isPreview ? 'text-slate-500' : ''}">Kasir</span>
      <span class="text-right break-words {isPreview ? 'font-medium' : ''}">
        {data.cashierName || "Kasir Utama"}
      </span>
    </div>
    {#if isPrescriptionReceipt(data)}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class="flex-shrink-0 {isPreview ? 'text-slate-500' : ''}">Pasien</span>
        <span class="text-right break-words {isPreview ? 'font-medium' : ''}">
          {data.patientName || data.customerName || "Umum"}{data.priceTier ? ` (${data.priceTier})` : ""}
        </span>
      </div>
    {:else}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class="flex-shrink-0 {isPreview ? 'text-slate-500' : ''}">Pelanggan</span>
        <span class="text-right break-words {isPreview ? 'font-medium' : ''}">
          {data.customerName || data.patientName || "Umum"}{data.priceTier ? ` (${data.priceTier})` : ""}
        </span>
      </div>
    {/if}
    {#if data.doctorName}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class="flex-shrink-0 {isPreview ? 'text-slate-500' : ''}">Dokter</span>
        <span class="text-right break-words {isPreview ? 'font-medium' : ''}">{data.doctorName}</span>
      </div>
    {/if}
  </div>

  <!-- DIVIDER -->
  <hr class="thermal-receipt-divider border-0 border-t border-dashed border-slate-400 my-2" />

  <!-- RINCIAN ITEM OBAT / BARANG -->
  <div class="{isPreview ? 'space-y-1.5 text-[10.5px]' : 'space-y-1 text-[10px]'}">
    {#if data.items.length === 0}
      <div class="text-[9.5px] italic text-center {isPreview ? 'py-2 text-slate-400' : 'py-1'}">
        (Tidak ada rincian item)
      </div>
    {:else}
      {#each data.items as item}
        <div class="thermal-receipt-item space-y-0.5">
          <div class="font-bold break-words leading-tight {isPreview ? 'text-slate-900' : ''}">
            {item.name}
          </div>
          <div class="thermal-receipt-row flex justify-between items-baseline gap-2 {isPreview ? 'text-slate-700' : ''}">
            <span class="break-words">
              {item.quantity} {item.unit ? ` ${item.unit}` : ""} x {formatThermalRupiah(item.unitPrice)}
            </span>
            <span class="text-right flex-shrink-0 ml-auto {isPreview ? 'font-bold text-slate-900' : 'font-semibold'}">
              {formatThermalRupiah(item.subtotal)}
            </span>
          </div>
        </div>
      {/each}
    {/if}
  </div>

  <!-- DIVIDER -->
  <hr class="thermal-receipt-divider border-0 border-t border-dashed border-slate-400 my-2" />

  <!-- KALKULASI TOTAL AKHIR -->
  <div class="space-y-0.5 text-[10px] {isPreview ? 'text-slate-700' : ''}">
    <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
      <span class={isPreview ? "text-slate-600" : ""}>Subtotal</span>
      <span class="text-right flex-shrink-0 {isPreview ? 'font-medium' : ''}">
        {formatThermalRupiah(data.subtotal)}
      </span>
    </div>
    {#if (data.discountAmount ?? 0) > 0}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2 {isPreview ? 'text-rose-600 font-medium' : ''}">
        <span>Diskon Faktur</span>
        <span class="text-right flex-shrink-0">-{formatThermalRupiah(data.discountAmount)}</span>
      </div>
    {/if}
    {#if (data.taxAmount ?? 0) > 0}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>PPN (11%)</span>
        <span class="text-right flex-shrink-0">{formatThermalRupiah(data.taxAmount)}</span>
      </div>
    {/if}
    {#if (data.tuslahAmount ?? 0) > 0}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>Jasa / Tuslah</span>
        <span class="text-right flex-shrink-0">{formatThermalRupiah(data.tuslahAmount)}</span>
      </div>
    {/if}
    {#if (data.embalaseAmount ?? 0) > 0}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>Embalase / Wadah</span>
        <span class="text-right flex-shrink-0">{formatThermalRupiah(data.embalaseAmount)}</span>
      </div>
    {/if}
    {#if (data.serviceFee ?? 0) > 0 && !data.items.some((it) => it.name?.includes("[JASA]"))}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>
          Jasa / Tindakan{data.serviceFeeNote ? ` (${data.serviceFeeNote})` : ""}
        </span>
        <span class="text-right flex-shrink-0">{formatThermalRupiah(data.serviceFee)}</span>
      </div>
    {/if}
    {#if (data.shippingCost ?? 0) > 0 && !data.items.some((it) => it.name?.includes("[ONGKIR]"))}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>
          Ongkir{data.shippingCourier ? ` (${data.shippingCourier})` : ""}
        </span>
        <span class="text-right flex-shrink-0">{formatThermalRupiah(data.shippingCost)}</span>
      </div>
    {/if}
    {#if (data.roundingAmount ?? 0) !== 0}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>Pembulatan</span>
        <span class="text-right flex-shrink-0">{formatThermalRupiah(data.roundingAmount)}</span>
      </div>
    {/if}

    <hr class="thermal-receipt-divider border-0 border-t border-slate-300 my-1" />

    <div
      class="thermal-receipt-row flex justify-between items-baseline py-0.5 gap-2 {isPreview
        ? 'font-black text-xs text-slate-950'
        : 'font-bold text-[11.5px]'}"
    >
      <span>TOTAL AKHIR</span>
      <span class="text-right flex-shrink-0 {isPreview ? 'text-sm font-black' : ''}">
        {formatThermalRupiah(data.grandTotal)}
      </span>
    </div>

    {#if data.paymentMethod === "TEMPO"}
      <div class="thermal-receipt-row flex justify-between items-baseline font-semibold gap-2 {isPreview ? 'text-slate-800' : ''}">
        <span>Uang Muka (DP)</span>
        <span class="text-right flex-shrink-0">{formatThermalRupiah(data.paidAmount)}</span>
      </div>
      <div class="thermal-receipt-row flex justify-between items-baseline font-bold gap-2 {isPreview ? 'text-rose-600' : 'text-red-600'}">
        <span>Sisa Piutang (Bon)</span>
        <span class="text-right flex-shrink-0">
          {formatThermalRupiah(Math.max(0, (data.grandTotal || 0) - (data.paidAmount || 0)))}
        </span>
      </div>
    {:else}
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>Pembayaran ({data.paymentMethod || "CASH"})</span>
        <span class="text-right flex-shrink-0 {isPreview ? 'font-medium' : ''}">
          {formatThermalRupiah(data.paidAmount)}
        </span>
      </div>
      <div class="thermal-receipt-row flex justify-between items-baseline gap-2">
        <span class={isPreview ? "text-slate-600" : ""}>Kembalian</span>
        <span class="text-right flex-shrink-0 {isPreview ? 'font-medium' : ''}">
          {formatThermalRupiah(data.changeAmount)}
        </span>
      </div>
    {/if}
  </div>

  <!-- DOUBLE DIVIDER -->
  <hr class="thermal-receipt-double-divider border-0 border-t-2 border-slate-900 my-2" />

  <!-- FOOTER UCAPAN -->
  <div class="text-center space-y-0.5 text-[9.5px] break-words {isPreview ? 'text-slate-600 pt-1' : 'pt-0.5'}">
    <div class="break-words {isPreview ? 'italic text-slate-500' : ''}">
      -- {tenantStore.current.tagline || "Terima kasih atas kunjungan Anda"} --
    </div>
  </div>
{/snippet}

{#if receipt}
  {#if mode === "preview"}
    <!-- PREVIEW KERTAS STRUK TERMAL DI LAYAR (MODAL / PENGATURAN PRINTER) -->
    <div
      class="bg-white text-slate-900 font-mono shadow-lg border border-slate-300/80 rounded-xl p-4 sm:p-5 pb-6 sm:pb-7 mx-auto text-[11px] leading-relaxed transition-all select-all box-border self-start shrink-0 {paperWidth === '58mm' ? 'w-full max-w-[260px]' : 'w-full max-w-[320px]'}"
      style="height: fit-content !important; min-height: fit-content !important; align-self: flex-start !important; flex-shrink: 0 !important; display: block;"
    >
      {@render receiptContent(receipt, true)}
    </div>
  {:else}
    <!-- LEMBAR CETAK KHUSUS PRINTER TERMAL (TERSEMBUNYI DI LAYAR, MUNCUL PENUH TANPA CARD SAAT PRINT) -->
    <div
      use:portal
      id="thermal-receipt-sheet"
      class="thermal-receipt-sheet hidden print:block"
      aria-hidden="true"
    >
      {@render receiptContent(receipt, false)}
    </div>
  {/if}
{/if}
