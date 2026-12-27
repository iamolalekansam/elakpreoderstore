"use client";

import { useFormStatus } from "react-dom";
import { money, paymentLabels, type PaymentType } from "@/store";
import { submitPaymentReceipt } from "../../actions";

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      style={{
        padding: "12px 20px",
        background: "#166534",
        color: "white",
        border: 0,
        borderRadius: 8,
        cursor: pending ? "wait" : "pointer",
        opacity: pending ? 0.6 : 1
      }}
    >
      {pending ? "Uploading receipt..." : "Submit Payment Receipt"}
    </button>
  );
}

export default function ReceiptForm({
  reference,
  paymentStatus,
  rejectionReason, paymentType="product", amount
}: {
  reference: string;
  paymentStatus: string;
  rejectionReason?: string | null;
  paymentType?: PaymentType;
  amount?: number | null;
}) {
  return (
    <section
      style={{
        marginTop: 24,
        padding: 20,
        border: "1px solid #d1d5db",
        borderRadius: 12
      }}
    >
      <h2>{paymentLabels[paymentType]}</h2>
      {amount !== undefined && <p>{amount === null ? "Fee not yet communicated" : money(amount)}</p>}

      <p>
        Payment status: <strong>{paymentStatus}</strong>
      </p>

      {paymentStatus === "Awaiting Fee" && <p>Wait for the store to communicate this fee. Do not pay yet.</p>}
      {paymentStatus === "Awaiting Approval" && (
        <p>
          Your receipt has been received.
          Please wait while our team verifies your payment.
          Do not make another payment.
        </p>
      )}

      {paymentStatus === "Approved" && (
        <p>
          Your payment has been verified successfully.
          Thank you for shopping with ELAK Store.
        </p>
      )}

      {paymentStatus === "Rejected" && (
        <div role="alert">
          <p>Your payment receipt could not be verified.</p>
          <p>
            Reason: {rejectionReason || "Please contact our support team."}
          </p>
          <p>Please upload the correct payment receipt.</p>
        </div>
      )}

      {["Unpaid", "Rejected"].includes(paymentStatus) && (
        <form action={submitPaymentReceipt}>
          <input
            type="hidden"
            name="reference"
            value={reference}
          />

          <input type="hidden" name="paymentType" value={paymentType}/>
          <p>
            After completing your bank transfer,
            upload your payment receipt below.
          </p>

          <label htmlFor={"payment-receipt-"+paymentType}>
            Select payment receipt
          </label>

          <input
            id={"payment-receipt-"+paymentType}
            name="receipt"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            required
            style={{
              display: "block",
              margin: "12px 0",
              maxWidth: "100%"
            }}
          />

          <p>
            Accepted formats: JPG, PNG and WebP.
            Maximum file size: 3 MB.
          </p>

          <SubmitButton />
        </form>
      )}
    </section>
  );
}
