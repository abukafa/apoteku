import { compareTableValues, type SortDirection } from "$lib/components/ui/DataTable.types";
import type { CustomerRecord, DebtCustomerRecord } from "./types";

export function sortCustomers(
  items: CustomerRecord[],
  sortKey: string,
  sortDirection: SortDirection
): CustomerRecord[] {
  if (!sortKey || !sortDirection) return items;
  const copy = [...items];
  return copy.sort((a, b) => {
    let valA: any;
    let valB: any;
    let type: "string" | "number" = "string";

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
      case "customerType":
        valA = a.customerType || a.priceTier;
        valB = b.customerType || b.priceTier;
        break;
      case "pointBalance":
        valA = Number(a.pointBalance || 0);
        valB = Number(b.pointBalance || 0);
        type = "number";
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}

export function sortDebtCustomers(
  items: DebtCustomerRecord[],
  sortKey: string,
  sortDirection: SortDirection
): DebtCustomerRecord[] {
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
      case "customerName":
        valA = a.customerName;
        valB = b.customerName;
        break;
      case "phone":
        valA = a.phone;
        valB = b.phone;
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
        valA = a.status;
        valB = b.status;
        break;
      default:
        valA = (a as Record<string, any>)[sortKey];
        valB = (b as Record<string, any>)[sortKey];
    }
    return compareTableValues(valA, valB, sortDirection, type);
  });
}
