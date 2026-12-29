import "server-only";
import { db } from "./db";

/** What a photo can be looked up from: the eBay listing, or a Mercari / Yahoo link in the sheet or notes. */
export type PhotoSource = { key: string; ebayItemId: string; text: string };

// Items with no photo are tried again later: soon while the eBay API is set up (a new listing photo may come),
// weekly without it (only sheet links can give one then).
const retryMs = () => (process.env.EBAY_CLIENT_ID && process.env.EBAY_CLIENT_SECRET ? 6 * 3_600_000 : 7 * 86_400_000);
const MAX_LOOKUPS = 24; // per page load, so a cold cache can't stall the page
const TIMEOUT_MS = 4000;

let ebayToken: { value: string; until: number } | null = null;

async function ebayAppToken(): Promise<string | null> {
  const id = process.env.EBAY_CLIENT_ID;
  const secret = process.env.EBAY_CLIENT_SECRET;
  if (!id || !secret) return null;
  if (ebayToken && ebayToken.until > Date.now()) return ebayToken.value;
  const res = await fetch("https://api.ebay.com/identity/v1/oauth2/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials&scope=https%3A%2F%2Fapi.ebay.com%2Foauth%2Fapi_scope",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`eBay token ${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  ebayToken = { value: data.access_token, until: Date.now() + (data.expires_in - 300) * 1000 };
  return ebayToken.value;
}

async function fromEbay(itemId: string): Promise<string | null> {
  if (!/^\d{9,15}$/.test(itemId)) return null;
  const token = await ebayAppToken();
  if (!token) return null;
  const res = await fetch(
    `https://api.ebay.com/buy/browse/v1/item/get_item_by_legacy_id?legacy_item_id=${itemId}`,
    { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(TIMEOUT_MS) },
  );
  if (!res.ok) return null; // ended listings are not in the Browse API
  const data = (await res.json()) as { image?: { imageUrl?: string } };
  return data.image?.imageUrl ?? null;
}

/** Mercari photo URLs follow the item id, so no request is needed. */
export function mercariPhoto(text: string): string | null {
  const m = text.match(/jp\.mercari\.com\/item\/(m\d{6,})/);
  return m ? `https://static.mercdn.net/item/detail/orig/photos/${m[1]}_1.jpg` : null;
}

async function fromYahoo(text: string): Promise<string | null> {
  const m =
    text.match(/https:\/\/paypayfleamarket\.yahoo\.co\.jp\/item\/z\w{6,}/)?.[0] ??
    text.match(/https:\/\/jp\.mercari\.com\/shops\/product\/\w{10,}/)?.[0] ??
    text.match(/auctions\.yahoo\.co\.jp\/jp\/auction\/([a-z]?\d{6,})/i)?.[1];
  if (!m) return null;
  // PayPay Fleamarket and Mercari Shops pages carry their photo in og:image, like Yahoo! Auctions.
  const res = await fetch(m.startsWith("https://") ? m : `https://auctions.yahoo.co.jp/jp/auction/${m}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) return null;
  const og = (await res.text()).match(/<meta[^>]+property="og:image"[^>]+content="(https:\/\/[^"]+)"/);
  return og ? og[1] : null;
}

async function lookup(s: PhotoSource): Promise<string | null> {
  for (const find of [() => fromEbay(s.ebayItemId), async () => mercariPhoto(s.text), () => fromYahoo(s.text)]) {
    try {
      const url = await find();
      if (url) return url;
    } catch (e) {
      console.error("[photos]", e instanceof Error ? e.message : e);
    }
  }
  return null;
}

/** Photo URL per item key: cached in the database, with new lookups capped per call. */
export async function itemPhotos(sources: PhotoSource[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (sources.length === 0) return out;
  const sql = await db();
  const rows = await sql<{ item_key: string; url: string | null; checked_at: Date }>`
    SELECT item_key, url, checked_at FROM item_photos WHERE item_key = ANY(${sources.map((s) => s.key)})`;
  const cached = new Map(rows.map((r) => [r.item_key, r]));
  const todo: PhotoSource[] = [];
  for (const s of sources) {
    const row = cached.get(s.key);
    if (row?.url) out.set(s.key, row.url);
    else if (!row || Date.now() - row.checked_at.getTime() > retryMs()) todo.push(s);
  }
  const found = await Promise.all(todo.slice(0, MAX_LOOKUPS).map(async (s) => [s.key, await lookup(s)] as const));
  for (const [key, url] of found) {
    if (url) out.set(key, url);
    await sql`
      INSERT INTO item_photos (item_key, url) VALUES (${key}, ${url})
      ON CONFLICT (item_key) DO UPDATE SET url = EXCLUDED.url, checked_at = NOW()`;
  }
  return out;
}
