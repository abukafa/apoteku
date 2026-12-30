export type PelayananTab = "resep" | "etiket" | "konseling";

export type ResepStatusFilter = "ALL" | "DRAFT" | "VERIFIED" | "DISPENSED";

export interface DoctorRecord {
  id: string;
  name: string;
  sip: string;
  specialization: string;
  hospital: string;
  phone?: string;
}

export interface PrescriptionItem {
  productId: string;
  productName: string;
  qty: number;
  conversionFactor?: number;
  unit: string;
  unitPrice: number;
  dosageNote: string;
}

export interface PrescriptionRecord {
  id: string;
  recipeNumber: string;
  branchId: string;
  branchName: string;
  branchAddress?: string;
  branchPhone?: string;
  doctorName: string;
  patientName: string;
  date: string;
  type: "RACIKAN" | "NON_RACIKAN";
  compoundForm?: string;
  compoundQty?: number;
  etiketType: "PUTIH" | "BIRU";
  signa: string;
  instruction: string;
  budDate: string;
  rCount: number;
  tuslah: number;
  embalase: number;
  drugSubtotal: number;
  totalPrice: number;
  status: "DRAFT" | "VERIFIED" | "DISPENSED";
  dispensedAt?: string | null;
  prescriptionImageUrl?: string | null;
  notes: string;
  verifiedByName?: string | null;
  clinicalScreening: {
    adminComplete: boolean;
    doseVerified: boolean;
    noInteraction: boolean;
    allergyHistory: string;
  };
  items: PrescriptionItem[];
}

export interface CounselingRecord {
  id: string;
  recipeNumber: string;
  branchId: string;
  date: string;
  patientName: string;
  doctorName: string;
  drugSummary: string;
  signa: string;
  allergyNote: string;
  pioPoints: string;
  pharmacistName: string;
}

export interface EtiketFormState {
  recipeNumber: string;
  branchName: string;
  branchAddress: string;
  branchPhone: string;
  pharmacistName: string;
  patientName: string;
  drugName: string;
  signa: string;
  instruction: string;
  date: string;
  budDate: string;
  type: "PUTIH" | "BIRU";
}

export interface EtiketLabelItem extends EtiketFormState {
  id: string;
  labelTag: string;
  enabled: boolean;
}

export interface QuickDoctorForm {
  name: string;
  sip: string;
  specialization: string;
  hospital: string;
}

export interface NewResepForm {
  branchId: string;
  type: "RACIKAN" | "NON_RACIKAN";
  compoundForm: string;
  compoundQty: number;
  etiketType: "PUTIH" | "BIRU";
  signa: string;
  instruction: string;
  budDate: string;
  tuslah: number;
  embalase: number;
  notes: string;
  allergyHistory: string;
  prescriptionImageUrl: string;
  items: PrescriptionItem[];
}

export interface PioFormState {
  recipeId: string;
  recipeNumber: string;
  patientName: string;
  doctorName: string;
  drugSummary: string;
  signa: string;
  allergyNote: string;
  pioPoints: string;
  pharmacistName: string;
}
