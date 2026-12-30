import type {
  CreateTransferPayload,
  ReceiveTransferPayload
} from "./transfer-helpers.service.js";
import { getBranchTransferProducts, getTransfersList } from "./transfer-read.service.js";
import { createStockTransfer, dispatchStockTransfer } from "./transfer-dispatch.service.js";
import { receiveStockTransfer } from "./transfer-receive.service.js";

export type {
  CreateTransferItemPayload,
  CreateTransferPayload,
  ReceiveTransferItemPayload,
  ReceiveTransferPayload
} from "./transfer-helpers.service.js";

class TransferService {
  async getBranchProducts(branchKey: string, tenantCandidate?: string) {
    return getBranchTransferProducts(branchKey, tenantCandidate);
  }

  async getTransfers(branchId?: string, limit = 50, tenantCandidate?: string) {
    return getTransfersList(branchId, limit, tenantCandidate);
  }

  async createTransfer(payload: CreateTransferPayload) {
    return createStockTransfer(payload);
  }

  async receiveTransfer(payload: ReceiveTransferPayload) {
    return receiveStockTransfer(payload);
  }

  async dispatchTransfer(
    transferId: string,
    courierName?: string,
    userId?: string,
    operatorName?: string,
    tenantId?: string
  ) {
    return dispatchStockTransfer(transferId, courierName, userId, operatorName, tenantId);
  }
}

export const transferService = new TransferService();
