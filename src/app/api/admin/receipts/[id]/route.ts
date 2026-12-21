import { database } from "@/db";
import { requireAdmin } from "@/actions";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  await requireAdmin();

  const { id } = await params;

  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
  ) {
    return new Response("Invalid receipt", {
      status: 400
    });
  }

  const [receipt] = (
    await database().$client.query(
      `SELECT file_data, mime_type
       FROM payment_receipts
       WHERE id = $1`,
      [id]
    )
  ).rows;

  if (!receipt) {
    return new Response("Receipt not found", {
      status: 404
    });
  }

  const extensions: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "application/pdf": "pdf"
  };

  const extension = extensions[receipt.mime_type];

  if (!extension) {
    return new Response("Unsupported receipt", {
      status: 415
    });
  }

  return new Response(
    new Uint8Array(receipt.file_data),
    {
      headers: {
        "Content-Type": receipt.mime_type,
        "Content-Disposition":
          `attachment; filename="payment-receipt.${extension}"`,
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Referrer-Policy": "no-referrer"
      }
    }
  );
}
