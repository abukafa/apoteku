import { api } from "$lib/services/api";
import { alertStore } from "$lib/stores/alertStore.svelte";
import { authStore } from "$lib/stores/authStore.svelte";
import { networkStore } from "$lib/stores/networkStore.svelte";
import type {
  CounselingRecord,
  DoctorRecord,
  NewResepForm,
  PioFormState,
  PrescriptionRecord,
  QuickDoctorForm
} from "./types";

export async function createQuickDoctorAction(
  form: QuickDoctorForm
): Promise<DoctorRecord | null> {
  if (!networkStore.effectiveOnline) {
    alertStore.warning("Butuh Koneksi Online", "Menambah dokter perujuk membutuhkan koneksi ke server.");
    return null;
  }
  if (!form.name.trim()) {
    alertStore.warning("Nama Dokter Kosong", "Masukkan nama lengkap dokter perujuk.");
    return null;
  }
  try {
    const res = await api.prescription.createDoctor({
      name: form.name.trim(),
      sip: form.sip.trim(),
      specialization: form.specialization.trim(),
      hospital: form.hospital.trim()
    });
    if (!res?.success || !res.data) {
      throw new Error(res?.error || "Gagal menyimpan data dokter");
    }
    alertStore.toast(`Dokter ${res.data.name} berhasil disimpan`, "success", "Data Dokter");
    return res.data;
  } catch (err: any) {
    alertStore.danger("Gagal Menambah Dokter", err?.message || "Terjadi kesalahan saat menyimpan dokter.");
    return null;
  }
}

export async function submitNewPrescriptionAction(params: {
  form: NewResepForm;
  initialStatus: "DRAFT" | "VERIFIED";
  resolvedPatient: string;
  resolvedDoctor: string;
  selectedBranchId: string;
  branches: any[];
  canCreatePrescription: boolean;
  canVerifyPrescription: boolean;
  canCompound: boolean;
}): Promise<PrescriptionRecord | null> {
  if (!networkStore.effectiveOnline) {
    alertStore.warning("Butuh Koneksi Online", "Menyimpan resep baru membutuhkan koneksi ke server.");
    return null;
  }
  if (!params.canCreatePrescription) {
    alertStore.warning("Akses Ditolak", "Anda tidak memiliki wewenang untuk membuat resep baru.");
    return null;
  }
  if (params.form.type === "RACIKAN" && !params.canCompound) {
    alertStore.warning("Akses Ditolak", "Anda tidak memiliki izin meracik obat (prescription:compound).");
    return null;
  }

  let effectiveStatus = params.initialStatus;
  if (effectiveStatus === "VERIFIED" && !params.canVerifyPrescription) {
    alertStore.warning(
      "Akses Terbatas",
      "Anda tidak memiliki izin verifikasi skrining resep (prescription:verify). Resep akan disimpan sebagai Draft."
    );
    effectiveStatus = "DRAFT";
  }

  if (!params.resolvedPatient) {
    alertStore.warning("Pasien Belum Dipilih", "Pilih pasien dari daftar atau ketik nama pasien.");
    return null;
  }
  if (!params.resolvedDoctor) {
    alertStore.warning(
      "Dokter Belum Diisi",
      "Pilih dokter perujuk, tambahkan dokter baru, atau ketik nama dokter."
    );
    return null;
  }
  if (!params.form.signa.trim()) {
    alertStore.warning("Signa Kosong", "Aturan pakai (Signa) wajib diisi.");
    return null;
  }
  if (params.form.items.length === 0) {
    alertStore.warning("Komposisi Resep Kosong", "Tambahkan minimal 1 item obat ke daftar R/.");
    return null;
  }

  try {
    const targetBranchId =
      params.form.branchId ||
      (params.selectedBranchId !== "ALL" ? params.selectedBranchId : params.branches[0]?.id || "");

    const res = await api.prescription.create({
      branchId: targetBranchId,
      doctorName: params.resolvedDoctor,
      patientName: params.resolvedPatient,
      type: params.form.type,
      compoundForm: params.form.type === "RACIKAN" ? params.form.compoundForm : undefined,
      compoundQty: params.form.type === "RACIKAN" ? Number(params.form.compoundQty) || 10 : undefined,
      etiketType: params.form.etiketType,
      signa: params.form.signa.trim(),
      instruction: params.form.instruction.trim(),
      budDate: params.form.budDate,
      tuslah: Number(params.form.tuslah) || 0,
      embalase: Number(params.form.embalase) || 0,
      notes: params.form.notes.trim(),
      allergyHistory: params.form.allergyHistory.trim() || "Tidak ada",
      initialStatus: effectiveStatus,
      verifiedByName: effectiveStatus === "VERIFIED" ? authStore.user?.fullName || "Apoteker" : undefined,
      prescriptionImageUrl: params.form.prescriptionImageUrl || undefined,
      items: params.form.items.map((i) => ({
        productId: i.productId,
        productName: i.productName,
        qty: i.qty,
        conversionFactor: i.conversionFactor || 1,
        unit: i.unit,
        unitPrice: i.unitPrice,
        dosageNote: i.dosageNote
      }))
    });

    if (!res?.success || !res.data) {
      throw new Error(res?.error || "Gagal menyimpan resep ke database");
    }

    alertStore.toast(
      effectiveStatus === "VERIFIED"
        ? `Resep ${res.data.recipeNumber} diverifikasi & tersimpan`
        : `Draft skrining resep ${res.data.recipeNumber} tersimpan`,
      "success",
      "Resep Tersimpan"
    );
    return res.data;
  } catch (err: any) {
    alertStore.danger("Gagal Menyimpan Resep", err?.message || "Tidak dapat menyimpan resep ke server.");
    return null;
  }
}

export async function verifyPrescriptionAction(
  r: PrescriptionRecord,
  canVerifyPrescription: boolean
): Promise<PrescriptionRecord | null> {
  if (!networkStore.effectiveOnline) {
    alertStore.warning("Butuh Koneksi Online", "Verifikasi resep membutuhkan koneksi ke server.");
    return null;
  }
  if (!canVerifyPrescription) {
    alertStore.warning("Akses Ditolak", "Anda tidak memiliki wewenang verifikasi resep (prescription:verify).");
    return null;
  }

  try {
    const res = await api.prescription.verify(r.id, {
      adminComplete: true,
      doseVerified: true,
      noInteraction: true,
      allergyHistory: r.clinicalScreening.allergyHistory || "Tidak ada",
      verifiedByName: authStore.user?.fullName || "Apoteker"
    });
    if (!res?.success || !res.data) {
      throw new Error(res?.error || "Gagal memverifikasi skrining resep");
    }
    alertStore.toast(`Resep ${r.recipeNumber} lolos skrining klinis`, "success", "Terverifikasi");
    return res.data;
  } catch (err: any) {
    alertStore.danger("Verifikasi Gagal", err?.message || "Tidak dapat memverifikasi resep.");
    return null;
  }
}

export async function submitPioHandoverAction(pioForm: PioFormState): Promise<{
  prescription?: PrescriptionRecord;
  counseling?: CounselingRecord;
} | null> {
  if (!networkStore.effectiveOnline) {
    alertStore.warning("Butuh Koneksi Online", "Menyimpan penyerahan obat & PIO membutuhkan koneksi ke server.");
    return null;
  }
  if (!pioForm.pioPoints.trim() || !pioForm.pharmacistName.trim()) {
    alertStore.warning("Data PIO Belum Lengkap", "Isi materi edukasi PIO dan nama apoteker penyerah.");
    return null;
  }

  try {
    const res = await api.prescription.dispense(pioForm.recipeId, {
      allergyNote: pioForm.allergyNote,
      pioPoints: pioForm.pioPoints,
      pharmacistName: pioForm.pharmacistName,
      drugSummary: pioForm.drugSummary,
      signa: pioForm.signa
    });
    if (!res?.success || !res.data) {
      throw new Error(res?.error || "Gagal menyimpan penyerahan & PIO");
    }
    alertStore.toast(`Penyerahan obat & log PIO ${pioForm.recipeNumber} tersimpan`, "success", "Selesai (PIO)");
    return res.data;
  } catch (err: any) {
    alertStore.danger("Gagal Menyimpan PIO", err?.message || "Tidak dapat menyimpan dokumentasi PIO.");
    return null;
  }
}
