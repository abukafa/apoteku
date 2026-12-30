import { compareTableValues, type SortDirection } from "$lib/components/ui/DataTable.types";
import type { SupplierRecord, PbfDebtRecord, DebtPaymentRecord } from "./types";

export function sortSuppliers(
  items: SupplierRecord[],
  sortKey: string,
  sortDirection: SortDirection
): SupplierRecord[] {
  if (!sortKey || !sortDirection) return items;
  const copy = [...items];
  return copy.sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" | "boolean" = "string";

    switch (sortKey) {
      case "code":
        valA = a.code;
        valB = b.code;
        break;
      case "name":
        valA = a.name;
        valB = b.name;
        break;
      case "phone":
        valA = a.phone;
        valB = b.phone;
        break;
      case "address":
        valA = a.address;
        valB = b.address;
        break;
      case "isActive":
        valA = a.isActive !== false;
        valB = b.isActive !== false;
        type = "boolean";
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}

export function sortPbfDebts(
  items: PbfDebtRecord[],
  sortKey: string,
  sortDirection: SortDirection
): PbfDebtRecord[] {
  if (!sortKey || !sortDirection) return items;
  const copy = [...items];
  return copy.sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" | "date" = "string";

    switch (sortKey) {
      case "invoiceRef":
        valA = a.invoiceRef;
        valB = b.invoiceRef;
        break;
      case "supplierName":
        valA = a.supplierName;
        valB = b.supplierName;
        break;
      case "dueDate":
        valA = a.dueDate;
        valB = b.dueDate;
        type = "date";
        break;
      case "totalDebt":
        valA = Number(a.totalDebt || 0);
        valB = Number(b.totalDebt || 0);
        type = "number";
        break;
      case "status":
        valA = a.daysLeft;
        valB = b.daysLeft;
        type = "number";
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}

export function sortDebtPayments(
  items: DebtPaymentRecord[],
  sortKey: string,
  sortDirection: SortDirection
): DebtPaymentRecord[] {
  if (!sortKey || !sortDirection) return items;
  const copy = [...items];
  return copy.sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" | "date" = "string";

    switch (sortKey) {
      case "paymentNumber":
        valA = a.paymentNumber;
        valB = b.paymentNumber;
        break;
      case "paymentDate":
        valA = a.paymentDate;
        valB = b.paymentDate;
        type = "date";
        break;
      case "supplierName":
        valA = a.supplierName;
        valB = b.supplierName;
        break;
      case "invoiceNumber":
        valA = a.invoiceNumber;
        valB = b.invoiceNumber;
        break;
      case "paymentMethod":
        valA = a.paymentMethod;
        valB = b.paymentMethod;
        break;
      case "amountPaid":
        valA = Number(a.amountPaid || 0);
        valB = Number(b.amountPaid || 0);
        type = "number";
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}
