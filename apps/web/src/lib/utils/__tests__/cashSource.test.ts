import { describe, it, expect } from "bun:test";
import { getBankPaymentSubOptions, resolveBankCardDisplay, GIRO_SUB_OPTION } from "../cashSource";

const mockTenant = {
  bankName: "BRI",
  bankAccountNumber: "0123-01-000456-50-8",
  bankAccountHolder: "Apotek Hafidz Farma",
  bankAccounts: [
    { bank: "BRI", accountNumber: "0123-01-000456-50-8", accountHolder: "Apotek Hafidz Farma", isDefault: true },
    { bank: "Mandiri", accountNumber: "1310098765432", accountHolder: "Apotek Hafidz Farma", isDefault: false }
  ]
};

describe("cashSource helpers", () => {
  it("getBankPaymentSubOptions harus membangun daftar rekening dari profil tenant + Bilyet Giro", () => {
    const opts = getBankPaymentSubOptions(mockTenant);
    expect(opts).toEqual([
      "TRANSFER_BRI (BRI • 0123-01-000456-50-8)",
      "TRANSFER_MANDIRI (Mandiri • 1310098765432)",
      GIRO_SUB_OPTION
    ]);
  });

  it("getBankPaymentSubOptions harus fallback ke opsi standar bila bankAccounts kosong", () => {
    const opts = getBankPaymentSubOptions({ bankAccounts: [] });
    expect(opts).toEqual([
      "TRANSFER_BRI (Rekening Apotek BRI)",
      "TRANSFER_MANDIRI (Rekening Mandiri)",
      GIRO_SUB_OPTION
    ]);
  });

  it("resolveBankCardDisplay harus mengubah judul & hint kartu mengikuti opsi bank/giro yang dipilih", () => {
    expect(resolveBankCardDisplay("TRANSFER_BRI (BRI • 0123-01-000456-50-8)", mockTenant)).toEqual({
      title: "Transfer BRI",
      hint: "0123-01-000456-50-8 • Apotek Hafidz Farma"
    });

    expect(resolveBankCardDisplay("TRANSFER_MANDIRI (Mandiri • 1310098765432)", mockTenant)).toEqual({
      title: "Transfer Mandiri",
      hint: "1310098765432 • Apotek Hafidz Farma"
    });

    expect(resolveBankCardDisplay("TRANSFER_MANDIRI (Rekening Mandiri)", null)).toEqual({
      title: "Transfer MANDIRI",
      hint: "Rekening Mandiri"
    });

    expect(resolveBankCardDisplay(GIRO_SUB_OPTION, mockTenant)).toEqual({
      title: "Bilyet Giro",
      hint: "Giro Jatuh Tempo • Pembayaran via Warkat/Giro Bank"
    });
  });
});
