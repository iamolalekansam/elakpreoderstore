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
        <header>
          <Link href="/">Elak Store</Link>
          <nav>
            <Link href="/category">Shop</Link>
            <Link href="/contact">Contact</Link>
            <Link href="/cart">
              <ShoppingBag size={17} /> Cart
            </Link>
          </nav>
        </header>
        {children}
        <footer>
          Elak Multipurpose Ventures Ltd.{" "}
          <Link href="/admin/login">Staff login</Link>
        </footer>
      </body>
    </html>
  );
}
