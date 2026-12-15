import { api } from "$lib/services/api";
import type { BranchShiftItem } from "./components/BranchShiftsSection.svelte";
import type { EditableBranchLocation } from "./pengaturanTypes";

export async function validateAndUploadImage(
  file: File,
  folder: "branding" | "signatures",
  messages: { invalidType: string; tooLarge: string; uploadFailed: string }
): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  if (!file.type.startsWith("image/")) {
    return { ok: false, error: messages.invalidType };
  }
  if (file.size > 5 * 1024 * 1024) {
    return { ok: false, error: messages.tooLarge };
  }
  try {
    const res = await api.media.uploadFile(file, folder);
    if (res?.success && res.url) {
      return { ok: true, url: res.url };
    }
    return { ok: false, error: res?.error || messages.uploadFailed };
  } catch (err: any) {
    return { ok: false, error: err?.message || messages.uploadFailed };
  }
}

export function normalizeAndValidateBranchLocations(
  rawLocations: EditableBranchLocation[]
): { ok: true; locations: EditableBranchLocation[] } | { ok: false; error: string } {
  const normalizedLocations: EditableBranchLocation[] = [];
  const seenLocCodes = new Set<string>();

  for (let i = 0; i < rawLocations.length; i++) {
    const raw = rawLocations[i];
    const code = (raw.code || "").trim().toUpperCase();
    const name = (raw.name || "").trim();

    if (!raw.id && !code && !name) continue;
    if (!code || !name) {
      return {
        ok: false,
        error: `Kode lokasi dan nama lokasi wajib diisi pada baris Lokasi Penyimpanan #${i + 1}.`
      };
    }
    if (seenLocCodes.has(code)) {
      return {
        ok: false,
        error: `Kode lokasi "${code}" duplikat. Gunakan kode lokasi yang berbeda dalam satu cabang.`
      };
    }
    seenLocCodes.add(code);
    normalizedLocations.push({
      ...raw,
      code,
      name,
      isDefault: Boolean(raw.isDefault),
      isActive: raw.isDefault ? true : Boolean(raw.isActive)
    });
  }

  if (normalizedLocations.length > 0 && !normalizedLocations.some((l) => l.isDefault)) {
    const firstActive = normalizedLocations.find((l) => l.isActive) || normalizedLocations[0];
    firstActive.isDefault = true;
    firstActive.isActive = true;
  }

  return { ok: true, locations: normalizedLocations };
}

export async function syncBranchLocationsToApi(
  branchId: string,
  normalizedLocations: EditableBranchLocation[]
): Promise<string | null> {
  const ordered = [
    ...normalizedLocations.filter((l) => !l.isDefault),
    ...normalizedLocations.filter((l) => l.isDefault)
  ];

  for (const loc of ordered) {
    if (loc.id) {
      const isChanged =
        loc.code !== loc._origCode ||
        loc.name !== loc._origName ||
        loc.isDefault !== loc._origIsDefault ||
        loc.isActive !== loc._origIsActive;
      if (!isChanged) continue;

      const locRes = await api.locations.update(loc.id, {
        branchId,
        code: loc.code,
        name: loc.name,
        isDefault: loc.isDefault,
        isActive: loc.isActive
      });
      if (!locRes?.success) {
        return locRes?.error || `Gagal memperbarui lokasi "${loc.name}".`;
      }
    } else {
      const locRes = await api.locations.create({
        branchId,
        code: loc.code,
        name: loc.name,
        isDefault: loc.isDefault,
        isActive: loc.isActive
      });
      if (!locRes?.success) {
        return locRes?.error || `Gagal menambahkan lokasi "${loc.name}".`;
      }
    }
  }
  return null;
}

export async function saveDraftBranchShifts(
  branchId: string,
  draftShifts: BranchShiftItem[]
): Promise<string | null> {
  for (const sh of draftShifts) {
    const shRes = await api.branchShifts.create({
      branchId,
      name: sh.name,
      startTime: sh.startTime,
      endTime: sh.endTime,
      sortOrder: sh.sortOrder,
      isActive: sh.isActive
    });
    if (!shRes?.success) {
      return shRes?.error || `Gagal menyimpan shift "${sh.name}".`;
    }
  }
  return null;
}

export function mapBranchToEditForm(b: any) {
  const names = Array.isArray(b.pharmacistName)
    ? b.pharmacistName.map((v: any) => String(v ?? "").trim()).filter(Boolean)
    : b.pharmacistName
      ? [String(b.pharmacistName).trim()]
      : [];
  const sipas = Array.isArray(b.sipaNumber)
    ? b.sipaNumber.map((v: any) => String(v ?? "").trim()).filter(Boolean)
    : b.sipa
      ? [String(b.sipa).trim()]
      : [];
  const rowCount = Math.max(names.length, sipas.length, 1);
  const pharmacists = Array.from({ length: rowCount }, (_, i) => ({
    name: names[i] || "",
    sipa: sipas[i] || ""
  }));

  const locations: EditableBranchLocation[] = Array.isArray(b.locations)
    ? b.locations.map((loc: any) => {
        const code = String(loc.code || "").trim().toUpperCase();
        const name = String(loc.name || "").trim();
        const isDefault = Boolean(loc.isDefault);
        const isActive = loc.isActive !== false;
        return {
          id: loc.id,
          code,
          name,
          isDefault,
          isActive,
          _origCode: code,
          _origName: name,
          _origIsDefault: isDefault,
          _origIsActive: isActive
        };
      })
    : [];

  return {
    code: b.code || "",
    name: b.name || "",
    phone: b.phone || "",
    address: b.address || "",
    pharmacists,
    sipaExpiry: b.sipaExpiry || "",
    siaNumber: b.siaNumber || b.sia || "",
    nib: b.nib || "",
    npwp: b.npwp || "",
    signatureUrl: b.signatureUrl || "",
    stampUrl: b.stampUrl || "",
    createDefaultLocation: false,
    defaultLocationCode: "",
    defaultLocationName: "",
    locations
  };
}
