"use client";

import Image from "next/image";
import type { MuseResult } from "@/lib/muse";

type Slot = MuseResult["widgets"][number]["slots"][number];

function field(data: Record<string, unknown>, name: string) {
  const value = data[name];
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}

function safeUrl(value: string | undefined) {
  if (!value || !URL.canParse(value)) return undefined;
  return new URL(value).protocol === "https:" ? value : undefined;
}

export function ProductCard({ slot, label }: { slot: Slot; label?: string }) {
  const data = slot.productData;
  const name = field(data, "name") ?? slot.sku;
  const image = safeUrl(field(data, "image_url"));
  const url = safeUrl(field(data, "url"));
  const brand = field(data, "brand");
  const price = field(data, "dy_display_price") ?? field(data, "price");
  const currency = field(data, "dy_display_price") ? undefined : field(data, "currency");
  const current = Number(field(data, "price"));
  const previous = Number(field(data, "oldPrice"));
  const reduced = Number.isFinite(current) && Number.isFinite(previous) && previous > current;

  const body = <>
    <div className="product-image">
      {image ? <Image unoptimized src={image} alt={name} width={400} height={533} /> : <span className="product-image-empty">No image</span>}
      {reduced && <span className="badge">Reduced</span>}
      {label && <span className="role-tag">{label}</span>}
    </div>
    <div className="product-info">
      {brand && <span className="product-brand">{brand}</span>}
      <h4 title={name}>{name}</h4>
      <div className="product-price">
        {price ?? "Price unavailable"}{currency && ` ${currency}`}
        {reduced && <s>{field(data, "oldPrice")}</s>}
      </div>
    </div>
  </>;

  return <article className="product-card">
    {url ? <a href={url} target="_blank" rel="noreferrer">{body}</a> : body}
  </article>;
}

export function ProductSkeleton() {
  return <article className="product-card" aria-hidden>
    <div className="product-image shimmer" />
    <div className="product-info"><span className="shimmer line short" /><span className="shimmer line" /><span className="shimmer line short" /></div>
  </article>;
}
