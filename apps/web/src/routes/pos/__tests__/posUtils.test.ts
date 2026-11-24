import { describe, it, expect } from "bun:test";
import { generateInvoiceNo, toValidPriceTier, RAW_MODE_CONFIG } from "../utils";

describe("pos utils", () => {
  it("generateInvoiceNo harus menghasilkan format nomor nota standar INV/YYYYMMDD/RANDOM", () => {
    const inv = generateInvoiceNo("general");
    expect(inv.startsWith("INV/")).toBe(true);
    const parts = inv.split("/");
    expect(parts.length).toBe(3);
    expect(parts[1].length).toBe(8); // YYYYMMDD
  });

  it("generateInvoiceNo harus menghasilkan prefix RSP jika tier adalah prescription", () => {
    const rsp = generateInvoiceNo("prescription");
    expect(rsp.startsWith("RSP/")).toBe(true);
  });

  it("toValidPriceTier harus memetakan string tier ke tipe resmi yang valid", () => {
    expect(toValidPriceTier("resep")).toBe("prescription");
    expect(toValidPriceTier("prescription")).toBe("prescription");
    expect(toValidPriceTier("grosir")).toBe("wholesale");
    expect(toValidPriceTier("wholesale")).toBe("wholesale");
    expect(toValidPriceTier("member")).toBe("member");
    expect(toValidPriceTier("delivery")).toBe("delivery");
    expect(toValidPriceTier("antar")).toBe("delivery");
    expect(toValidPriceTier("umum")).toBe("general");
    expect(toValidPriceTier(undefined)).toBe("general");
    expect(toValidPriceTier("invalid_tier")).toBe("general");
  });

  it("RAW_MODE_CONFIG harus memiliki konfigurasi UI lengkap untuk setiap price tier", () => {
    const tiers = ["general", "prescription", "member", "wholesale", "delivery"] as const;
    for (const t of tiers) {
      const cfg = RAW_MODE_CONFIG[t];
      expect(cfg).toBeDefined();
      expect(typeof cfg.name).toBe("string");
      expect(typeof cfg.shortName).toBe("string");
      expect(typeof cfg.badge).toBe("string");
      expect(typeof cfg.accentColor).toBe("string");
    }
  });
});
