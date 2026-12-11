export const PRODUCT_INSTRUCTION = " Return products now. No questions; assume missing details.";
export const MAX_BRIEF_LENGTH = 250 - PRODUCT_INSTRUCTION.length;

export function buildProductBrief(text: string) {
  return `${text.trim()}${PRODUCT_INSTRUCTION}`;
}

export type Gender = "any" | "men" | "women";
export const GENDER_LABELS: Record<Gender, string> = { any: "Any", men: "Menswear", women: "Womenswear" };
const OUTFIT_PREFIX: Record<Gender, string> = { any: "Gig", men: "Men's gig", women: "Women's gig" };

export function buildOutfitBrief(artist: string, gender: Gender) {
  return `${OUTFIT_PREFIX[gender]} outfit inspired by ${artist.trim()}'s style: tees, trousers, trainers or boots, a jacket. Clothing only, no merch. One line on the inspiration.`;
}

// Up to three unique artists, in top-track order, whose outfit prompt fits Muse's limit.
export function buildOutfitBriefs(tracks: { artists: string[] }[], gender: Gender) {
  const unique = [...new Set(tracks.flatMap((track) => track.artists).map((artist) => artist.trim()).filter(Boolean))];
  if (unique.length === 0) throw new Error("Connect Spotify and load your top tracks before shopping by artist.");
  const briefs = unique
    .map((artist) => ({ artist, text: buildOutfitBrief(artist, gender) }))
    .filter((brief) => brief.text.length <= MAX_BRIEF_LENGTH)
    .slice(0, 3);
  if (briefs.length === 0) throw new Error("Your artist names are too long for Muse's prompt limit. Write your own prompt instead.");
  return briefs;
}

// Muse's reply with any trailing follow-up questions removed.
export function withoutQuestions(text: string) {
  return (text.replaceAll("*", "").match(/[^.!?]+[.!?]*/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence && !sentence.endsWith("?"))
    .join(" ")
    .trim();
}

export type OutfitRole = "outerwear" | "top" | "bottom" | "shoes";
export const ROLE_LABELS: Record<OutfitRole, string> = { outerwear: "Jacket", top: "Top", bottom: "Bottoms", shoes: "Shoes" };
const ROLE_ORDER: OutfitRole[] = ["outerwear", "top", "bottom", "shoes"];
const ROLE_QUOTA: Record<OutfitRole, number> = { outerwear: 2, top: 2, bottom: 2, shoes: 2 };
const ROLE_PATTERNS: [OutfitRole, RegExp][] = [
  ["shoes", /sneaker|trainer|boot|shoe|loafer|footwear/],
  ["outerwear", /jacket|coat|blazer|bomber|parka|overshirt|outerwear|gilet/],
  ["bottom", /pant|trouser|jean|short|skirt|cargo|chino|jogger/],
  ["top", /t-shirt|tee|shirt|\btops?\b|sweatshirt|hoodie|knit|sweater|polo|tank|jumper/],
];

type Product = { sku: string; productData: Record<string, unknown> };

function text(value: unknown) {
  return typeof value === "string" ? value : Array.isArray(value) ? value.join(",") : "";
}

export function classifyProduct(data: Record<string, unknown>): OutfitRole | undefined {
  const typed = `${text(data.product_type)} ${text(data.categories)}`.toLowerCase();
  const name = text(data.name).toLowerCase();
  for (const source of [typed, name]) {
    const match = ROLE_PATTERNS.find(([, pattern]) => pattern.test(source));
    if (match) return match[0];
  }
  return undefined;
}

export function matchesGender(data: Record<string, unknown>, gender: Gender) {
  if (gender === "any") return true;
  const tokens = text(data.categories).split(",").map((token) => token.trim().toLowerCase());
  return !tokens.includes(gender === "men" ? "women" : "men");
}

// Builds a head-to-toe outfit, taking pieces round-robin across Muse's collections for variety.
export function buildOutfit<T extends Product>(collections: { slots: T[] }[], gender: Gender) {
  const picked: Record<OutfitRole, T[]> = { outerwear: [], top: [], bottom: [], shoes: [] };
  const seen = new Set<string>();
  const longest = Math.max(0, ...collections.map((collection) => collection.slots.length));
  for (let index = 0; index < longest; index++) {
    for (const collection of collections) {
      const slot = collection.slots[index];
      if (!slot || seen.has(slot.sku) || !matchesGender(slot.productData, gender)) continue;
      const role = classifyProduct(slot.productData);
      if (!role || picked[role].length >= ROLE_QUOTA[role]) continue;
      picked[role].push(slot);
      seen.add(slot.sku);
    }
  }
  return ROLE_ORDER.flatMap((role) => picked[role].map((slot) => ({ role, slot })));
}
