<script lang="ts">
  import DataTable from "$lib/components/ui/DataTable.svelte";
  import type { ConsoleTenantRow } from "../types";

  interface Props {
    tenants: ConsoleTenantRow[];
    total: number;
    isSuperAdmin: boolean;
  }

  let { tenants, total, isSuperAdmin }: Props = $props();

  function badgeClasses(tone: string): string {
    switch (tone) {
      case "emerald":
        return "bg-emerald-50 text-emerald-700 border-emerald-200";
      case "amber":
        return "bg-amber-50 text-amber-700 border-amber-200";
      case "rose":
        return "bg-rose-50 text-rose-700 border-rose-200";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  }
</script>

<DataTable
  title="Ringkasan Tenant"
  subtitle="Menampilkan jumlah cabang, pengguna, dan status langganan masing-masing tenant"
  showSearch={false}
  totalCount={total}
  currentPage={1}
  totalPages={1}
  pageSize={tenants.length || 10}
  emptyText="Belum ada data tenant terdaftar."
>
  {#snippet actions()}
    <a
      href="/console/tenants"
      class="px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-600 hover:text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-colors shrink-0"
    >
      {isSuperAdmin ? `Kelola Semua (${total}) →` : "Detail Tenant →"}
    </a>
  {/snippet}

  {#snippet header()}
    <th class="py-3 px-4">Tenant (Apotek)</th>
    <th class="py-3 px-3 text-center">Jumlah Cabang</th>
    <th class="py-3 px-3 text-center">Jumlah User</th>
    <th class="py-3 px-4 text-right">Status</th>
  {/snippet}

  {#snippet rows()}
    {#each tenants as t (t.id)}
      <tr class="hover:bg-slate-50/70 transition-colors text-xs">
        <td class="py-3.5 px-4">
          <div class="font-semibold text-slate-900">{t.name}</div>
          <div class="text-[11px] text-slate-500 font-mono">{t.displaySubdomain}</div>
        </td>
        <td class="py-3.5 px-3 text-center font-medium text-slate-700">
          {t.branchCount || 0} Cabang
        </td>
        <td class="py-3.5 px-3 text-center font-medium text-slate-700">
          {t.userCount || 0} User
        </td>
        <td class="py-3.5 px-4 text-right">
          <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {badgeClasses(t.badge.tone)}">
            {t.badge.label}
          </span>
        </td>
      </tr>
    {/each}
  {/snippet}
</DataTable>
