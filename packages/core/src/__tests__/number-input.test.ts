import { describe, expect, it } from "bun:test";
import {
  formatNumberWithSeparator,
  sanitizeAndFormatNumberInput,
  parseFormattedNumber,
  clampNumericValue,
  computeFormattedCaretPosition
} from "../formatters/number-input.js";

describe("number-input formatter & parser", () => {
  it("harus memformat angka murni dengan thousand separator default (titik)", () => {
    expect(formatNumberWithSeparator(0)).toBe("0");
    expect(formatNumberWithSeparator(1500)).toBe("1.500");
    expect(formatNumberWithSeparator(1250000)).toBe("1.250.000");
  });

  it("harus mendukung custom thousand separator (koma, spasi, tanpa pemisah)", () => {
    expect(formatNumberWithSeparator(1250000, { thousandSeparator: "," })).toBe("1,250,000");
    expect(formatNumberWithSeparator(1250000, { thousandSeparator: " " })).toBe("1 250 000");
    expect(formatNumberWithSeparator(1250000, { thousandSeparator: "" })).toBe("1250000");
  });

  it("harus mendukung desimal dan negatif ketika diaktifkan", () => {
    expect(
      formatNumberWithSeparator(12500.75, {
        thousandSeparator: ".",
        allowDecimal: true,
        maxDecimals: 2
      })
    ).toBe("12.500,75");

    expect(
      formatNumberWithSeparator(-45000.5, {
        thousandSeparator: ",",
        allowDecimal: true,
        allowNegative: true
      })
    ).toBe("-45,000.5");
  });

  it("harus mengembalikan string kosong untuk null, undefined, dan NaN/Infinity", () => {
    expect(formatNumberWithSeparator(null)).toBe("");
    expect(formatNumberWithSeparator(undefined)).toBe("");
    expect(formatNumberWithSeparator(Number.NaN)).toBe("");
    expect(formatNumberWithSeparator(Number.POSITIVE_INFINITY)).toBe("");
  });

  it("harus membersihkan input dan mengembalikan nilai angka murni (number)", () => {
    const res1 = sanitizeAndFormatNumberInput("1.250.000", { thousandSeparator: "." });
    expect(res1.displayValue).toBe("1.250.000");
    expect(res1.numericValue).toBe(1250000);
    expect(typeof res1.numericValue).toBe("number");

    const res2 = sanitizeAndFormatNumberInput("Rp 25,500abc", { thousandSeparator: "," });
    expect(res2.displayValue).toBe("25,500");
    expect(res2.numericValue).toBe(25500);

    const res3 = sanitizeAndFormatNumberInput("001500", { thousandSeparator: "." });
    expect(res3.displayValue).toBe("1.500");
    expect(res3.numericValue).toBe(1500);
  });

  it("harus menolak angka negatif dan desimal ketika tidak diizinkan (kasus negatif)", () => {
    const resNeg = sanitizeAndFormatNumberInput("-15000", { allowNegative: false });
    expect(resNeg.displayValue).toBe("15.000");
    expect(resNeg.numericValue).toBe(15000);

    const resDec = sanitizeAndFormatNumberInput("12,5", {
      thousandSeparator: ".",
      allowDecimal: false
    });
    expect(resDec.displayValue).toBe("125");
    expect(resDec.numericValue).toBe(125);
  });

  it("harus menangani input kosong, teks non-numerik, dan input parsial desimal/negatif", () => {
    expect(sanitizeAndFormatNumberInput("")).toEqual({ displayValue: "", numericValue: null });
    expect(sanitizeAndFormatNumberInput("abc")).toEqual({ displayValue: "", numericValue: null });

    const partialNeg = sanitizeAndFormatNumberInput("-", { allowNegative: true });
    expect(partialNeg).toEqual({ displayValue: "-", numericValue: null });

    const partialDec = sanitizeAndFormatNumberInput("1500,", {
      thousandSeparator: ".",
      allowDecimal: true
    });
    expect(partialDec).toEqual({ displayValue: "1.500,", numericValue: 1500 });
  });

  it("parseFormattedNumber harus mengurai angka murni dengan benar", () => {
    expect(parseFormattedNumber("2.500.000", { thousandSeparator: "." })).toBe(2500000);
    expect(parseFormattedNumber("2,500,000.25", { thousandSeparator: ",", allowDecimal: true })).toBe(2500000.25);
    expect(parseFormattedNumber(12345)).toBe(12345);
    expect(parseFormattedNumber("")).toBeNull();
    expect(parseFormattedNumber(null)).toBeNull();
  });

  it("clampNumericValue harus membatasi nilai terhadap min dan max", () => {
    expect(clampNumericValue(-50, 0, 100)).toBe(0);
    expect(clampNumericValue(150, 0, 100)).toBe(100);
    expect(clampNumericValue(45, 0, 100)).toBe(45);
    expect(clampNumericValue(Number.NaN, 0)).toBe(0);
  });

  it("computeFormattedCaretPosition harus menjaga posisi kursor setelah penyisipan pemisah ribuan", () => {
    // Mengetik "0" setelah "15" pada "15.000" -> rawBeforeCaret "150", formatted "150.000"
    expect(computeFormattedCaretPosition("150", "150.000", { thousandSeparator: "." })).toBe(3);
    // Mengetik "5" di posisi ke-4 -> rawBeforeCaret "1.505", formatted "15.050"
    expect(computeFormattedCaretPosition("1.505", "15.050", { thousandSeparator: "." })).toBe(5);
    expect(computeFormattedCaretPosition("", "15.000", { thousandSeparator: "." })).toBe(0);
  });
});
