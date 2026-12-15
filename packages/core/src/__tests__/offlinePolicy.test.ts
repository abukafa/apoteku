import { describe, expect, it } from "bun:test";
import {
  evaluateOfflineRouteAccess,
  getOfflineRoutePolicy,
  isOfflineTabAllowed,
  normalizeOfflinePath
} from "../offline/policy.js";

describe("offline policy & route access", () => {
  it("normalizes trailing slashes and query strings", () => {
    expect(normalizeOfflinePath("/store/pos/")).toBe("/store/pos");
    expect(normalizeOfflinePath("/store/stok?tab=kartu")).toBe("/store/stok");
    expect(normalizeOfflinePath("/store/")).toBe("/store");
  });

  it("allows /store/pos full access, and /store, /store/stok, /store/penjualan, /store/pelayanan readonly offline", () => {
    const pos = evaluateOfflineRouteAccess("/store/pos", false);
    expect(pos.allowed).toBe(true);
    expect(pos.capability).toBe("full");
    expect(pos.isReadOnly).toBe(false);

    const stok = evaluateOfflineRouteAccess("/store/stok", false);
    expect(stok.allowed).toBe(true);
    expect(stok.capability).toBe("readonly");
    expect(stok.isReadOnly).toBe(true);

    const sales = evaluateOfflineRouteAccess("/store/penjualan", false);
    expect(sales.allowed).toBe(true);
    expect(sales.capability).toBe("readonly");
    expect(sales.isReadOnly).toBe(true);

    const pelayanan = evaluateOfflineRouteAccess("/store/pelayanan", false);
    expect(pelayanan.allowed).toBe(true);
    expect(pelayanan.capability).toBe("readonly");
    expect(pelayanan.isReadOnly).toBe(true);

    const pengaturan = evaluateOfflineRouteAccess("/store/pengaturan", false);
    expect(pengaturan.allowed).toBe(true);
    expect(pengaturan.capability).toBe("readonly");
    expect(pengaturan.isReadOnly).toBe(true);

    const manual = evaluateOfflineRouteAccess("/store/manual", false);
    expect(manual.allowed).toBe(true);
    expect(manual.capability).toBe("readonly");
    expect(manual.isReadOnly).toBe(true);

    const dash = evaluateOfflineRouteAccess("/store", false);
    expect(dash.allowed).toBe(true);
    expect(dash.capability).toBe("readonly");
    expect(dash.isReadOnly).toBe(true);
  });

  it("blocks online-only ERP routes including /store/stok/opname fail-closed when offline", () => {
    const blockedPaths = [
      "/store/stok/opname",
      "/store/pembelian",
      "/store/pengiriman",
      "/store/retur",
      "/store/supplier",
      "/store/pelanggan",
      "/store/keuangan",
      "/store/laporan",
      "/store/audit",
      "/store/unknown-future-module"
    ];

    for (const p of blockedPaths) {
      const offline = evaluateOfflineRouteAccess(p, false);
      expect(offline.allowed).toBe(false);
      expect(offline.capability).toBe("online_only");

      const online = evaluateOfflineRouteAccess(p, true);
      expect(online.allowed).toBe(true);
      expect(online.isReadOnly).toBe(false);
    }
  });

  it("evaluates internal tabs on /store/stok, /store/penjualan, and /store/pelayanan accurately", () => {
    expect(isOfflineTabAllowed("/store/stok", "katalog", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/stok", "ed_defekta", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/stok", "paket", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/stok", "kartu_stok", false)).toBe(false);
    expect(isOfflineTabAllowed("/store/stok", "riwayat_opname", false)).toBe(false);
    expect(isOfflineTabAllowed("/store/stok", "rekonsiliasi_minus", false)).toBe(false);
    expect(isOfflineTabAllowed("/store/stok", "kartu_stok", true)).toBe(true);

    expect(isOfflineTabAllowed("/store/penjualan", "SEMUA", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/penjualan", "HOLD", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/penjualan", "VOID", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/penjualan", "VOID_ITEMS", false)).toBe(true);

    expect(isOfflineTabAllowed("/store/pelayanan", "resep", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/pelayanan", "etiket", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/pelayanan", "konseling", false)).toBe(true);

    expect(isOfflineTabAllowed("/store/pengaturan", "profil", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/pengaturan", "printer", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/pengaturan", "diagnostik", false)).toBe(true);
    expect(isOfflineTabAllowed("/store/pengaturan", "apotek", false)).toBe(false);
    expect(isOfflineTabAllowed("/store/pengaturan", "cabang", false)).toBe(false);
    expect(isOfflineTabAllowed("/store/pengaturan", "pengguna", false)).toBe(false);
    expect(isOfflineTabAllowed("/store/pengaturan", "layanan_kurir", false)).toBe(false);
    expect(isOfflineTabAllowed("/store/pengaturan", "apotek", true)).toBe(true);

    expect(getOfflineRoutePolicy("/store/pos").capability).toBe("full");
  });
});
