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
