export type PairMatchClass = "IDENTIK" | "MIRIP" | "BEDA_TOTAL";

const WORD_SYNONYMS: Record<string, string> = {
  TABLET: "TAB",
  TABS: "TAB",
  TBL: "TAB",
  KAPLET: "KAPL",
  KAPL: "KAPL",
  KAPSUL: "CAP",
  KAPS: "CAP",
  KAPSL: "CAP",
  CAPS: "CAP",
  CAPSUL: "CAP",
  SIRUP: "SYR",
  SYRUP: "SYR",
  SUSPENSI: "SUSP",
  SALEP: "OINT",
  SALEPKULIT: "OINT",
  CREAM: "CR",
  KRIM: "CR",
  TETES: "TTS",
  DROPS: "DROP",
  SACHET: "SACH",
  SCH: "SACH",
  BOTOL: "BTL",
  FLS: "BTL",
  SUPP: "SUP",
  SUPPO: "SUP",
  SUPPOSITORIA: "SUP",
  SUPPOSITORY: "SUP",
  DEWASA: "DWS",
  ANAK: "ANK",
  JERUK: "ORANGE",
  STRAWBERRY: "STROBERI",
  SUNCREEN: "SUNSCREEN",
  EXTRA: "EKSTRA",
  CUTTON: "COTTON",
  CUSSONS: "CUSSON",
  ERRITA: "ERITA",
  ERRELA: "ERELA",
  NOVELL: "NOVEL",
  WARDDAH: "WARDAH",
  CONTERPAIN: "COUNTERPAIN",
  AMOXSAN: "AMOXAN",
  NATURA: "NATURE",
  OKI: "OKY",
  GILLETE: "GILETTE",
  GILLETTE: "GILETTE",
  GRAM: "GR",
  G: "GR",
  PCS: "PCS",
  BUAH: "PCS",
  STRIP: "STR",
  BOX: "BOX",
  DUS: "BOX",
  KOTAK: "BOX",
  VITAMIN: "VIT",
  INJEKSI: "INJ",
  CAIR: "LIQ",
  CAIRAN: "LIQ",
  TUBE: "TUBE",
  TB: "TUBE",
  ISI: "ISI",
  NO: "NO"
};

const MANUFACTURERS = new Set([
  "DEXA", "SANBE", "KALBE", "NOVEL", "ERITA", "ERELA", "IFI", "IFARS", "TRIFA", "TRIMAN",
  "BERNO", "SEJAHTERA", "PHAPROS", "KIMIA", "FARMA", "KF", "PRATAPA", "BETA", "PHARMA",
  "NULAB", "HEXA", "MEDIKA", "OTSUKA", "SATORIA", "INFION", "MEGA", "GUARDIAN", "INDOFARMA",
  "TEMPO", "SOHO", "INTERBAT", "FERRON", "COMBI", "COMBIPHAR", "KONIMEX", "MEPROFARM",
  "LAPI", "LANDSON", "NUFARINDO", "MERSI", "PHAROS", "DARYA", "VARIA", "YARINDO",
  "PROMED", "GRAHA", "NOVA", "MUTIARA", "ETHICA", "OTTO", "TAISHO", "BAYER", "GSK",
  "PFIZER", "NOVARTIS", "SANOFI", "ASTRAZENECA", "BOEHRINGER", "ROCHE", "ABBOTT",
  "GEA", "INFLO", "TERUMO", "ONEMED", "COSMOMED", "SENSI", "OMRON", "HJ", "FM", "SP",
  "SEINO", "RAMA", "MECOSIN", "MOLEX", "HOLI", "NICHOLAS", "IKAPHARMINDO", "IKA",
  "ACTAVIS", "CORONET", "DANKOS", "DIPA", "EMPIRE", "ZENITH", "CIUBROS", "CAPRIFARMINDO",
  "PYRIDAM", "SIMEX", "FIRST", "MEDIFARMA", "SOLAS", "TRIAS", "AFIAT", "UNIVERSAL",
  "HARSEN", "TROPICA", "MAHAKAM", "GRACIA", "IMFARMIND", "ERLIMEX", "ERLIMPEX", "MULIA", "YAR"
]);

const DOSAGE_FORMS = new Set([
  "TAB", "KAPL", "CAP", "SYR", "SUSP", "OINT", "CR", "GEL", "TTS", "DROP", "SACH",
  "SUP", "INJ", "SPRAY", "INFUS", "INFUSAN", "LOZ", "BEDAK", "TALK", "LOTION", "LOT", "FOAM",
  "SOAP", "SABUN", "LIQ", "POWDER", "SERBUK", "SOL", "OIL", "BALM", "BALSEM", "PATCH",
  "PLEISTER", "PLESTER", "ROLL", "AMP", "VIAL", "ENEMA", "OVULA", "SR", "XR", "DRY", "BTL", "TUBE"
]);

const PARENS_VARIANTS = new Set([
  "BIRU", "MERAH", "HIJAU", "KUNING", "UNGU", "PINK", "PUTIH", "HITAM", "COKLAT", "ORANGE",
  "VANILLA", "VANILA", "STROBERI", "MELON", "ANGGUR", "MINT", "MADU", "ORIGINAL", "ORI",
  "REGULAR", "DWS", "ANK", "KIDS", "BABY", "JUNIOR", "MINI", "NB", "KECIL", "BESAR", "BIG",
  "JUMBO", "XL", "XXL", "XXXL", "L", "M", "S", "XS", "FANTASIA"
]);

const VARIANTS = new Set([
  ...PARENS_VARIANTS,
  "REG", "SENSITIV", "SENSITIVE", "FRESH", "COOL", "STRONG", "EXTRA", "MILD", "SOFT", "COMPACT",
  "PE", "DPH", "FORTE", "ADVANCE", "MAX", "ULTRA", "GOLD", "SILVER", "PLATINUM",
  "TEARS", "ACNE", "WHITENING", "BRIGHT", "GLOW", "MOIST", "NIGHT", "DAY",
  "N", "H", "C", "B", "D", "F", "K", "T", "NON", "WINGS", "WING", "COMFORT", "FLU", "BATUK"
]);

const GENERIC_NON_FAMILY_WORDS = new Set([
  "BOTOL", "TAB", "KAPL", "CAP", "SYR", "SALEP", "OINT", "CR", "GEL", "OBAT", "MINYAK",
  "TISSUE", "MASKER", "KAPAS", "SARUNG", "JARUM", "SPUIT", "PAKET", "SET", "ALAT",
  "BEDAK", "SABUN", "HAND", "BODY", "FACE", "WASH", "FOAM", "LOTION", "LOT", "SKIN",
  "CARE", "BABY", "KIDS", "ANAK", "ANK", "DEWASA", "DWS", "MADU", "TEH", "SUSU", "AIR",
  "SUPER", "EXTRA", "EKSTRA", "FRESH", "COOL", "BIRU", "MERAH", "HIJAU", "KUNING",
  "PINK", "UNGU", "PUTIH", "HITAM", "ORIGINAL", "REGULAR", "FORTE", "PLUS", "MULTI",
  "BTL", "TUBE", "SACH", "BOX", "STR", "PCS", "ISI", "ALL", "VAR", "VARIAN", "SERBUK"
]);

const TRIVIAL_OMISSION_TOKENS = new Set([
  "TAB", "SYR", "CAP", "KAPL", "CR", "OINT", "BTL", "SACH", "ISI", "NO"
]);

function stripParens(raw: string): string {
  return raw.replace(/\([^)]*\)/g, " ");
}

function levenshtein(a: string, b: string, maxCap = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > maxCap) return 99;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return dp[a.length][b.length];
}

function normalizeUnitAliases(s: string): string {
  let out = s.toUpperCase().replace(/(\d+)\s*\+\s*(\d+)\s*(GR|G|ML|MG|MCG|S|PCS)?/g, (_, a, b, u = "") => {
    return `${Number(a) + Number(b)}${u}`;
  });
  out = out.replace(/(\d),(\d)/g, "$1.$2");
  out = out.replace(/\b(\d+(?:\.\d+)?)\s*(LITER|LTR|L)\b/g, (_, n) => `${Math.round(Number(n) * 1000)}ML`);
  out = out.replace(/\b(\d+(?:\.\d+)?)\s*(MG|MCG|GR|GRAM|G|ML|CC|IU|%)\b/g, (_, n, u) => {
    const unit = u === "GRAM" || u === "G" ? "GR" : u;
    return `${n}${unit}`;
  });
  out = out.replace(/\bISI\s*(\d+)\b/g, "$1ISI");
  out = out.replace(/\b(\d+)\s*S\b/g, "$1ISI");
  return out;
}

function tokenizeCanonical(raw: string): string[] {
  const pre = normalizeUnitAliases(raw);
  const parts = pre.replace(/[^A-Z0-9.%]+/g, " ").trim().split(/\s+/).filter(Boolean);
  return parts
    .map((w) => WORD_SYNONYMS[w] || w)
    .filter((w) => w !== "ALL" && w !== "VAR" && w !== "VARIAN" && w !== "%");
}

function extractNumbers(tokens: string[]): string[] {
  return tokens
    .filter((t) => /\d/.test(t))
    .map((t) => t.replace(/^0+(?=\d)/, ""))
    .sort();
}

function fuzzyMatchWord(a: string, b: string): boolean {
  if (a === b) return true;
  if (/\d/.test(a) || /\d/.test(b)) return a === b;
  if (a.length >= 5 && b.length >= 5 && levenshtein(a, b, 1) <= 1) return true;
  if (a.length >= 7 && b.length >= 7 && levenshtein(a, b, 2) <= 2) return true;
  return false;
}

function isBlacklistedBrandPair(coreA: string[], coreB: string[]): boolean {
  return coreA.some((wa) =>
    coreB.some(
      (wb) => (wa === "BODREX" && wb === "BODREXIN") || (wb === "BODREX" && wa === "BODREXIN")
    )
  );
}

/**
 * Classifies two product names sharing a PLU/SKU into:
 * - IDENTIK: same physical item, differing only in abbreviations, punctuation, spacing, or minor typo
 * - MIRIP: same brand/active substance family, but differing in manufacturer, size, dosage, form, or variant
 * - BEDA_TOTAL: unrelated items colliding on the same PLU
 */
export function classifyProductPair(
  nameA: string,
  nameB: string
): { cls: PairMatchClass; reason: string } {
  const tA = tokenizeCanonical(nameA);
  const tB = tokenizeCanonical(nameB);
  const coreA = tokenizeCanonical(stripParens(nameA));
  const coreB = tokenizeCanonical(stripParens(nameB));

  const parensSameVar = (() => {
    const varInFullA = new Set(tA.filter((w) => PARENS_VARIANTS.has(w)));
    const varInFullB = new Set(tB.filter((w) => PARENS_VARIANTS.has(w)));
    if (varInFullA.size === 0 && varInFullB.size === 0) return true;
    return varInFullA.size === varInFullB.size && [...varInFullA].every((v) => varInFullB.has(v));
  })();

  const sortedA = [...tA].sort().join(" ");
  const sortedB = [...tB].sort().join(" ");
  const sortedCoreA = [...coreA].sort().join(" ");
  const sortedCoreB = [...coreB].sort().join(" ");
  if (sortedA === sortedB || (parensSameVar && coreA.length >= 2 && sortedCoreA === sortedCoreB)) {
    return { cls: "IDENTIK", reason: "Sama persis setelah normalisasi singkatan/urutan" };
  }

  const numA = extractNumbers(coreA);
  const numB = extractNumbers(coreB);

  const mfgA = new Set(tA.filter((w) => MANUFACTURERS.has(w)));
  const mfgB = new Set(tB.filter((w) => MANUFACTURERS.has(w)));
  const diffMfgBothPresent = mfgA.size > 0 && mfgB.size > 0 && ![...mfgA].some((m) => mfgB.has(m));
  const diffMfgPresence = mfgA.size !== mfgB.size;

  const formA = new Set(coreA.filter((w) => DOSAGE_FORMS.has(w)));
  const formB = new Set(coreB.filter((w) => DOSAGE_FORMS.has(w)));
  const diffFormBothPresent = formA.size > 0 && formB.size > 0 && ![...formA].some((f) => formB.has(f));

  const varA = new Set([
    ...coreA.filter((w) => VARIANTS.has(w)),
    ...tA.filter((w) => PARENS_VARIANTS.has(w))
  ]);
  const varB = new Set([
    ...coreB.filter((w) => VARIANTS.has(w)),
    ...tB.filter((w) => PARENS_VARIANTS.has(w))
  ]);
  const diffVarPresence = varA.size !== varB.size || [...varA].some((v) => !varB.has(v));

  let matchedA = 0;
  for (const wa of coreA) if (coreB.some((wb) => fuzzyMatchWord(wa, wb))) matchedA++;
  let matchedB = 0;
  for (const wb of coreB) if (coreA.some((wa) => fuzzyMatchWord(wb, wa))) matchedB++;

  const firstMatch = coreA.length > 0 && coreB.length > 0 && fuzzyMatchWord(coreA[0], coreB[0]);
  const overlapRatio = (matchedA + matchedB) / Math.max(1, coreA.length + coreB.length);

  const sigA = coreA.filter((w) => !/\d/.test(w) && w.length >= 3 && !GENERIC_NON_FAMILY_WORDS.has(w) && !MANUFACTURERS.has(w));
  const sigB = coreB.filter((w) => !/\d/.test(w) && w.length >= 3 && !GENERIC_NON_FAMILY_WORDS.has(w) && !MANUFACTURERS.has(w));
  const sigMatches = sigA.filter((wa) => sigB.some((wb) => fuzzyMatchWord(wa, wb)));

  const numSetA = new Set(numA);
  const numSetB = new Set(numB);
  const diffNumsBothPresent =
    numA.length > 0 && numB.length > 0 && (numA.some((n) => !numSetB.has(n)) || numB.some((n) => !numSetA.has(n)));
  const diffNumPresence = numA.length !== numB.length;

  const concatAlphaA = coreA.filter((w) => !/\d/.test(w) && !DOSAGE_FORMS.has(w)).join("");
  const concatAlphaB = coreB.filter((w) => !/\d/.test(w) && !DOSAGE_FORMS.has(w)).join("");
  const concatSimilar =
    concatAlphaA.length >= 5 &&
    concatAlphaB.length >= 5 &&
    levenshtein(concatAlphaA, concatAlphaB, 2) <= 2;

  const blacklistedPair = isBlacklistedBrandPair(coreA, coreB);

  if (
    concatSimilar &&
    !blacklistedPair &&
    !diffNumsBothPresent &&
    !diffNumPresence &&
    !diffMfgBothPresent &&
    !diffMfgPresence &&
    !diffFormBothPresent &&
    !diffVarPresence
  ) {
    return { cls: "IDENTIK", reason: "Sama persis (beda spasi/ejaan ringan)" };
  }

  const allCoreFuzzyMatch =
    coreA.length === coreB.length &&
    matchedA === coreA.length &&
    matchedB === coreB.length &&
    !blacklistedPair &&
    !diffMfgBothPresent &&
    !diffMfgPresence &&
    !diffFormBothPresent &&
    !diffVarPresence &&
    !diffNumsBothPresent;
  if (allCoreFuzzyMatch) {
    return { cls: "IDENTIK", reason: "Hanya beda ejaan / typo ringan" };
  }

  if (
    !blacklistedPair &&
    !diffMfgBothPresent &&
    !diffMfgPresence &&
    !diffFormBothPresent &&
    !diffVarPresence &&
    !diffNumsBothPresent &&
    !diffNumPresence &&
    (firstMatch || sigMatches.length >= 2) &&
    overlapRatio >= 0.72 &&
    sigMatches.length >= Math.min(sigA.length, sigB.length)
  ) {
    const unmatchedA = coreA.filter((wa) => !coreB.some((wb) => fuzzyMatchWord(wa, wb)));
    const unmatchedB = coreB.filter((wb) => !coreA.some((wa) => fuzzyMatchWord(wb, wa)));
    if ([...unmatchedA, ...unmatchedB].every((w) => TRIVIAL_OMISSION_TOKENS.has(w))) {
      return { cls: "IDENTIK", reason: "Sama persis (beda singkatan/kata keterangan)" };
    }
  }

  const firstIsSpecificAndMatches = firstMatch && !GENERIC_NON_FAMILY_WORDS.has(coreA[0]);
  const sharedNumMatch = numA.some((n) => numSetB.has(n));

  if (
    concatSimilar ||
    firstIsSpecificAndMatches ||
    sigMatches.length >= 2 ||
    (sigMatches.length === 1 && (sigMatches[0].length >= 5 || sharedNumMatch) && (sigA.length <= 2 || sigB.length <= 2 || sharedNumMatch))
  ) {
    const reasons: string[] = [];
    if (diffMfgBothPresent) reasons.push(`beda pabrik (${[...mfgA].join("/")} vs ${[...mfgB].join("/")})`);
    else if (diffMfgPresence) reasons.push("salah satu menyebut pabrik spesifik");
    if (diffFormBothPresent) reasons.push(`beda sediaan (${[...formA].join("/")} vs ${[...formB].join("/")})`);
    if (diffNumsBothPresent) reasons.push(`beda dosis/ukuran (${numA.join(",")} vs ${numB.join(",")})`);
    else if (diffNumPresence) reasons.push("beda kelengkapan ukuran/isi");
    if (diffVarPresence) reasons.push("beda varian/warna/formula");
    return {
      cls: "MIRIP",
      reason: reasons.length > 0 ? reasons.join("; ") : "Produk sejenis tapi beda detail/varian"
    };
  }

  return { cls: "BEDA_TOTAL", reason: "Produk berbeda total" };
}
