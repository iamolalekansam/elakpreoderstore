export const dynamic = "force-dynamic";
export default function Contact() {
  const email = process.env.STORE_EMAIL;
  return (
    <main>
      <h1>Contact Elak</h1>
      <p>For order enquiries, include your order reference.</p>
      {email ? (
        <a className="button" href={"mailto:" + email}>
          {email}
        </a>
      ) : (
        <p>Store contact details are coming soon.</p>
      )}
    </main>
  );
}
