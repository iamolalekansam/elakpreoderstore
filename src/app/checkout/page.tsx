import Basket from "../basket";
import { bank } from "@/store";
import Link from "next/link";
import { currentCustomer } from "@/customer-session";
export default async function Checkout({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; group?: string }>;
}) {
  const { error, group } = await searchParams;
  const customer = await currentCustomer();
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
        <>
          {!customer && <p><Link className="text-link" href="/account/login">Sign in</Link> to track this order in your account, or continue as a guest.</p>}
          <Basket pay customerName={customer?.display_name} group={group === "regular" || group === "preorder" ? group : undefined} />
        </>
      ) : (
        <p>
          Bank transfer is temporarily unavailable. Please check back later.
        </p>
      )}
    </main>
  );
}
