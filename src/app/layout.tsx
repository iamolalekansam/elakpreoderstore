import Link from "next/link";
import { ShoppingBag } from "lucide-react";
import "./globals.css";
export const metadata = {
  title: "Elak Store",
  description: "Shop Elak Multipurpose Ventures Ltd.",
  referrer: "no-referrer" as const,
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="site-header">
          <div className="header-inner">
            <Link className="brand" href="/">
              <span className="brand-mark" aria-hidden="true">E</span>
              <span>Elak<span className="brand-accent">.</span><small>PREORDER STORE</small></span>
            </Link>
            <nav aria-label="Main navigation">
              <Link href="/category">Shop</Link>
              <Link href="/contact">Contact</Link>
              <Link href="/track">Track order</Link>
              <Link href="/account">My account</Link>
              <Link className="cart-link" href="/cart"><ShoppingBag size={19} /> Cart</Link>
            </nav>
          </div>
        </header>
        {children}
        <footer className="site-footer">
          <div><strong>Elak Store</strong><p>Elak Multipurpose Ventures Ltd.</p></div>
          <nav aria-label="Footer navigation">
            <Link href="/contact">Help with an order</Link>
            <Link href="/admin/login">Staff login</Link>
          </nav>
        </footer>
      </body>
    </html>
  );
}
