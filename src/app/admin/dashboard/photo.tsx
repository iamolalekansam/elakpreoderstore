"use client";
import { useState } from "react";
export default function Photo({ current }: { current?: string }) {
  const [error, setError] = useState("");
  const stored = current?.startsWith("/api/photo?") || current?.startsWith("/products/");
  return (
    <>
      <label>
        Upload product photo
        <input
          type="file"
          name="photo"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const el = e.currentTarget;
            const msg =
              (el.files?.[0]?.size || 0) > 3145728
                ? "Choose a photo up to 3 MB."
                : "";
            if (msg) el.value = "";
            setError(msg);
          }}
        />
      </label>
      <small>
        JPG, PNG or WebP up to 3 MB. A new photo replaces the current image.
      </small>
      {error && <p role="alert">{error}</p>}
      {stored && (
        <>
          <a href={current} target="_blank" rel="noreferrer">
            View current photo
          </a>
          <label>
            <input
              style={{ width: "auto", display: "inline" }}
              type="checkbox"
              name="remove"
            />{" "}
            Remove current photo
          </label>
        </>
      )}
      <label>
        Or use an image link
        <input
          type="url"
          name="image"
          pattern="https://.+"
          defaultValue={stored ? "" : current}
        />
      </label>
    </>
  );
}
