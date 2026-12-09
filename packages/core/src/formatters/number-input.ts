/**
 * Custom Thousand-Separator Number Input Formatter & Parser
 * Menyimpan & mengembalikan nilai angka murni (number) sembari menampilkan
 * teks terformat dengan pemisah ribuan yang dapat dikustomisasi.
 */

export interface NumberInputFormatOptions {
  /** Karakter pemisah ribuan (default: "."). Contoh: ".", ",", " ", "" */
  thousandSeparator?: string;
  /** Karakter pemisah desimal (default: "," jika thousandSeparator === ".", selain itu ".") */
  decimalSeparator?: string;
  /** Izinkan nilai desimal (default: false) */
  allowDecimal?: boolean;
  /** Batas jumlah digit desimal maksimum saat allowDecimal = true (default: 2) */
  maxDecimals?: number;
  /** Izinkan nilai negatif (default: false) */
  allowNegative?: boolean;
}

export function resolveNumberSeparators(options?: NumberInputFormatOptions): {
  thousandSeparator: string;
  decimalSeparator: string;
} {
  const thousandSeparator = options?.thousandSeparator ?? ".";
  const defaultDecimal = thousandSeparator === "." ? "," : ".";
  const decimalSeparator =
    options?.decimalSeparator && options.decimalSeparator !== thousandSeparator
      ? options.decimalSeparator
      : defaultDecimal;

  return { thousandSeparator, decimalSeparator };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function addThousandSeparator(integerDigits: string, separator: string): string {
  if (!separator) return integerDigits;
  return integerDigits.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
}

/**
 * Memformat angka murni (`number`) menjadi string tampilan dengan pemisah ribuan custom.
 */
export function formatNumberWithSeparator(
  value: number | null | undefined,
  options?: NumberInputFormatOptions
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "";
  }

  const { thousandSeparator, decimalSeparator } = resolveNumberSeparators(options);
  const allowDecimal = options?.allowDecimal ?? false;
  const maxDecimals = Math.max(0, options?.maxDecimals ?? 2);
  const allowNegative = options?.allowNegative ?? false;

  const isNegative = allowNegative && value < 0;
  const absValue = Math.abs(value);

  const normalizedNumber = allowDecimal
    ? Number(absValue.toFixed(maxDecimals))
    : Math.trunc(absValue);

  const rawString = String(normalizedNumber);
  const [rawInt = "0", rawDec = ""] = rawString.split(".");
  const formattedInt = addThousandSeparator(rawInt, thousandSeparator);

  const sign = isNegative && normalizedNumber !== 0 ? "-" : "";
  if (allowDecimal && rawDec.length > 0) {
    return `${sign}${formattedInt}${decimalSeparator}${rawDec}`;
  }
  return `${sign}${formattedInt}`;
}

export interface SanitizedNumberInputResult {
  /** Teks terformat yang ditampilkan di elemen <input> */
  displayValue: string;
  /** Nilai angka murni untuk disimpan di state & dikirim ke backend (null bila kosong / hanya "-") */
  numericValue: number | null;
}

/**
 * Membersihkan input ketikan pengguna, mengekstrak nilai angka murni (`number | null`),
 * dan membangun ulang teks tampilan dengan pemisah ribuan custom sembari menjaga
 * input parsial (seperti "12," atau "-") tetap nyaman saat diketik.
 */
export function sanitizeAndFormatNumberInput(
  rawInput: string,
  options?: NumberInputFormatOptions
): SanitizedNumberInputResult {
  const { thousandSeparator, decimalSeparator } = resolveNumberSeparators(options);
  const allowDecimal = options?.allowDecimal ?? false;
  const maxDecimals = Math.max(0, options?.maxDecimals ?? 2);
  const allowNegative = options?.allowNegative ?? false;

  if (!rawInput) {
    return { displayValue: "", numericValue: null };
  }

  // Hapus pemisah ribuan terlebih dahulu jika berbeda dari pemisah desimal
  let working = rawInput;
  if (thousandSeparator) {
    working = working.replace(new RegExp(escapeRegExp(thousandSeparator), "g"), "");
  }

  const isNegative = allowNegative && working.trim().startsWith("-");

  // Simpan hanya digit dan (jika allowDecimal) pemisah desimal pertama
  let intPart = "";
  let decPart = "";
  let hasDecimal = false;

  for (const ch of working) {
    if (ch >= "0" && ch <= "9") {
      if (hasDecimal) {
        if (decPart.length < maxDecimals) {
          decPart += ch;
        }
      } else {
        intPart += ch;
      }
    } else if (allowDecimal && !hasDecimal && ch === decimalSeparator) {
      hasDecimal = true;
    }
  }

  // Kasus pengguna baru mengetik "-" saja
  if (!intPart && !hasDecimal) {
    return {
      displayValue: isNegative ? "-" : "",
      numericValue: null
    };
  }

  // Normalisasi leading zeros pada bagian integer (contoh: "00150" -> "150", "00" -> "0")
  if (intPart.length > 1) {
    intPart = intPart.replace(/^0+(?=\d)/, "");
  }
  if (!intPart && hasDecimal) {
    intPart = "0";
  }

  const formattedInt = addThousandSeparator(intPart, thousandSeparator);
  const sign = isNegative ? "-" : "";
  const displayValue = hasDecimal
    ? `${sign}${formattedInt}${decimalSeparator}${decPart}`
    : `${sign}${formattedInt}`;

  const canonical = hasDecimal
    ? `${sign}${intPart}.${decPart || "0"}`
    : `${sign}${intPart}`;
  const parsed = Number(canonical);
  const numericValue = Number.isFinite(parsed) ? (Object.is(parsed, -0) ? 0 : parsed) : null;

  return { displayValue, numericValue };
}

/**
 * Mengurai string terformat (atau angka) menjadi angka murni (`number | null`).
 */
export function parseFormattedNumber(
  value: string | number | null | undefined,
  options?: NumberInputFormatOptions
): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  return sanitizeAndFormatNumberInput(value, options).numericValue;
}

/**
 * Membatasi nilai angka murni terhadap batas min/max jika ditentukan.
 */
export function clampNumericValue(value: number, min?: number, max?: number): number {
  let result = Number.isFinite(value) ? value : 0;
  if (min !== undefined && Number.isFinite(min) && result < min) {
    result = min;
  }
  if (max !== undefined && Number.isFinite(max) && result > max) {
    result = max;
  }
  return result;
}

/**
 * Menghitung posisi kursor baru setelah pemisah ribuan disisipkan/dihapus,
 * agar kursor tetap bertahan pada token angka yang sama saat mengedit di tengah teks.
 */
export function computeFormattedCaretPosition(
  rawBeforeCaret: string,
  formattedValue: string,
  options?: NumberInputFormatOptions
): number {
  const { decimalSeparator } = resolveNumberSeparators(options);
  const allowDecimal = options?.allowDecimal ?? false;
  const allowNegative = options?.allowNegative ?? false;

  const isSignificantChar = (ch: string) =>
    (ch >= "0" && ch <= "9") ||
    (allowDecimal && ch === decimalSeparator) ||
    (allowNegative && ch === "-");

  let targetTokenCount = 0;
  for (const ch of rawBeforeCaret) {
    if (isSignificantChar(ch)) targetTokenCount++;
  }

  if (targetTokenCount === 0) return 0;

  let seen = 0;
  for (let i = 0; i < formattedValue.length; i++) {
    if (isSignificantChar(formattedValue[i])) {
      seen++;
      if (seen === targetTokenCount) {
        return i + 1;
      }
    }
  }

  return formattedValue.length;
}
