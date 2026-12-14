import { describe, it, expect } from "bun:test";
import { getUrlTabSlug, resolveUrlTab, buildUrlWithTab, decideUrlTabTransition } from "../urlTab";

const PENGATURAN_TABS = [
  "profil",
  "apotek",
  "cabang",
  "pengguna",
  "printer",
  "layanan_kurir",
  "diagnostik"
] as const;

const PENGATURAN_SLUGS = {
  layanan_kurir: "layanan"
} as const;

const PENJUALAN_TABS = ["SEMUA", "VOID", "HOLD", "VOID_ITEMS"] as const;
const PENJUALAN_SLUGS = {
  SEMUA: "semua",
  VOID: "void",
  HOLD: "hold",
  VOID_ITEMS: "nol"
} as const;

const STOK_TABS = [
  "katalog",
  "kartu_stok",
  "riwayat_opname",
  "ed_defekta",
  "paket",
  "rekonsiliasi_minus"
] as const;
const STOK_SLUGS = {
  kartu_stok: "kartu",
  riwayat_opname: "opname",
  ed_defekta: "defekta",
  rekonsiliasi_minus: "minus"
} as const;

describe("urlTab helpers & slugs", () => {
  it("getUrlTabSlug harus menghasilkan teks query huruf kecil tanpa underscore", () => {
    expect(getUrlTabSlug("VOID", PENJUALAN_SLUGS)).toBe("void");
    expect(getUrlTabSlug("VOID_ITEMS", PENJUALAN_SLUGS)).toBe("nol");
    expect(getUrlTabSlug("SEMUA", PENJUALAN_SLUGS)).toBe("semua");
    expect(getUrlTabSlug("kartu_stok", STOK_SLUGS)).toBe("kartu");
    expect(getUrlTabSlug("riwayat_opname", STOK_SLUGS)).toBe("opname");
    expect(getUrlTabSlug("layanan_kurir", PENGATURAN_SLUGS)).toBe("layanan");
    expect(getUrlTabSlug("HOLD")).toBe("hold");
  });

  it("resolveUrlTab harus mengenali slug ringkas maupun nama tab internal (case-insensitive)", () => {
    expect(resolveUrlTab("void", PENJUALAN_TABS, "SEMUA", PENJUALAN_SLUGS)).toBe("VOID");
    expect(resolveUrlTab("nol", PENJUALAN_TABS, "SEMUA", PENJUALAN_SLUGS)).toBe("VOID_ITEMS");
    expect(resolveUrlTab("VOID_ITEMS", PENJUALAN_TABS, "SEMUA", PENJUALAN_SLUGS)).toBe("VOID_ITEMS");
    expect(resolveUrlTab("kartu", STOK_TABS, "katalog", STOK_SLUGS)).toBe("kartu_stok");
    expect(resolveUrlTab("opname", STOK_TABS, "katalog", STOK_SLUGS)).toBe("riwayat_opname");
    expect(resolveUrlTab("kartu_stok", STOK_TABS, "katalog", STOK_SLUGS)).toBe("kartu_stok");
    expect(resolveUrlTab("layanan", PENGATURAN_TABS, "profil", PENGATURAN_SLUGS)).toBe("layanan_kurir");
  });

  it("resolveUrlTab harus fallback ke defaultTab bila parameter kosong, null, atau tidak dikenal", () => {
    expect(resolveUrlTab(null, PENGATURAN_TABS, "profil", PENGATURAN_SLUGS)).toBe("profil");
    expect(resolveUrlTab(undefined, PENGATURAN_TABS, "profil", PENGATURAN_SLUGS)).toBe("profil");
    expect(resolveUrlTab("", PENGATURAN_TABS, "profil", PENGATURAN_SLUGS)).toBe("profil");
    expect(resolveUrlTab("tab_ngawur", PENGATURAN_TABS, "profil", PENGATURAN_SLUGS)).toBe("profil");
  });

  it("buildUrlWithTab harus menulis ?tab= sambil mempertahankan parameter query lain seperti branch_id", () => {
    const url = new URL("https://apoteku.local/store/pengaturan?tab=cabang&branch_id=br-123#top");
    expect(buildUrlWithTab(url, "apotek")).toBe("/store/pengaturan?tab=apotek&branch_id=br-123#top");

    const cleanUrl = new URL("https://apoteku.local/store/stok");
    expect(buildUrlWithTab(cleanUrl, "kartu")).toBe("/store/stok?tab=kartu");
  });
});

describe("decideUrlTabTransition", () => {
  it("initial mount dengan ?tab=profil saat activeTab lain harus mengaktifkan profil tanpa goto", () => {
    const res = decideUrlTabTransition({
      urlRaw: "profil",
      currentTab: "apotek",
      lastUrlRaw: undefined,
      lastAppliedTab: undefined,
      allowedTabs: PENGATURAN_TABS,
      defaultTab: "profil",
      slugs: PENGATURAN_SLUGS
    });

    expect(res.nextTab).toBe("profil");
    expect(res.shouldReplaceUrl).toBe(false);
    expect(res.nextLastUrlRaw).toBe("profil");
    expect(res.nextLastAppliedTab).toBe("profil");
  });

  it("klik link /store/pengaturan?tab=profil saat user sudah berada di /store/pengaturan?tab=cabang harus langsung memindahkan tab", () => {
    const res = decideUrlTabTransition({
      urlRaw: "profil",
      currentTab: "cabang",
      lastUrlRaw: "cabang",
      lastAppliedTab: "cabang",
      allowedTabs: PENGATURAN_TABS,
      defaultTab: "profil",
      slugs: PENGATURAN_SLUGS
    });

    expect(res.nextTab).toBe("profil");
    expect(res.shouldReplaceUrl).toBe(false);
    expect(res.nextLastUrlRaw).toBe("profil");
    expect(res.nextLastAppliedTab).toBe("profil");
  });

  it("klik link polos /store/pengaturan (urlRaw menjadi null) saat berada di tab lain harus kembali ke defaultTab", () => {
    const res = decideUrlTabTransition({
      urlRaw: null,
      currentTab: "cabang",
      lastUrlRaw: "cabang",
      lastAppliedTab: "cabang",
      allowedTabs: PENGATURAN_TABS,
      defaultTab: "profil",
      slugs: PENGATURAN_SLUGS
    });

    expect(res.nextTab).toBe("profil");
    expect(res.shouldReplaceUrl).toBe(false);
    expect(res.nextLastUrlRaw).toBeNull();
    expect(res.nextLastAppliedTab).toBe("profil");
  });

  it("klik tombol tab harus menghasilkan slug huruf kecil tanpa _ di URL dan tidak memicu loop", () => {
    const clickRes = decideUrlTabTransition({
      urlRaw: null,
      currentTab: "VOID_ITEMS",
      lastUrlRaw: null,
      lastAppliedTab: "SEMUA",
      allowedTabs: PENJUALAN_TABS,
      defaultTab: "SEMUA",
      slugs: PENJUALAN_SLUGS
    });

    expect(clickRes.nextTab).toBeNull();
    expect(clickRes.shouldReplaceUrl).toBe(true);
    expect(clickRes.nextUrlTab).toBe("nol");
    expect(clickRes.nextLastUrlRaw).toBe("nol");
    expect(clickRes.nextLastAppliedTab).toBe("VOID_ITEMS");

    const settleRes = decideUrlTabTransition({
      urlRaw: "nol",
      currentTab: "VOID_ITEMS",
      lastUrlRaw: clickRes.nextLastUrlRaw,
      lastAppliedTab: clickRes.nextLastAppliedTab,
      allowedTabs: PENJUALAN_TABS,
      defaultTab: "SEMUA",
      slugs: PENJUALAN_SLUGS
    });

    expect(settleRes.nextTab).toBeNull();
    expect(settleRes.shouldReplaceUrl).toBe(false);
  });

  it("RBAC fallback yang mengembalikan tab terlarang ke profil harus menyelaraskan URL ?tab=profil", () => {
    const res = decideUrlTabTransition({
      urlRaw: "apotek",
      currentTab: "profil",
      lastUrlRaw: "apotek",
      lastAppliedTab: "apotek",
      allowedTabs: PENGATURAN_TABS,
      defaultTab: "profil",
      slugs: PENGATURAN_SLUGS
    });

    expect(res.nextTab).toBeNull();
    expect(res.shouldReplaceUrl).toBe(true);
    expect(res.nextUrlTab).toBe("profil");
    expect(res.nextLastUrlRaw).toBe("profil");
    expect(res.nextLastAppliedTab).toBe("profil");
  });

  it("tidak boleh menulis ulang URL bila slug ?tab= sudah sesuai (contoh ?tab=void -> VOID)", () => {
    const res = decideUrlTabTransition({
      urlRaw: "void",
      currentTab: "VOID",
      lastUrlRaw: "void",
      lastAppliedTab: "VOID",
      allowedTabs: PENJUALAN_TABS,
      defaultTab: "SEMUA",
      slugs: PENJUALAN_SLUGS
    });

    expect(res.nextTab).toBeNull();
    expect(res.shouldReplaceUrl).toBe(false);
  });
});
