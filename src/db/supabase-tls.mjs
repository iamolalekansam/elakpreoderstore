import { rootCertificates } from "node:tls";
import ca from "./supabase-ca.json" with { type: "json" };

// Public Root CA downloaded from the Supabase project Database Settings.
// SHA-256: 80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA
export function supabaseConnection(connectionString) {
  const url = new URL(connectionString);
  if (!["postgres:", "postgresql:"].includes(url.protocol)) {
    throw Error("Invalid PostgreSQL URL");
  }
  // pg's URL parser overrides programmatic TLS options if any SSL options
  // remain in the connection URL. Remove them and enforce strict TLS here.
  for (const key of ["ssl", "sslmode", "sslrootcert", "sslcert", "sslkey", "uselibpqcompat"]) {
    url.searchParams.delete(key);
  }
  return {
    connectionString: url.toString(),
    ssl: { ca: [...rootCertificates, ca.pem], rejectUnauthorized: true },
  };
}
