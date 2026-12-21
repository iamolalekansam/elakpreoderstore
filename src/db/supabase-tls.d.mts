import type { ClientConfig } from "pg";
export function supabaseConnection(connectionString: string): Pick<ClientConfig, "connectionString" | "ssl">;
