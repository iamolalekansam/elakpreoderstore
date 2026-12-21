import Image from "next/image";
import { database } from "@/db";
import { products } from "@/db/schema";
import { money } from "@/store";
import Link from "next/link";
import { Add } from "./basket";
import openingCatalogue from "../../catalogue.json";
import { ArrowLeft, ArrowRight, PackageOpen, Search, ShoppingBag, Wallet, Truck } from "lucide-react";
export const dynamic = "force-dynamic";
export default async function Shop({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string; id?: string }>;
}) {
  const { category, q, id } = await searchParams;
  const dbList = await Promise.resolve()
    .then(() => database().select().from(products).orderBy(products.name))
    .catch((e) => {
      console.error("Catalogue unavailable", e?.code, e?.cause?.code);
      return null;
    });
  // On a branch preview without inventory, display the supplied catalogue read-only.
  // Do not mask database outages in production or allow these preview IDs at checkout.
  const readOnlyPreview = process.env.VERCEL_ENV === "preview" && (!dbList || dbList.length === 0);
  const list = readOnlyPreview ? openingCatalogue.map((p, index) => ({
    id: -(index + 1), name: p.name, price: p.price, category: p.category,
    description: p.description, images: [p.image], stock: 0,
  })) : dbList;
  const shown = list?.filter(
    (p) =>
      (!id || String(p.id) === id) &&
      (!category || category === p.category) &&
      (!q || p.name.toLowerCase().includes(q.toLowerCase())),
  );
  const categories = Array.from(new Set(list?.map((p) => p.category)));
  const categoryURL = (c?: string) => {
    const params = new URLSearchParams();
    if (c) params.set("category", c);
    if (q) params.set("q", q);
    return "/category" + (params.size ? "?" + params.toString() : "");
  };
  return (
    <main className="shop-main">
      {id ? <Link className="back-link" href="/category"><ArrowLeft size={17} /> Back to catalogue</Link> : (
        <>
          <section className="shop-hero">
            <div className="hero-content">
              <p className="eyebrow">ELAK STORE</p>
              <h1>Find something<br />{" "}worth waiting for<span>.</span></h1>
              <p>Discover our collection. Delivery is included in every listed price. <Link href="/contact">Contact us to confirm delivery timeline.</Link></p>
              <form className="search-form" action="/category">
                {category && <input type="hidden" name="category" value={category} />}
                <Search size={20} aria-hidden="true" />
                <input aria-label="Search products" name="q" placeholder="Search the collection" defaultValue={q} />
                <button>Search</button>
              </form>
            </div>
            <div className="hero-guide">
              <h2>How to order</h2>
              <div><ShoppingBag size={24} /><span><strong>Choose your items</strong><small>Add available products to your cart.</small></span></div>
              <div><Wallet size={24} /><span><strong>Reserve & transfer</strong><small>Get your order reference and bank details.</small></span></div>
              <div><Truck size={24} /><span><strong>Track your order</strong><small>Staff confirm payment and update your status.</small></span></div>
            </div>
          </section>
          <div className="catalogue-heading">
            <h2>{category || "Shop the collection"}</h2>
            {list && <p>{shown?.length ?? 0} {(shown?.length ?? 0) === 1 ? "product" : "products"}</p>}
          </div>
          <nav className="category-tabs" aria-label="Product categories">
            <Link aria-current={!category ? "page" : undefined} href={categoryURL()}>All products</Link>
            {categories.map((c) => <Link key={c} aria-current={category === c ? "page" : undefined} href={categoryURL(c)}>{c}</Link>)}
            {(q || category) && <Link className="clear-filter" href="/category">Clear filters</Link>}
          </nav>
        </>
      )}
      {(readOnlyPreview || (list && list.length > 0 && list.every((p) => p.stock === 0))) && <p className="catalogue-notice" role="status">Preorders will open when quantities are confirmed.</p>}
      {!list ? (
        <div className="empty-state"><PackageOpen size={40} /><h2>Catalogue unavailable</h2><p>Please try again later.</p></div>
      ) : !shown?.length ? (
        <div className="empty-state">
          <PackageOpen size={44} />
          <h2>{list.length ? "No matching products" : "New products are coming soon"}</h2>
          <p>{list.length ? "Try a different search or explore all products." : "Check back to see our latest arrivals."}</p>
          {list.length > 0 && <Link className="button" href="/category">Browse all <ArrowRight size={16} /></Link>}
        </div>
      ) : (
        <div className={id ? "detail" : "product-grid"}>
          {shown.map((p) => (
            <article className={id ? "product-detail" : "product-card"} key={p.id}>
              <Link className="photo" href={"/product?id=" + p.id} aria-label={"View " + p.name}>
                {p.images?.[0] ? <Image width={720} height={576} unoptimized referrerPolicy="no-referrer" loading="lazy" alt={p.name} src={p.images[0]} /> : <PackageOpen size={56} aria-hidden="true" />}
              </Link>
              <div className="product-info">
                <div className="product-meta"><small>{p.category}</small><span className={"stock " + (!p.stock ? "sold" : "")}>{p.stock ? p.stock + " available" : "Preorders closed"}</span></div>
                <Link href={"/product?id=" + p.id}><h2>{p.name}</h2></Link>
                <p className="product-price">{money(p.price)}</p>
                <small className="delivery-note">Delivery included</small>
                {id && <p><Link href="/contact">Contact us to confirm delivery timeline</Link>.</p>}
                {id && p.description && <p className="description">{p.description}</p>}
                <div className="product-action"><Add product={{ id: p.id, name: p.name, price: p.price, quantity: 1 }} stock={p.stock} /></div>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
