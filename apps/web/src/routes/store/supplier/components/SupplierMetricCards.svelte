<script lang="ts">
  import { Building2, Clock, AlertCircle } from "lucide-svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { SupplierState } from "../supplierController.svelte";
    import { CircleRupiahSign, RupiahSign } from "$lib/components/icons";

  let { ctrl }: { ctrl: SupplierState } = $props();
</script>

<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
  <MetricCard
    title="Total PBF Rekanan"
    value="{ctrl.suppliers.length} Vendor"
    subtext="Distributor resmi terdaftar"
    icon={Building2}
    variant="brand"
  />
  <MetricCard
    title="Hutang Dagang"
    value={formatRupiah(ctrl.totalPayables, false)}
    subtext="{ctrl.pbfDebts.length} Faktur belum lunas"
    icon={CircleRupiahSign}
    variant="warning"
  />
  <MetricCard
    title="Jatuh Tempo"
    value="{ctrl.overdueOrDueSoonDebts.length} Faktur"
    subtext="Perlu segera dibayarkan"
    icon={Clock}
    variant={ctrl.overdueOrDueSoonDebts.length > 0 ? "danger" : "default"}
  />
  <MetricCard
    title="Status Faktur"
    value="{ctrl.pbfDebts.filter((d) => d.status === 'CURRENT').length} Lancar"
    subtext="{ctrl.pbfDebts.filter((d) => d.status === 'OVERDUE').length} Lewat tempo"
    icon={AlertCircle}
    variant="default"
  />
</div>
