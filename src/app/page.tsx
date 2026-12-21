import Image from "next/image";
import { database } from "@/db";
import { products } from "@/db/schema";
import { money } from "@/store";
import Link from "next/link";
import { Add } from "./basket";
import { PackageOpen } from "lucide-react";
export const dynamic = "force-dynamic";
export default async function Shop({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; id?: string }>;
}) {
  const { category, q, id } = await searchParams;
  const list = await Promise.resolve()
    .then(() => database().select().from(products).orderBy(products.name))
    .catch((e) => {
      console.error("Catalogue unavailable", e?.code, e?.cause?.code);
      return null;
    });
  const shown = list?.filter(
    (p) =>
      (!id || String(p.id) === id) &&
      (!category || category === p.category) &&
      (!q || p.name.toLowerCase().includes(q.toLowerCase())),
  );
  return (
    <main>
      {!id && (
        <>
          <section>
            <small>ELAK MULTIPURPOSE VENTURES LTD.</small>
            <h1>Shop the collection</h1>
            <form action="/category">
              <input
                aria-label="Search products"
                name="q"
                placeholder="Search products"
                defaultValue={q}
              />
              <button>Search</button>
            </form>
          </section>
          <nav>
            <Link href="/category">All products</Link>
            {Array.from(new Set(list?.map((p) => p.category))).map((c) => (
              <Link
                key={c}
                href={"/category?category=" + encodeURIComponent(c)}
              >
                {c}
              </Link>
            ))}
          </nav>
        </>
      )}
      {!list ? (
        <p>Our catalogue is temporarily unavailable. Please try again later.</p>
      ) : !shown?.length ? (
        <p>
          {list.length
            ? "No matching products."
            : "New products are coming soon."}
        </p>
      ) : (
        <div className={id ? "detail" : "grid"}>
          {shown.map((p) => (
            <article key={p.id}>
              <Link href={"/product?id=" + p.id}>
                <div className="photo">
                  {p.images?.[0] ? (
                    <Image
                      width={720}
                      height={576}
                      unoptimized
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      alt={p.name}
                      src={p.images[0]}
                    />
                  ) : (
                    <PackageOpen size={60} />
                  )}
                </div>
                <small>{p.category}</small>
                <h2>{p.name}</h2>
              </Link>
              {id && <p>{p.description}</p>}
              <p>
                {money(p.price)} · {p.stock} available
              </p>
              <Add
                product={{
                  id: p.id,
                  name: p.name,
                  price: p.price,
                  quantity: 1,
                }}
                stock={p.stock}
              />
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
