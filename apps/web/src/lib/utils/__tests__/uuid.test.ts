import { describe, it, expect } from "bun:test";
import { generateUuid, isValidUuid } from "../uuid";

describe("uuid utils (HTTP & HTTPS safe)", () => {
  it("harus menghasilkan UUID v4 36 karakter yang valid", () => {
    const id = generateUuid();
    expect(id.length).toBe(36);
    expect(isValidUuid(id)).toBe(true);
  });

  it("harus menghasilkan UUID unik pada setiap pemanggilan", () => {
    const set = new Set(Array.from({ length: 50 }, () => generateUuid()));
    expect(set.size).toBe(50);
  });

  it("harus tetap menghasilkan UUID valid saat crypto.randomUUID undefined (konteks HTTP non-HTTPS)", () => {
    const originalRandomUUID = crypto.randomUUID;
    try {
      Object.defineProperty(crypto, "randomUUID", {
        value: undefined,
        configurable: true,
        writable: true
      });
      const id1 = generateUuid();
      const id2 = generateUuid();
      expect(isValidUuid(id1)).toBe(true);
      expect(isValidUuid(id2)).toBe(true);
      expect(id1).not.toBe(id2);
    } finally {
      Object.defineProperty(crypto, "randomUUID", {
        value: originalRandomUUID,
        configurable: true,
        writable: true
      });
    }
  });

  it("isValidUuid harus menolak ID non-UUID seperti fallback lama 21 karakter atau 'ALL'", () => {
    expect(isValidUuid("01931818-019af9e12345")).toBe(false);
    expect(isValidUuid("ALL")).toBe(false);
    expect(isValidUuid("")).toBe(false);
    expect(isValidUuid(null)).toBe(false);
    expect(isValidUuid("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
  });
});
