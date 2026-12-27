import type { Metadata } from "next";
import { database } from "@/db";
import { products } from "@/db/schema";
import { and, eq, isNull } from "drizzle-orm";
import { notFound } from "next/navigation";
import { money } from "@/store";
import Shop from "../../page";
export const dynamic = "force-dynamic";

async function findProduct(slug:string) {
  if (!/^[a-z0-9-]{1,130}$/.test(slug)) return undefined;
  const [product] = await database().select().from(products).where(and(eq(products.slug,slug),isNull(products.archivedAt))).limit(1);
  return product;
}
function siteOrigin() {
  return new URL(process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_URL ? "https://"+process.env.VERCEL_URL : "http://localhost:3000"));
}
export async function generateMetadata({params}:{params:Promise<{slug:string}>}):Promise<Metadata> {
  const p = await findProduct((await params).slug);
  if (!p) return {title:"Product not found",robots:{index:false,follow:false}};
  const title = p.name+" · ELAK Store";
  const description = money(p.price)+" · "+(p.description || p.category);
  const url = new URL("/product/"+p.slug,siteOrigin()).href;
  const images = p.images?.[0] ? [new URL(p.images[0],siteOrigin()).href] : [];
  return {title,description,alternates:{canonical:url},openGraph:{title,description,url,images,type:"website"},twitter:{card:"summary_large_image",title,description,images},other:{"product:price:amount":String(p.price),"product:price:currency":"NGN"}};
}
export default async function ProductPage({params}:{params:Promise<{slug:string}>}) {
  const p = await findProduct((await params).slug);
  if (!p) notFound();
  return <Shop searchParams={Promise.resolve({id:String(p.id)})}/>;
}
