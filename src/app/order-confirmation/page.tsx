import { bank, money, shippingNotice, type Item } from "@/store";
import { database } from "@/db";
import { currentCustomer } from "@/customer-session";
import Link from "next/link";
import { Clear } from "../basket";
import { notFound } from "next/navigation";
import ReceiptForm from "./receipt-form";

export const dynamic = "force-dynamic";

export default async function Confirmation({
  searchParams,
}: {
  searchParams: Promise<{
    ref?: string;
    success?: string;
    error?: string;
  }>;
}) {
  const { ref, success, error } = await searchParams;

  if (!ref || !/^[0-9a-f-]{36}$/.test(ref)) {
    notFound();
  }

  const customer = await currentCustomer();
  const [o] = (
    await database().$client.query(
      `SELECT
        o.id,
        o.customer_id,
        o.status,
        o.items,
        o.shipping_fee,
        o.shipping_fee_updated_at,
        o.total,
        o.payment_status,
        (
          SELECT rejection_reason
          FROM payment_receipts
          WHERE order_id = o.id
            AND status = 'Rejected'
          ORDER BY uploaded_at DESC
          LIMIT 1
        ) AS rejection_reason
      FROM orders o
      WHERE o.reference::text = $1 AND (o.customer_id IS NULL OR o.customer_id = $2::uuid)`,
      [ref, customer?.id ?? null],
    )
  ).rows;

  if (!o) notFound();

  const b = bank();
  const {rows: trackingEvents} = await database().$client.query<{id: string; status: string; created_at: Date}>(
    "select id,status,created_at from order_tracking_events where order_id=$1 order by created_at,id", [o.id]
  );

  const errors: Record<string, string> = {
    receipt: "Invalid receipt. Please upload a supported file below 3 MB.",
    limit: "Too many upload attempts. Please try again later.",
    status: "A receipt cannot be submitted for this order at the moment.",
  };

  return (
    <main>
      <Clear reference={ref} />

      <h1>Order received</h1>

      <article>
        <h2>{money(o.total)} · {o.status}</h2>

        <p>Reference · {ref}</p>
        <p>Order fulfilment: <strong>{o.status}</strong></p>
        {o.customer_id && <>
          <h3>Items ordered</h3>
          {(o.items as Item[]).map(i => <p key={i.id}>{i.quantity} × {i.name} · {money(i.price)}</p>)}
        </>}
        <section className="tracking-summary">
          <h3>Order tracking</h3>
          {trackingEvents.length > 0 ? <ol>{trackingEvents.map(e => <li key={e.id}><strong>{e.status}</strong> · {e.created_at.toLocaleString("en-NG", {timeZone:"Africa/Lagos"})}</li>)}</ol> : <p>Current status: {o.status}</p>}
          {o.status !== "Cancelled" && <p role="status">{o.shipping_fee === null ? shippingNotice : "Shipping fee: " + money(o.shipping_fee) + ". Contact the store to arrange shipping."}</p>}
        </section>
        {customer && <p><Link className="text-link" href="/account">Back to my orders and notifications</Link></p>}

        {success === "receipt" &&
          o.payment_status === "Awaiting Approval" && (
          <p role="status" style={{ color: "#166534" }}>
            Your payment receipt has been submitted successfully.
          </p>
        )}

        {error && Object.hasOwn(errors, error) && (
          <p role="alert" style={{ color: "#b91c1c" }}>
            {errors[error]}
          </p>
        )}

        {o.status === "Pending Payment" &&
          o.payment_status === "Unpaid" &&
          (b ? (
            <>
              <p>
                Transfer the exact amount using your reference
                as the narration.
              </p>

              <h2>{b.name} · {b.number}</h2>

              <p>{b.holder}</p>

              <p>
                If you have already transferred the money,
                do not pay again. Upload your payment receipt below.
              </p>
            </>
          ) : (
            <p>Please contact the store before paying.</p>
          ))}

        {o.status !== "Cancelled" ? (
          <ReceiptForm
            reference={ref}
            paymentStatus={o.payment_status}
            rejectionReason={o.rejection_reason}
          />
        ) : (
          <p role="alert">
            This order has been cancelled. Do not make any payment.
            Contact the store if you have already paid.
          </p>
        )}

        <p>
          Save this page privately to check your payment
          and order status.
        </p>
      </article>
    </main>
  );
}
