import Link from "next/link";
import { loginCustomer } from "@/customer-actions";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <main className="account-main">
    <h1>Customer sign in</h1>
    {error && <p role="alert">{error === "limit" ? "Too many attempts. Please try again in ten minutes." : "Incorrect username or password."}</p>}
    <form action={loginCustomer}>
      <label>Username<input name="username" autoComplete="username" required maxLength={50} /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={72} /></label>
      <button>Sign in</button>
    </form>
    <p>New to Elak? <Link className="text-link" href="/account/register">Create an account</Link>.</p>
    <p><Link className="text-link" href="/track">Track a guest order</Link></p>
  </main>;
}
