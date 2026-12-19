import {
  DEBT_PAYMENT_MUTATION_CATEGORY,
  deleteDebtPayment,
  getDebtPayments,
  getDebtSummary,
  recordDebtPayment,
  type RecordDebtPaymentPayload
} from "./finance-debt.service.js";
import {
  deleteCashMutation,
  getCashflow,
  recordCashMutation,
  recordQrisPayout
} from "./finance-cashflow.service.js";

export { DEBT_PAYMENT_MUTATION_CATEGORY };
export type { RecordDebtPaymentPayload };

class FinanceService {
  async recordDebtPayment(payload: RecordDebtPaymentPayload) {
    return recordDebtPayment(payload);
  }

  async getDebtPayments(
    params: { tenantId?: string; branchId?: string; invoiceId?: string; limit?: number } = {}
  ) {
    return getDebtPayments(params);
  }

  async getDebtSummary(branchId?: string, tenantIdCandidate?: string) {
    return getDebtSummary(branchId, tenantIdCandidate);
  }

  async deleteDebtPayment(paymentId: string, tenantIdCandidate?: string) {
    return deleteDebtPayment(paymentId, tenantIdCandidate);
  }

  async deleteCashMutation(mutationId: string, tenantIdCandidate?: string) {
    return deleteCashMutation(mutationId, tenantIdCandidate);
  }

  async recordCashMutation(payload: {
    tenantId?: string;
    branchId?: string;
    type: "IN" | "OUT";
    category: string;
    account?: string;
    refNumber?: string;
    amount: number;
    description?: string;
    operator?: string;
    transactionDate?: Date;
  }) {
    return recordCashMutation(payload);
  }

  async recordQrisPayout(payload: {
    tenantId?: string;
    branchId?: string;
    amount: number;
    operator?: string;
  }) {
    return recordQrisPayout(payload);
  }

  async getCashflow(branchId?: string, tenantIdCandidate?: string) {
    return getCashflow(branchId, tenantIdCandidate);
  }
}

export const financeService = new FinanceService();
