import { describe, expect, it } from "bun:test";
import {
  computeCrc16Ccitt,
  generateDynamicQris,
  canAccessApi,
  detectMidtransEnvironment,
  computeMidtransSignature,
  verifyMidtransWebhookSignature,
  mapMidtransQrisStatus,
  normalizeMidtransGrossAmount
} from "../index.js";

const SAMPLE_STATIC_QRIS =
  "00020101021126570011ID.DANA.WWW011893600915300000000102090000000010303UMI51440014ID.CO.QRIS.WWW0215ID10200000000010303UMI5204591253033605802ID5917APOTEKU INDONESIA6007JAKARTA6105123406304ABCD";

describe("EMVCo Dynamic QRIS Generator & Billing RBAC", () => {
  it("converts static QRIS to dynamic QRIS with exact amount and valid CRC-16", () => {
    const dyn = generateDynamicQris(SAMPLE_STATIC_QRIS, 299000);
    expect(dyn.includes("010212")).toBe(true);
    expect(dyn.includes("010211")).toBe(false);
    expect(dyn.includes("53033605406299000")).toBe(true);

    const payloadWithoutChecksum = dyn.slice(0, -4);
    const checksum = dyn.slice(-4);
    expect(computeCrc16Ccitt(payloadWithoutChecksum)).toBe(checksum);
  });

  it("throws on invalid QRIS or non-positive amount", () => {
    expect(() => generateDynamicQris("INVALID_QRIS", 10000)).toThrow();
    expect(() => generateDynamicQris(SAMPLE_STATIC_QRIS, 0)).toThrow();
  });

  it("enforces billing plan & QRIS config RBAC strictly", () => {
    expect(canAccessApi("OWNER", "/console/billing/plans", "POST").allowed).toBe(false);
    expect(canAccessApi("OWNER", "/console/billing/qris-config", "POST").allowed).toBe(false);
    expect(canAccessApi("OWNER", "/console/billing/auto-generate", "POST").allowed).toBe(false);
    expect(canAccessApi("OWNER", "/console/billing/upgrade", "POST").allowed).toBe(true);

    expect(canAccessApi("SUPERADMIN", "/console/billing/plans", "POST").allowed).toBe(true);
    expect(canAccessApi("SUPERADMIN", "/console/billing/qris-config", "POST").allowed).toBe(true);
    expect(canAccessApi("SUPERADMIN", "/console/billing/auto-generate", "POST").allowed).toBe(true);

    expect(canAccessApi("CASHIER", "/pos/qris/charge", "POST").allowed).toBe(true);
    expect(canAccessApi("CASHIER", "/pos/qris/POS-123/status", "GET").allowed).toBe(true);
    expect(canAccessApi("INVENTORY", "/pos/qris/charge", "POST").allowed).toBe(false);
    expect(canAccessApi("GUEST", "/pos/qris/charge", "POST").allowed).toBe(false);
    expect(canAccessApi("OWNER", "/console/billing/invoices/123/status", "GET").allowed).toBe(true);
  });

  it("detects Midtrans Sandbox vs Production safely from server key prefix", () => {
    expect(detectMidtransEnvironment("")).toEqual({
      configured: false,
      mode: "UNCONFIGURED",
      baseUrl: "https://api.sandbox.midtrans.com/v2",
      keyPrefix: null
    });

    const sb = detectMidtransEnvironment("SB-Mid-server-TESTKEY123456");
    expect(sb.configured).toBe(true);
    expect(sb.mode).toBe("SANDBOX");
    expect(sb.baseUrl).toBe("https://api.sandbox.midtrans.com/v2");

    const prod = detectMidtransEnvironment("Mid-server-PRODKEY123456");
    expect(prod.configured).toBe(true);
    expect(prod.mode).toBe("PRODUCTION");
    expect(prod.baseUrl).toBe("https://api.midtrans.com/v2");
  });

  it("verifies authentic Midtrans webhook SHA-512 signature and rejects tampering", async () => {
    const serverKey = "SB-Mid-server-DEMO123456";
    const orderId = "INV-20261222-001";
    const statusCode = "200";
    const grossAmount = "250000.00";
    const sig = await computeMidtransSignature(orderId, statusCode, grossAmount, serverKey);

    expect(
      await verifyMidtransWebhookSignature(
        {
          order_id: orderId,
          status_code: statusCode,
          gross_amount: grossAmount,
          signature_key: sig
        },
        serverKey
      )
    ).toBe(true);

    // Nominal diubah -> wajib ditolak
    expect(
      await verifyMidtransWebhookSignature(
        {
          order_id: orderId,
          status_code: statusCode,
          gross_amount: "1000.00",
          signature_key: sig
        },
        serverKey
      )
    ).toBe(false);

    // Signature kosong / secret kosong -> wajib ditolak
    expect(await verifyMidtransWebhookSignature({ order_id: orderId }, serverKey)).toBe(false);
    expect(
      await verifyMidtransWebhookSignature(
        { order_id: orderId, status_code: statusCode, gross_amount: grossAmount, signature_key: sig },
        ""
      )
    ).toBe(false);
  });

  it("maps Midtrans QRIS statuses and normalizes gross amount", () => {
    expect(mapMidtransQrisStatus("settlement")).toBe("PAID");
    expect(mapMidtransQrisStatus("capture", "accept")).toBe("PAID");
    expect(mapMidtransQrisStatus("capture", "challenge")).toBe("FAILED");
    expect(mapMidtransQrisStatus("expire")).toBe("EXPIRED");
    expect(mapMidtransQrisStatus("cancel")).toBe("FAILED");
    expect(mapMidtransQrisStatus("deny")).toBe("FAILED");
    expect(mapMidtransQrisStatus("pending")).toBe("PENDING");

    expect(normalizeMidtransGrossAmount(250000.4)).toBe(250000);
    expect(() => normalizeMidtransGrossAmount(0)).toThrow();
    expect(() => normalizeMidtransGrossAmount(-500)).toThrow();
  });
});
