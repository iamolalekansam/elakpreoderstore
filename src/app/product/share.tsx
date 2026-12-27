"use client";
import { useState } from "react";
export default function ShareProduct({path,name,compact=false}:{path:string;name:string;compact?:boolean}) {
  const [copied,setCopied] = useState(false);
  const absolute = () => new URL(path,window.location.origin).href;
  async function copy() {
    try { await navigator.clipboard.writeText(absolute()); setCopied(true); }
    catch { window.prompt("Copy this product link",absolute()); }
  }
  function share(platform:string) {
    const url = encodeURIComponent(absolute());
    const caption = encodeURIComponent(name);
    const targets: Record<string,string> = {
      WhatsApp:"https://wa.me/?text="+caption+"%20"+url,
      Facebook:"https://www.facebook.com/sharer/sharer.php?u="+url,
      X:"https://twitter.com/intent/tweet?text="+caption+"&url="+url,
      Telegram:"https://t.me/share/url?url="+url+"&text="+caption,
    };
    window.open(targets[platform],"_blank","noopener,noreferrer");
  }
  return <div className="product-share">
    <button type="button" onClick={copy}>{copied ? "Link copied" : "Copy product link"}</button>
    {!compact && <div className="share-buttons" aria-label="Share product">{["WhatsApp","Facebook","X","Telegram"].map(p=><button type="button" key={p} onClick={()=>share(p)}>{p}</button>)}</div>}
  </div>;
}
