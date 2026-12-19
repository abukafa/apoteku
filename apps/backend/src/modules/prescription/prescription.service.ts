import type {
  CreateDoctorPayload,
  CreatePrescriptionPayload,
  DispensePrescriptionPayload,
  VerifyPrescriptionPayload
} from "./prescription-helpers.service.js";
import {
  createDoctor,
  getCounselings,
  getDoctors,
  getPrescriptionById,
  getPrescriptions
} from "./prescription-read.service.js";
import {
  createPrescription,
  dispensePrescription,
  verifyPrescription
} from "./prescription-write.service.js";

export type {
  CreatePrescriptionItem,
  CreatePrescriptionPayload,
  VerifyPrescriptionPayload,
  DispensePrescriptionPayload,
  CreateDoctorPayload
} from "./prescription-helpers.service.js";

class PrescriptionService {
  async getPrescriptionById(id: string, tenantIdCandidate?: string) {
    return getPrescriptionById(id, tenantIdCandidate);
  }

  async getPrescriptions(tenantId?: string, branchId?: string, limit = 100) {
    return getPrescriptions(tenantId, branchId, limit);
  }

  async createPrescription(payload: CreatePrescriptionPayload) {
    return createPrescription(payload);
  }

  async verifyPrescription(id: string, payload: VerifyPrescriptionPayload) {
    return verifyPrescription(id, payload);
  }

  async dispensePrescription(id: string, payload: DispensePrescriptionPayload) {
    return dispensePrescription(id, payload);
  }

  async getCounselings(tenantId?: string, branchId?: string, limit = 100) {
    return getCounselings(tenantId, branchId, limit);
  }

  async getDoctors(tenantId?: string) {
    return getDoctors(tenantId);
  }

  async createDoctor(payload: CreateDoctorPayload) {
    return createDoctor(payload);
  }
}

export const prescriptionService = new PrescriptionService();
