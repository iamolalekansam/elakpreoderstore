import { login } from "@/actions";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main>
      <h1>Staff sign in</h1>
      <form action={login}>
        {error && (
          <p role="alert">
            {error === "limit"
              ? "Try again in ten minutes."
              : "Check your email and password."}
          </p>
        )}
        <label>
          Email
          <input type="email" name="email" required maxLength={254} />
        </label>
        <label>
          Password
          <input type="password" name="password" required />
        </label>
        <button>Sign in</button>
      </form>
    </main>
  );
}
