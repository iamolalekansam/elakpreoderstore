import Link from "next/link";
import { redirect } from "next/navigation";
import { currentCustomer } from "@/customer-session";
import { logoutCustomer } from "@/customer-actions";
import { database } from "@/db";
import { money, shippingNotice, paymentLabels, type PaymentType } from "@/store";

export const dynamic = "force-dynamic";
export default async function Account({searchParams}: {searchParams: Promise<{page?: string}>}) {
  const customer = await currentCustomer();
  if (!customer) redirect("/account/login");
  const {page} = await searchParams;
  const n = Math.max(1, Math.min(100000, parseInt(page || "1", 10) || 1));
  const pool = database().$client;
  const [orders, notifications] = await Promise.all([
    pool.query<{reference: string; total: number; status: string; payment_status: string; shipping_fee: number | null; order_type:string; created_at: Date}>(
      "select reference,total,status,payment_status,shipping_fee,order_type,created_at from orders where customer_id=$1 order by id desc limit 20 offset $2", [customer.id,(n-1)*20]
    ),
    pool.query<{id: string; reference: string; new_status: string; payment_type:PaymentType; reason: string | null; created_at: Date}>(
      "select a.id,o.reference,a.new_status,a.payment_type,a.reason,a.created_at from payment_audit a join orders o on o.id=a.order_id where o.customer_id=$1 and a.action in ('Receipt Approved','Receipt Rejected') order by a.created_at desc, a.id desc limit 20", [customer.id]
    )
  ]);
  return <main className="account-main">
    <div className="admin-heading"><div><h1>Hello, {customer.display_name}</h1><p>@{customer.username}</p></div><form action={logoutCustomer}><button>Sign out</button></form></div>
    <section>
      <h2>Payment notifications</h2>
      {notifications.rows.length === 0 && <p>No receipt decisions yet.</p>}
      {notifications.rows.map(a => <article className="customer-notice" key={a.id}>
        <strong>Receipt {a.new_status.toLowerCase()}</strong> <small>{paymentLabels[a.payment_type]}</small>
        <p>{a.created_at.toLocaleString("en-NG", {timeZone:"Africa/Lagos"})}</p>
        {a.reason && <p>Reason: {a.reason}</p>}
        <Link className="text-link" href={"/order-confirmation?ref="+a.reference}>View order</Link>
      </article>)}
    </section>
    <section>
      <h2>My orders</h2>
      {orders.rows.length === 0 && <p>You have no account orders yet. <Link className="text-link" href="/category">Shop products</Link>.</p>}
      {orders.rows.map(o => <article key={o.reference}>
        <h3>{money(o.total)} · {o.created_at.toLocaleDateString("en-NG", {timeZone:"Africa/Lagos"})}</h3>
        {o.order_type === "preorder" && <p>Pre-order · Separate product, shipping and delivery payments</p>}
        <p>{o.order_type === "preorder" ? "Product payment" : "Payment"}: <strong>{o.payment_status}</strong></p>
        <p>Order: <strong>{o.status}</strong></p>
        <p>{o.order_type === "preorder" ? "View order for all payment obligations and tracking." : o.shipping_fee === null ? shippingNotice : "Shipping fee: " + money(o.shipping_fee)}</p>
        <Link className="button" href={"/order-confirmation?ref="+o.reference}>Track order / payment</Link>
      </article>)}
      <nav>{n > 1 && <Link href={"?page="+(n-1)}>Newer orders</Link>}{orders.rows.length===20 && <Link href={"?page="+(n+1)}>Older orders</Link>}</nav>
      <p>Orders placed as a guest stay accessible through their private reference. <Link className="text-link" href="/track">Track a guest order</Link>.</p>
    </section>
  </main>;
}
