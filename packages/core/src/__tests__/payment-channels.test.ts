import { describe, expect, it } from "bun:test";
import {
  buildMidtransChargePayload,
  canAccessApi,
  extractMidtransPaymentInstructions,
  getPaymentChannelMeta,
  normalizeEnabledPaymentChannels,
  PAYMENT_CHANNEL_CATALOG
} from "../index.js";

describe("Multi-Channel Payment Catalog, Midtrans Payloads & RBAC", () => {
  it("builds valid Midtrans Core API payloads for QRIS, all VA banks, Mandiri Bill, and E-Wallets", () => {
    const bca = buildMidtransChargePayload({
      channel: "VA_BCA",
      orderId: "INV-001-BCA",
      grossAmount: 250000
    });
    expect(bca.payment_type).toBe("bank_transfer");
    expect((bca.bank_transfer as any).bank).toBe("bca");

    const bsi = buildMidtransChargePayload({
      channel: "VA_BSI",
      orderId: "INV-001-BSI",
      grossAmount: 250000
    });
    expect(bsi.payment_type).toBe("bank_transfer");
    expect((bsi.bank_transfer as any).bank).toBe("bsi");

    const mandiri = buildMidtransChargePayload({
      channel: "VA_MANDIRI",
      orderId: "INV-001-MDR",
      grossAmount: 850000,
      itemName: "Growth Plan"
    });
    expect(mandiri.payment_type).toBe("echannel");
    expect((mandiri.echannel as any).bill_info2).toBe("Growth Plan");

    const permata = buildMidtransChargePayload({
      channel: "VA_PERMATA",
      orderId: "INV-001-PRM",
      grossAmount: 150000
    });
    expect(permata.payment_type).toBe("permata");

    const gopay = buildMidtransChargePayload({
      channel: "GOPAY",
      orderId: "POS-001-GPY",
      grossAmount: 45000,
      callbackUrl: "https://apoteku.id/store/pos"
    });
    expect(gopay.payment_type).toBe("gopay");
    expect((gopay.gopay as any).enable_callback).toBe(true);

    const shopee = buildMidtransChargePayload({
      channel: "SHOPEEPAY",
      orderId: "POS-001-SPY",
      grossAmount: 45000,
      callbackUrl: "https://apoteku.id/store/pos"
    });
    expect(shopee.payment_type).toBe("shopeepay");
  });

  it("extracts standardized instructions from VA, Mandiri echannel, Permata, and E-Wallet responses", () => {
    const exp = "2026-12-24T15:00:00.000Z";

    const vaRes = extractMidtransPaymentInstructions(
      "VA_BNI",
      "SANDBOX",
      {
        transaction_id: "tx-bni-1",
        order_id: "INV-002-BNI",
        transaction_status: "pending",
        va_numbers: [{ bank: "bni", va_number: "9881234567890" }]
      },
      "INV-002-BNI",
      250000,
      exp
    );
    expect(vaRes.bankName).toBe("BNI");
    expect(vaRes.vaNumber).toBe("9881234567890");

    const mandiriRes = extractMidtransPaymentInstructions(
      "VA_MANDIRI",
      "SANDBOX",
      {
        transaction_id: "tx-mdr-1",
        order_id: "INV-002-MDR",
        transaction_status: "pending",
        biller_code: "70012",
        bill_key: "41234567890"
      },
      "INV-002-MDR",
      850000,
      exp
    );
    expect(mandiriRes.billerCode).toBe("70012");
    expect(mandiriRes.billKey).toBe("41234567890");

    const permataRes = extractMidtransPaymentInstructions(
      "VA_PERMATA",
      "SANDBOX",
      {
        transaction_id: "tx-prm-1",
        order_id: "INV-002-PRM",
        transaction_status: "pending",
        permata_va_number: "852800012345"
      },
      "INV-002-PRM",
      150000,
      exp
    );
    expect(permataRes.vaNumber).toBe("852800012345");

    const gopayRes = extractMidtransPaymentInstructions(
      "GOPAY",
      "SANDBOX",
      {
        transaction_id: "tx-gpy-1",
        order_id: "POS-002-GPY",
        transaction_status: "pending",
        actions: [
          { name: "generate-qr-code", url: "https://api.sandbox.midtrans.com/v2/gopay/tx-gpy-1/qr-code" },
          { name: "deeplink-redirect", url: "https://simulator.sandbox.midtrans.com/gopay/ui/checkout?id=1" }
        ]
      },
      "POS-002-GPY",
      50000,
      exp
    );
    expect(gopayRes.qrImageUrl).toContain("/qr-code");
    expect(gopayRes.deeplinkUrl).toContain("checkout");
  });

  it("rejects unknown channels, manual Midtrans payload requests, and enforces /pos/payments RBAC", () => {
    expect(() => getPaymentChannelMeta("CRYPTO_COIN")).toThrow();
    expect(() =>
      buildMidtransChargePayload({
        channel: "MANUAL_TRANSFER",
        orderId: "INV-MNL-1",
        grossAmount: 100000
      })
    ).toThrow();
    expect(() =>
      buildMidtransChargePayload({
        channel: "VA_BCA",
        orderId: "INV-0",
        grossAmount: 0
      })
    ).toThrow();

    expect(normalizeEnabledPaymentChannels(["VA_BCA", "INVALID", "GOPAY"])).toEqual(["VA_BCA", "GOPAY"]);
    expect(normalizeEnabledPaymentChannels(null).length).toBe(PAYMENT_CHANNEL_CATALOG.length);

    expect(canAccessApi("CASHIER", "/pos/payments/charge", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/pos/payments/POS-1/status", "GET").allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/pos/payments/charge", "POST").allowed).toBe(false);
    expect(canAccessApi("GUEST", "/pos/payments/charge", "POST").allowed).toBe(false);
  });
});
