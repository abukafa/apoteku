import type { CustomerReturnPayload, SupplierReturnPayload } from "./returns-helpers.service.js";
import { approveCustomerReturnDoc, recordCustomerReturn } from "./customer-returns.service.js";
import { recordSupplierReturn, resolveSupplierReturnDoc } from "./supplier-returns.service.js";
import { getCustomerReturnsList, getSupplierReturnsList } from "./returns-read.service.js";

export type {
  ReplacementItem,
  CustomerReturnPayload,
  SupplierReturnPayload
} from "./returns-helpers.service.js";

class ReturnsService {
  async recordCustomerReturn(payload: CustomerReturnPayload) {
    return recordCustomerReturn(payload);
  }

  async recordSupplierReturn(payload: SupplierReturnPayload) {
    return recordSupplierReturn(payload);
  }

  async getCustomerReturns(branchId?: string, limit = 100, tenantIdCandidate?: string) {
    return getCustomerReturnsList(branchId, limit, tenantIdCandidate);
  }

  async getSupplierReturns(branchId?: string, limit = 100, tenantIdCandidate?: string) {
    return getSupplierReturnsList(branchId, limit, tenantIdCandidate);
  }

  async approveCustomerReturn(id: string, tenantIdCandidate?: string) {
    return approveCustomerReturnDoc(id, tenantIdCandidate);
  }

  async resolveSupplierReturn(
    id: string,
    settlementType?: string,
    creditNoteNo?: string,
    tenantIdCandidate?: string
  ) {
    return resolveSupplierReturnDoc(id, settlementType, creditNoteNo, tenantIdCandidate);
  }
}

export const returnsService = new ReturnsService();
