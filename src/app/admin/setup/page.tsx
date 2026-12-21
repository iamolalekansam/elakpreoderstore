import { activateAdmin } from "@/actions";
import { activationAvailable } from "@/admin-setup";
import { redirect } from "next/navigation";
import Link from "next/link";
import { LockKeyhole } from "lucide-react";

export const dynamic = "force-dynamic";
export const metadata = { title: "Activate administrator | Elak Store", robots: { index: false, follow: false } };

export default async function Setup({ searchParams }: { searchParams: Promise<{error?: string}> }) {
  if (!(await activationAvailable())) redirect("/admin/login");
  const {error} = await searchParams;
  return (
    <main className="staff-auth-main">
      <section className="staff-auth-card">
        <div className="auth-icon"><LockKeyhole size={22} aria-hidden="true" /></div>
        <h1>Activate your admin account</h1>
        <p>Enter your administrator email and one-time activation code. Choose a password only you know.</p>
        <form action={activateAdmin}>
          {error && <p role="alert" className="auth-error">
            {error === "limit" ? "Too many attempts. Try again in ten minutes." : error === "password" ? "Passwords must match and contain at least 14 characters (72 bytes maximum)." : "Check your email and activation code."}
          </p>}
          <label>Email<input name="email" type="email" autoComplete="username" required maxLength={254} /></label>
          <label>One-time activation code<input name="code" type="password" autoComplete="off" required maxLength={32} /></label>
          <label>Choose password<input name="password" type="password" autoComplete="new-password" required minLength={14} maxLength={72} /></label>
          <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" required minLength={14} maxLength={72} /></label>
          <button>Activate account</button>
        </form>
        <p className="auth-footer"><Link href="/admin/login">Already activated? Sign in</Link></p>
      </section>
    </main>
  );
}
