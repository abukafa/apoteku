<script lang="ts">
  import CashSourcePicker from "$lib/components/ui/CashSourcePicker.svelte";
  import type {
    DirectPurchaseAccount,
    DirectPurchaseCashValidationResult
  } from "@apoteku/core";
  import type { DrawerBalanceInfo } from "../types";

  let {
    paymentAccount = $bindable<DirectPurchaseAccount>("KAS_LACI"),
    grandTotal = 0,
    drawerInfo = null,
    isLoadingDrawer = false,
    drawerError = "",
    cashValidation,
    primaryBankHint = "Rekening bank operasional apotek",
    onRefreshDrawer
  }: {
    paymentAccount: DirectPurchaseAccount;
    grandTotal: number;
    drawerInfo: DrawerBalanceInfo | null;
    isLoadingDrawer: boolean;
    drawerError: string;
    cashValidation: DirectPurchaseCashValidationResult;
    primaryBankHint?: string;
    onRefreshDrawer: () => void;
  } = $props();
</script>

<CashSourcePicker
  bind:paymentAccount
  {grandTotal}
  {drawerInfo}
  {isLoadingDrawer}
  {drawerError}
  {cashValidation}
  {primaryBankHint}
  actionWord="pembelian"
  {onRefreshDrawer}
/>
