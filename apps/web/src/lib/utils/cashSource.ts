import type { BankAccountItem, TenantProfile } from "$lib/stores/tenantStore.svelte";

const DEFAULT_BANK_SUB_OPTIONS = [
  "TRANSFER_BRI (Rekening Apotek BRI)",
  "TRANSFER_MANDIRI (Rekening Mandiri)",
  "BILYET_GIRO (Giro Jatuh Tempo)"
] as const;

export const GIRO_SUB_OPTION = "BILYET_GIRO (Giro Jatuh Tempo)";

export function getBankPaymentSubOptions(tenant?: Partial<TenantProfile> | null): string[] {
  const accounts = Array.isArray(tenant?.bankAccounts)
    ? tenant!.bankAccounts.filter((b): b is BankAccountItem => Boolean(b?.bank?.trim()))
    : [];

  if (accounts.length === 0) {
    return [...DEFAULT_BANK_SUB_OPTIONS];
  }

  const ordered = [...accounts].sort((a, b) => Number(Boolean(b.isDefault)) - Number(Boolean(a.isDefault)));
  const options = ordered.map((acc) => {
    const code = acc.bank.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");
    const detail = acc.accountNumber?.trim()
      ? `${acc.bank.trim()} • ${acc.accountNumber.trim()}`
      : acc.bank.trim();
    return `TRANSFER_${code} (${detail})`;
  });

  return [...options, GIRO_SUB_OPTION];
}

export function resolveBankCardDisplay(
  selectedMethod: string | null | undefined,
  tenant?: Partial<TenantProfile> | null
): { title: string; hint: string } {
  const raw = String(selectedMethod || "").trim();
  const upper = raw.toUpperCase();

  if (upper.includes("GIRO") || upper.includes("BILYET")) {
    return {
      title: "Bilyet Giro",
      hint: "Giro Jatuh Tempo • Pembayaran via Warkat/Giro Bank"
    };
  }

  const accounts = Array.isArray(tenant?.bankAccounts) ? tenant!.bankAccounts : [];
  const parenMatch = raw.match(/\(([^)]+)\)/);
  const innerLabel = parenMatch?.[1]?.trim() || "";
  const prefixCode = raw.split("(")[0].trim().replace(/^TRANSFER_/i, "").replace(/_/g, " ").trim();

  const matchedAccount = accounts.find((acc) => {
    const bankName = (acc.bank || "").trim();
    if (!bankName) return false;
    const bankUpper = bankName.toUpperCase();
    const accNum = (acc.accountNumber || "").trim();
    return (
      (accNum && raw.includes(accNum)) ||
      upper.includes(`TRANSFER_${bankUpper.replace(/[^A-Z0-9]+/g, "_")}`) ||
      upper.includes(bankUpper)
    );
  });

  if (matchedAccount) {
    return {
      title: `Transfer ${matchedAccount.bank.trim()}`,
      hint: [matchedAccount.accountNumber?.trim(), matchedAccount.accountHolder?.trim()]
        .filter(Boolean)
        .join(" • ") || innerLabel || "Rekening bank operasional"
    };
  }

  if (prefixCode) {
    return {
      title: `Transfer ${prefixCode}`,
      hint: innerLabel || "Transfer rekening bank operasional"
    };
  }

  if (tenant?.bankName && tenant?.bankAccountNumber) {
    return {
      title: `Transfer ${tenant.bankName}`,
      hint: `${tenant.bankAccountNumber}${tenant.bankAccountHolder ? ` • ${tenant.bankAccountHolder}` : ""}`
    };
  }

  return {
    title: "Transfer Bank / Giro",
    hint: "Transfer rekening bank / giro operasional"
  };
}
