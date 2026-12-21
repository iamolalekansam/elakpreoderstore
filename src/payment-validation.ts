import sharp from "sharp";

export const MAX_RECEIPT_SIZE = 3 * 1024 * 1024;

export async function validateReceipt(file: File) {
  if (!(file instanceof File)) {
    throw new Error("Please select a receipt");
  }

  if (file.size < 1 || file.size > MAX_RECEIPT_SIZE) {
    throw new Error("Receipt must be between 1 byte and 3 MB");
  }

  const data = Buffer.from(await file.arrayBuffer());

  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/webp",
    "application/pdf",
  ];

  if (!allowedTypes.includes(file.type)) {
    throw new Error("Unsupported receipt format");
  }

  if (file.type === "application/pdf") {
    const header = data.subarray(0, 8).toString("ascii");
    const ending = data.subarray(-1024).toString("ascii");

    if (!/^%PDF-\d\.\d/.test(header) ||
        !/%%EOF\s*$/.test(ending)) {
      throw new Error("Invalid PDF receipt");
    }

    return {
      data,
      mimeType: "application/pdf",
      fileName: "payment-receipt.pdf",
      fileSize: data.length,
    };
  }

  const image = sharp(data, {
    limitInputPixels: 30000000,
    failOn: "warning",
  });

  const metadata = await image.metadata();

  const formats: Record<string, string> = {
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
  };

  if (
    metadata.format !== formats[file.type] ||
    (metadata.pages || 1) > 1
  ) {
    throw new Error("Invalid receipt image");
  }

  const cleaned = await image
    .rotate()
    .resize(2400, 2400, {
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: 90 })
    .toBuffer();

  if (cleaned.length > MAX_RECEIPT_SIZE) {
    throw new Error("Processed receipt is too large");
  }

  return {
    data: cleaned,
    mimeType: "image/webp",
    fileName: "payment-receipt.webp",
    fileSize: cleaned.length,
  };
}
