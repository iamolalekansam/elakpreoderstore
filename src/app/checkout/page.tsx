import Basket from "../basket";
import { bank } from "@/store";
import Link from "next/link";
export default async function Checkout({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main>
      <h1>Checkout</h1>
      {error && (
        <p role="alert">
          {error === "limit"
            ? "Please wait ten minutes."
            : "We couldn’t place this order. Check your details and refresh changed prices or quantities by removing and re-adding products."}{" "}
          <Link href="/cart">Review cart</Link>
        </p>
      )}
      {bank() ? (
        <Basket pay />
      ) : (
        <p>
          Bank transfer is temporarily unavailable. Please check back later.
        </p>
      )}
    </main>
  );
}
