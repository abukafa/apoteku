<script lang="ts">
  import { Users, UserCheck, CreditCard, AlertCircle } from "lucide-svelte";
  import MetricCard from "$lib/components/ui/MetricCard.svelte";
  import { formatRupiah } from "@apoteku/core";
  import type { CustomerState } from "../customerController.svelte";

  let { ctrl }: { ctrl: CustomerState } = $props();
</script>

{#if !ctrl.isCashier}
  <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
    <MetricCard
      title="Total Pelanggan"
      value="{ctrl.customers.length} Orang"
      subtext="Pasien umum, resep & klinik"
      icon={Users}
      variant="brand"
    />
    <MetricCard
      title="Member Aktif"
      value="{ctrl.activeMembersCount} Pasien"
      subtext="Pemegang kartu loyalitas"
      icon={UserCheck}
      variant="default"
    />
    <MetricCard
      title="Piutang Berjalan"
      value={formatRupiah(ctrl.totalReceivables, false)}
      subtext="{ctrl.debtCustomers.length} Akun bon tempo"
      icon={CreditCard}
      variant="warning"
    />
    <MetricCard
      title="Jatuh Tempo"
      value={formatRupiah(ctrl.dueSoonReceivables, false)}
      subtext={ctrl.dueSoonReceivables > 0 ? "Segera jatuh tempo" : "Tidak ada piutang jatuh tempo"}
      icon={AlertCircle}
      variant="danger"
    />
  </div>
{/if}
