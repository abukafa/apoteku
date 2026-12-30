/**
 * EMVCo QRIS Static-to-Dynamic Converter (Bank Indonesia / ASPI Standard)
 */

interface TlvTag {
  tag: string;
  value: string;
}

function parseTlvTags(raw: string): TlvTag[] {
  const tags: TlvTag[] = [];
  let idx = 0;
  while (idx + 4 <= raw.length) {
    const tag = raw.slice(idx, idx + 2);
    const lenStr = raw.slice(idx + 2, idx + 4);
    const len = Number.parseInt(lenStr, 10);
    if (!Number.isFinite(len) || len < 0 || idx + 4 + len > raw.length) {
      throw new Error(`Format TLV QRIS tidak valid pada posisi ${idx} (tag ${tag})`);
    }
    const value = raw.slice(idx + 4, idx + 4 + len);
    tags.push({ tag, value });
    idx += 4 + len;
  }
  if (idx !== raw.length) {
    throw new Error("Sisa karakter QRIS tidak valid setelah parsing TLV.");
  }
  return tags;
}

function formatTlvTag(tag: string, value: string): string {
  const len = String(value.length).padStart(2, "0");
  return `${tag}${len}${value}`;
}

/**
 * Menghitung CRC-16/CCITT-FALSE (poly 0x1021, init 0xFFFF) sesuai standar EMVCo Tag 63.
 */
export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Mengonversi string QRIS Statis menjadi QRIS Dinamis dengan nominal persis (Tag 54)
 * dan Point of Initiation Method = "12" (Tag 01), serta menghitung ulang CRC-16 (Tag 63).
 */
export function generateDynamicQris(staticQris: string, amount: number): string {
  const clean = String(staticQris || "").trim();
  if (!clean.startsWith("0002")) {
    throw new Error("String QRIS statis harus diawali tag 0002 (EMVCo Payload Format).");
  }

  const intAmount = Math.round(Number(amount) || 0);
  if (intAmount <= 0) {
    throw new Error("Nominal QRIS dinamis harus lebih besar dari 0.");
  }

  const parsed = parseTlvTags(clean);
  const withoutCrc = parsed.filter((t) => t.tag !== "63");

  // Update Tag 01 -> "12" (Dynamic QR)
  const hasTag01 = withoutCrc.some((t) => t.tag === "01");
  const updated = withoutCrc.map((t) => (t.tag === "01" ? { tag: "01", value: "12" } : t));
  if (!hasTag01) {
    updated.splice(1, 0, { tag: "01", value: "12" });
  }

  // Set or replace Tag 54 (Transaction Amount)
  const amountStr = String(intAmount);
  const idx54 = updated.findIndex((t) => t.tag === "54");
  if (idx54 >= 0) {
    updated[idx54] = { tag: "54", value: amountStr };
  } else {
    // Sisipkan setelah Tag 53 (Transaction Currency) jika ada, atau sebelum Tag 58 (Country Code)
    const idx53 = updated.findIndex((t) => t.tag === "53");
    const idx58 = updated.findIndex((t) => t.tag === "58");
    const insertAt = idx53 >= 0 ? idx53 + 1 : idx58 >= 0 ? idx58 : updated.length;
    updated.splice(insertAt, 0, { tag: "54", value: amountStr });
  }

  const bodyWithoutCrc = updated.map((t) => formatTlvTag(t.tag, t.value)).join("");
  const payloadForCrc = `${bodyWithoutCrc}6304`;
  const crc = computeCrc16Ccitt(payloadForCrc);
  return `${payloadForCrc}${crc}`;
}
