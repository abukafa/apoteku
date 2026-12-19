import { listConsignmentReceipts, listConsignmentSettlements } from "./consignment-read.service.js";
import { createConsignmentReceipt, deleteConsignmentReceipt } from "./consignment-receipt.service.js";
import { settleConsignmentItem } from "./consignment-settlement.service.js";

export class ConsignmentService {
  async listConsignments(tenantId: string, branchId?: string) {
    return listConsignmentReceipts(tenantId, branchId);
  }

  async listSettlements(tenantId: string, branchId?: string) {
    return listConsignmentSettlements(tenantId, branchId);
  }

  async createConsignment(tenantIdParam: string, body: any) {
    return createConsignmentReceipt(tenantIdParam, body);
  }

  async settleConsignment(tenantIdParam: string, itemId: string, body: any = {}) {
    return settleConsignmentItem(tenantIdParam, itemId, body);
  }

  async deleteConsignment(tenantIdParam: string, idOrItemId: string) {
    return deleteConsignmentReceipt(tenantIdParam, idOrItemId);
  }
}

export const consignmentService = new ConsignmentService();
