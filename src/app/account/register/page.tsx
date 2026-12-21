import Link from "next/link";
import { registerCustomer } from "@/customer-actions";

export default async function Register({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <main className="account-main">
    <h1>Create your account</h1>
    <p>Keep your future orders, tracking and payment updates together.</p>
    {error && <p role="alert">{error === "limit" ? "Too many attempts. Please try again in ten minutes." : error === "unavailable" ? "Choose another username." : "Check your details and passwords."}</p>}
    <form action={registerCustomer}>
      <label>Full name<input name="name" autoComplete="name" required maxLength={100} /></label>
      <label>Username<input name="username" autoComplete="username" required minLength={3} maxLength={50} /></label>
      <label>Password (at least 12 characters)<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} /></label>
      <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={72} /></label>
      <p>Keep your password in a password manager. Self-service password recovery is not yet available.</p>
      <button>Create account</button>
    </form>
    <p>Already registered? <Link className="text-link" href="/account/login">Sign in</Link>.</p>
  </main>;
}
