import { login } from "@/actions";
import { LockKeyhole } from "lucide-react";
export const metadata = { title: "Staff sign in | Elak Store", robots: { index: false, follow: false } };
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="staff-auth-main">
      <section className="staff-auth-card">
        <div className="auth-icon"><LockKeyhole size={22} aria-hidden="true" /></div>
        <h1>Staff sign in</h1>
        <p>Manage store inventory, bank transfer payments and orders.</p>
        <form action={login}>
          {error && (
            <p role="alert" className="auth-error">
              {error === "limit"
                ? "Try again in ten minutes."
                : "Check your email and password."}
            </p>
          )}
          <label>Email<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
          <label>Password<input type="password" name="password" autoComplete="current-password" required /></label>
          <button>Sign in</button>
        </form>
      </section>
    </main>
  );
}
