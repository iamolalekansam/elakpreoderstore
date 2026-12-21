import { database } from "@/db";
export async function GET(request: Request) {
  const v = new URL(request.url).searchParams.get("v");
  if (!v || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v))
    return new Response(null, { status: 404 });
  const [photo] = (
    await database().$client.query(
      "select data from product_photos where version=$1",
      [v],
    )
  ).rows;
  if (!photo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(photo.data), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public,max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
