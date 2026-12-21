import Link from "next/link";
import { redirect } from "next/navigation";
export default async function Track({searchParams}: {searchParams: Promise<{ref?: string}>}) {
  const {ref} = await searchParams;
  if (typeof ref === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(ref.trim()))
    redirect("/order-confirmation?ref=" + ref.trim().toLowerCase());
  return <main className="account-main">
    <h1>Track your order</h1>
    <p>Enter the private reference shown when you placed your order.</p>
    {ref && <p role="alert">Enter a valid order reference.</p>}
    <form action="/track">
      <label>Order reference<input name="ref" required maxLength={36} autoComplete="off" /></label>
      <button>Track order</button>
    </form>
    <p><Link className="text-link" href="/account">Sign in to see your account orders</Link></p>
  </main>;
}
