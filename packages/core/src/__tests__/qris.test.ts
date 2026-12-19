import { describe, expect, it } from "bun:test";
import { computeCrc16Ccitt, generateDynamicQris, canAccessApi } from "../index.js";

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
  });
});
