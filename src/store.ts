export const money = (n: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(n);
export type Item = {
  id: number;
  name: string;
  price: number;
  quantity: number;
  availability?: Availability;
  arrivalMonths?: number;
};
export function bank() {
  const {
    BANK_NAME: name,
    BANK_ACCOUNT_NAME: holder,
    BANK_ACCOUNT_NUMBER: number,
  } = process.env;
  return name?.trim() && holder?.trim() && number && /^\d{10}$/.test(number)
    ? { name, holder, number }
    : null;
}

export const shippingNotice = "Shipping fees are not included in the product price. You will be notified of your shipping fee once your goods arrive in Nigeria.";

export function nextOrderStatuses(status: string, payment: string): string[] {
  if (status === "Pending Payment") return payment === "Awaiting Approval" ? [] : ["Cancelled"];
  if (payment !== "Approved") return [];
  switch (status) {
    case "Paid": return ["Ordered from supplier", "Dispatched"];
    case "Ordered from supplier": return ["In transit"];
    case "In transit": return ["Arrived in Nigeria"];
    case "Arrived in Nigeria": return ["Dispatched"];
    case "Dispatched": return ["Delivered"];
    default: return [];
  }
}

export function canSetShippingFee(status: string, payment: string) {
  return payment === "Approved" && ["Arrived in Nigeria", "Dispatched", "Delivered"].includes(status);
}

export const availabilityOptions = ["In Stock", "Available for Pre-order", "Out of Stock"] as const;
export type Availability = typeof availabilityOptions[number];
export function effectiveAvailability(stock: number, availability: string): Availability {
  return availability === "Available for Pre-order" ? availability :
    availability === "Out of Stock" || stock <= 0 ? "Out of Stock" : "In Stock";
}
export const preorderTermsVersion = "2026-12-v2";
export const preorderTerms = (months: number) =>
  "Estimated arrival in Nigeria is approximately " + months + " months" + (months === 3 ? "" : " (adjusted from the default of three months)") +
  ". The full product price is payable now and excludes international shipping and local delivery fees. Both charges will be communicated separately. International logistics and customs may affect estimated arrival dates.";
export const paymentTypes = ["product", "international_shipping", "local_delivery"] as const;
export type PaymentType = typeof paymentTypes[number];
export const paymentLabels: Record<PaymentType, string> = {product:"Product payment",international_shipping:"International shipping",local_delivery:"Local delivery"};
export type PaymentObligation = {payment_type: PaymentType; amount: number | null; status: string; rejection_reason?: string | null};
export const milestones = ["Pre-order placed", "Product payment verified", "Goods purchased", "Preparing for international shipment", "Shipping fee communicated", "International shipping in progress", "Goods arrived in Nigeria", "Local delivery fee communicated", "Ready for dispatch", "Delivered successfully"] as const;
export function preorderNext(status: string, payments: PaymentObligation[]): string[] {
  const paid = (type: PaymentType) => payments.some(p => p.payment_type === type && p.amount !== null && p.status === "Approved");
  switch (status) {
    case milestones[0]: return payments.find(p => p.payment_type === "product")?.status !== "Awaiting Approval" && !paid("product") ? ["Cancelled"] : [];
    case milestones[1]: return paid("product") ? [milestones[2]] : [];
    case milestones[2]: return [milestones[3]];
    case milestones[4]: return paid("international_shipping") ? [milestones[5]] : [];
    case milestones[5]: return [milestones[6]];
    case milestones[7]: return paid("local_delivery") && paid("international_shipping") && paid("product") ? [milestones[8]] : [];
    case milestones[8]: return [milestones[9]];
    default: return [];
  }
}
export function outstanding(payments: PaymentObligation[]) {
  return {amount: payments.reduce((sum,p) => sum + (p.status === "Approved" ? 0 : p.amount ?? 0),0),
    unknown: payments.filter(p => p.amount === null).length};
}
