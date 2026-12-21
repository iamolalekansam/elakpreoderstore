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
