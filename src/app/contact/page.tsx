import { MapPin, Phone } from "lucide-react";
export const dynamic = "force-dynamic";
export default function Contact() {
  // Public business contact details supplied for the store; can be overridden in Vercel.
  const phone = process.env.STORE_PHONE || "08109848986";
  const address = process.env.STORE_ADDRESS || "Ajibade area, along Iseyin, Moniya, Ibadan";
  const email = process.env.STORE_EMAIL;
  return (
    <main>
      <p className="eyebrow">ELAK MULTIPURPOSE VENTURES LTD</p>
      <h1>Contact Elak</h1>
      <p>Contact us to confirm delivery timeline. For order enquiries, include your order reference.</p>
      <div className="contact-grid">
        <article className="contact-card">
          <Phone size={27} aria-hidden="true" /><h2>Call the store</h2>
          <p>{phone}</p><a className="button" href={"tel:" + phone}>Call Elak</a>
        </article>
        <article className="contact-card">
          <MapPin size={27} aria-hidden="true" /><h2>Business address</h2>
          <p>{address}</p>
        </article>
        {email && <article className="contact-card"><h2>Email us</h2><a href={"mailto:" + email}>{email}</a></article>}
      </div>
    </main>
  );
}
