<script lang="ts">
  import { ShoppingBag, Clock, AlertCircle, Building2 } from "lucide-svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { PurchaseInvoiceRecord } from "../types";

  let {
    totalPurchases = 0,
    purchasesCount = 0,
    directPurchasesCount = 0,
    totalUnpaidDebt = 0,
    unpaidInvoicesCount = 0,
    overdueOrDueInvoices = [],
    totalConsignmentUnsettled = 0,
    activeConsignmentsCount = 0
  }: {
    totalPurchases?: number;
    purchasesCount?: number;
    directPurchasesCount?: number;
    totalUnpaidDebt?: number;
    unpaidInvoicesCount?: number;
    overdueOrDueInvoices?: PurchaseInvoiceRecord[];
    totalConsignmentUnsettled?: number;
    activeConsignmentsCount?: number;
  } = $props();
</script>

<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
  <MetricCard
    title="Total Pembelian"
    value={formatRupiah(totalPurchases, false)}
    subtext={`${purchasesCount} Faktur PBF • ${directPurchasesCount} Langsung`}
    icon={ShoppingBag}
    variant="brand"
  />
  <MetricCard
    title="Hutang Belum Lunas"
    value={formatRupiah(totalUnpaidDebt, false)}
    subtext={`${unpaidInvoicesCount} Faktur kredit berjalan`}
    icon={Clock}
    variant="warning"
  />
  <MetricCard
    title="Jatuh Tempo"
    value={`${overdueOrDueInvoices.length} Faktur`}
    subtext={overdueOrDueInvoices[0]?.supplierName || "Tidak ada tagihan mendesak"}
    icon={AlertCircle}
    variant="danger"
  />
  <MetricCard
    title="Setoran Konsinyasi"
    value={formatRupiah(totalConsignmentUnsettled, false)}
    subtext={`${activeConsignmentsCount} item titipan aktif`}
    icon={Building2}
    variant="default"
  />
</div>
