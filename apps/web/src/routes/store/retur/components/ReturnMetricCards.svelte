<script lang="ts">
  import {
    ShoppingCart,
    ShoppingBag,
    AlertCircle,
    CheckCircle2
  } from "lucide-svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { ReturnState } from "../returnController.svelte";

  let { ctrl }: { ctrl: ReturnState } = $props();
</script>

{#if !ctrl.isCashier}
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <MetricCard
      title="Retur Pelanggan"
      value={formatRupiah(ctrl.totalCustomerRefunds, false)}
      subtext="{ctrl.branchCustomerReturns.length} Transaksi dibatalkan/ditukar"
      icon={ShoppingCart}
      variant="warning"
    />
    <MetricCard
      title="Retur ke PBF"
      value={formatRupiah(ctrl.totalSupplierCredit, false)}
      subtext="{ctrl.branchSupplierReturns.length} Klaim pengurang hutang"
      icon={ShoppingBag}
      variant="brand"
    />
    <MetricCard
      title="Klaim PBF Aktif"
      value="{ctrl.activePbfClaimsCount} Klaim PBF"
      subtext="Menunggu nota kredit / ganti batch"
      icon={AlertCircle}
      variant="danger"
    />
    <MetricCard
      title="Karantina Stok"
      value="{ctrl.quarantinedItemsCount} Batch"
      subtext="Stok retur dipisah di karantina"
      icon={CheckCircle2}
      variant="success"
    />
  </div>
{/if}
