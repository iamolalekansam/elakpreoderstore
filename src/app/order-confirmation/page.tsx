import { bank, money } from "@/store";
import { database } from "@/db";
import { Clear } from "../basket";
import { notFound } from "next/navigation";
export default async function Confirmation({
  searchParams,
}: {
  searchParams: Promise<{ ref?: string }>;
}) {
  const { ref } = await searchParams;
  if (!ref || !/^[0-9a-f-]{36}$/.test(ref)) notFound();
  const [o] = (
    await database().$client.query(
      "select status,total from orders where reference::text=$1",
      [ref],
    )
  ).rows;
  if (!o) notFound();
  const b = bank();
  return (
    <main>
      <Clear reference={ref} />
      <h1>Order received</h1>
      <article>
        <h2>
          {money(o.total)} · {o.status}
        </h2>
        <p>Reference · {ref}</p>
        {o.status === "Pending Payment" &&
          (b ? (
            <>
              <p>
                Transfer the exact amount using your reference as the narration.
              </p>
              <h2>
                {b.name} · {b.number}
              </h2>
              <p>{b.holder}</p>
              <p>
                Save this page to check your status. If you have already
                transferred, wait for staff verification before taking any
                further action.
              </p>
            </>
          ) : (
            <p>Please contact the store before paying.</p>
          ))}
      </article>
    </main>
  );
}
