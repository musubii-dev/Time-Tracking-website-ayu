import "server-only";
import { randomUUID, webcrypto } from "node:crypto";

/** One in-budget listing found on Mercari or Yahoo! Auctions / PayPay Fleamarket. */
export type Found = {
  platform: "Mercari" | "Yahoo! Auctions" | "PayPay Fleamarket";
  url: string;
  title: string;
  price: number; // buy-now price, or current bid for bid-only auctions
  shipping: number | null; // domestic shipping on top of the price; null = not shown
  condition: string; // New, Like new, Good, Fair, Worn, Poor
  type: string; // Fixed price, Auction + BIN ¥X – ends …, Bid only – ends …
  operation: string; // working status read from the title
};

const MERCARI_CONDITION = ["", "New", "Like new", "Good", "Fair", "Worn", "Poor"];
const YAHOO_CONDITION: Record<string, string> = {
  NEW: "New",
  USED10: "Like new",
  USED20: "Good",
  USED40: "Fair",
  USED60: "Worn",
  USED80: "Poor",
};
const CONDITION_ORDER = ["New", "Like new", "Good", "Fair", "Worn", "Poor"];
const TIMEOUT_MS = 12_000;

/** Accessories, paper items, lots and other things that share the keyword but aren't the product. */
const NOT_THE_ITEM =
  /カタログ|説明書|取扱説明|マニュアル|雑誌|空箱|箱のみ|外箱のみ|ケースのみ|カバー|ストラップ|まとめ|まとめ売り|\d+点セット|部品取り|パーツのみ|互換|対応|用ケース|用ストラップ|ジャンクパーツ/;
/** Spare parts sold on their own (watch links, bands, case backs…), which carry the full model name in the title. */
const PART_ONLY =
  /純正コマ|調整コマ(?!.?付)|\dコマ(?!.?付)|コマのみ|バンドのみ|ベルトのみ|ブレスのみ|替えベルト|替えバンド|交換用|交換ベルト|リューズのみ|風防のみ|裏蓋|裏フタ|アジャストコマ(?!.?付)|文字盤のみ|ムーブメントのみ|本体なし|本体無し|ロストル|用\s*(?:網|ネット|プレート|バッグ|袋|スタンド|台座|アダプター)/;
/** Various-artists compilations list many artists in the title, so they match an artist's keyword without being the album. */
const COMPILATION = /\bV\.?\s?A\.?(?![a-z])|オムニバス|コンピレーション|various\s*artists/i;
const JUNK = /ジャンク|動作未確認|未確認|通電のみ|故障|不良|現状品|現状渡し|難あり|訳あり|部品取り|欠品/;
const WORKING = /動作確認済|動作品|動作良好|動作OK|正常動作|完動|再生確認/;
const POWERS_ON = /通電確認|通電OK|電源確認/;
const SEALED = /未開封|新品未使用|新品/;

/** Lower-case, full-width to half-width, without spaces, hyphens and dots, so "TCM-500" matches "ＴＣＭ５００". */
export function squash(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\-‐ー_.・/]+/g, "");
}

/** Like squash, but a separator between two digits stays as "|", so "S100-1AJF" can't read as "S1001AJF". */
function squashModel(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/(\d)[\s\-‐ー_.・/]+(?=\d)/g, "$1|")
    .replace(/[\s\-‐ー_.・/]+/g, "");
}

/** `w` occurs in `t`, and a word ending in a digit isn't followed by another digit: "OCW-S100" is not "OCW-S1000". */
function hasWord(t: string, w: string): boolean {
  if (!/\d$/.test(w)) return t.includes(w);
  for (let i = t.indexOf(w); i >= 0; i = t.indexOf(w, i + 1)) if (!/\d/.test(t[i + w.length] ?? "")) return true;
  return false;
}

/** A title matches when it holds every word of the keyword (model numbers first; ignoring spacing and width). */
/** Keyword words starting with "-" are exclusions: "スペースポリス -ブラック" leaves out the Black & Blue version. */
export function splitKeyword(keyword: string): { search: string; exclude: string[] } {
  const parts = keyword.normalize("NFKC").split(/\s+/).filter(Boolean);
  return {
    search: parts.filter((w) => !w.startsWith("-")).join(" "),
    exclude: parts.filter((w) => w.startsWith("-") && w.length > 1).map((w) => squashModel(w.slice(1))).filter(Boolean),
  };
}

export function titleMatcher(keyword: string): (title: string, url?: string) => boolean {
  const { search, exclude } = splitKeyword(keyword);
  const words = search
    .split(/\s+/)
    .map(squashModel)
    .filter((w) => w.length >= 2);
  const wantsCompilation = COMPILATION.test(keyword.normalize("NFKC"));
  // url: an exclusion also matches the listing URL, so "-m55968727547" leaves out that one listing.
  return (title, url = "") => {
    const t = squashModel(title);
    const u = url.toLowerCase();
    const raw = title.normalize("NFKC");
    return (
      words.length > 0 &&
      words.every((w) => hasWord(t, w)) &&
      !exclude.some((w) => t.includes(w) || (u !== "" && u.includes(w))) &&
      !NOT_THE_ITEM.test(raw) &&
      !PART_ONLY.test(raw) &&
      (wantsCompilation || !COMPILATION.test(raw))
    );
  };
}

/** Working status from the title alone (descriptions are not read). Problems in CAPS, as the skill writes them. */
export function operationFromTitle(title: string): string {
  const t = title.normalize("NFKC");
  if (JUNK.test(t)) return "JUNK / UNTESTED (title)";
  if (WORKING.test(t)) return "Working (title)";
  if (POWERS_ON.test(t)) return "Powers on only; rest UNTESTED (title)";
  if (SEALED.test(t)) return "Sealed / new (title)";
  return "Not stated";
}

async function withTimeout(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

// Mercari's web search API wants a DPoP proof (a JWT signed by a throwaway key), like its own web page sends.
let mercariKey: Promise<CryptoKeyPair> | null = null;
async function dpop(url: string, method: string): Promise<string> {
  mercariKey ??= webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]) as Promise<CryptoKeyPair>;
  const kp = await mercariKey;
  const jwk = await webcrypto.subtle.exportKey("jwk", kp.publicKey);
  const b64 = (v: string | ArrayBuffer) => Buffer.from(v as ArrayBuffer).toString("base64url");
  const head = b64(JSON.stringify({ typ: "dpop+jwt", alg: "ES256", jwk: { crv: jwk.crv, kty: jwk.kty, x: jwk.x, y: jwk.y } }));
  const body = b64(JSON.stringify({ iat: Math.floor(Date.now() / 1000), jti: randomUUID(), htu: url, htm: method, uuid: randomUUID() }));
  const sig = await webcrypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, kp.privateKey, Buffer.from(`${head}.${body}`));
  return `${head}.${body}.${b64(sig)}`;
}

type MercariItem = {
  id: string;
  name: string;
  price: string;
  itemConditionId: string;
  itemType: string;
  shippingPayerId: string;
  auction: { bidDeadline?: string; totalBid?: string; highestBid?: string } | null;
};

export async function searchMercari(keyword: string, max: number): Promise<Found[]> {
  const url = "https://api.mercari.jp/v2/entities:search";
  const res = await withTimeout(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", "x-platform": "web", dpop: await dpop(url, "POST") },
    body: JSON.stringify({
      userId: "",
      pageSize: 120,
      pageToken: "",
      searchSessionId: randomUUID().replace(/-/g, ""),
      indexRouting: "INDEX_ROUTING_UNSPECIFIED",
      thumbnailTypes: [],
      searchCondition: {
        keyword,
        excludeKeyword: "",
        sort: "SORT_PRICE",
        order: "ORDER_ASC",
        status: ["STATUS_ON_SALE"],
        sizeId: [],
        categoryId: [],
        brandId: [],
        sellerId: [],
        priceMin: 0,
        priceMax: max,
        itemConditionId: [],
        shippingPayerId: [],
        shippingFromArea: [],
        shippingMethod: [],
        colorId: [],
        hasCoupon: false,
        attributes: [],
        itemTypes: [],
        skuIds: [],
      },
      defaultDatasets: ["DATASET_TYPE_MERCARI", "DATASET_TYPE_BEYOND"],
      serviceFrom: "suruga",
      withItemBrand: false,
      withItemSize: false,
      withItemPromotions: false,
      withItemSizes: false,
      withShopname: false,
    }),
  });
  if (!res.ok) throw new Error(`Mercari ${res.status}`);
  const items = ((await res.json()) as { items?: MercariItem[] }).items ?? [];
  return items
    .filter((i) => Number(i.price) <= max)
    .map((i) => {
      const deadline = i.auction?.bidDeadline ? jst(new Date(i.auction.bidDeadline)) : "";
      return {
        platform: "Mercari" as const,
        url: i.itemType === "ITEM_TYPE_BEYOND" ? `https://jp.mercari.com/shops/product/${i.id}` : `https://jp.mercari.com/item/${i.id}`,
        title: i.name,
        price: Number(i.price),
        shipping: i.shippingPayerId === "2" ? 0 : null, // 2 = shipping included (seller pays)
        condition: MERCARI_CONDITION[Number(i.itemConditionId)] ?? "",
        type: i.auction ? `Bid only – ends ${deadline}, ${i.auction.totalBid ?? 0} bids` : "Fixed price",
        operation: operationFromTitle(i.name),
      };
    });
}

type YahooItem = {
  auctionId: string;
  title: string;
  price: number;
  buyNowPrice?: number;
  itemCondition: string;
  isFixedPrice: boolean;
  endTime: string;
  bidCount: number;
  isFreeShipping?: boolean;
  currentPriceShippingFee?: number;
  buyNowPriceShippingFee?: number;
};

async function yahooPage(keyword: string, max: number, priceType: "currentprice" | "bidorbuyprice"): Promise<YahooItem[]> {
  const q = encodeURIComponent(keyword);
  const res = await withTimeout(
    `https://auctions.yahoo.co.jp/search/search?p=${q}&va=${q}&max=${max}&price_type=${priceType}&n=100`,
    { headers: { "user-agent": "Mozilla/5.0", "accept-language": "ja" } },
  );
  if (!res.ok) throw new Error(`Yahoo ${res.status}`);
  const html = await res.text();
  const json = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!json) throw new Error("Yahoo page had no data");
  return JSON.parse(json).props?.pageProps?.initialState?.search?.items?.listing?.items ?? [];
}

export async function searchYahoo(keyword: string, max: number): Promise<Found[]> {
  const [bid, bin] = await Promise.all([yahooPage(keyword, max, "currentprice"), yahooPage(keyword, max, "bidorbuyprice")]);
  const byId = new Map<string, YahooItem>();
  for (const i of [...bid, ...bin]) byId.set(i.auctionId, i);
  const out: Found[] = [];
  for (const i of byId.values()) {
    const bin = i.buyNowPrice && i.buyNowPrice > 0 ? i.buyNowPrice : 0;
    const flea = /^z/.test(i.auctionId);
    const ends = jst(new Date(i.endTime));
    let price: number, type: string, fee: number | undefined;
    if (flea || i.isFixedPrice) {
      price = bin || i.price;
      type = "Fixed price";
      fee = i.buyNowPriceShippingFee ?? i.currentPriceShippingFee;
    } else if (bin && bin <= max) {
      price = bin;
      type = `Auction + BIN ¥${bin.toLocaleString()} – ends ${ends}, ${i.bidCount} bids`;
      fee = i.buyNowPriceShippingFee;
    } else {
      price = i.price;
      type = bin ? `Auction + BIN ¥${bin.toLocaleString()} – ends ${ends}, ${i.bidCount} bids` : `Bid only – ends ${ends}, ${i.bidCount} bids`;
      fee = i.currentPriceShippingFee;
    }
    if (price > max) continue;
    out.push({
      platform: flea ? "PayPay Fleamarket" : "Yahoo! Auctions",
      url: flea ? `https://paypayfleamarket.yahoo.co.jp/item/${i.auctionId}` : `https://auctions.yahoo.co.jp/jp/auction/${i.auctionId}`,
      title: i.title,
      price,
      shipping: i.isFreeShipping ? 0 : typeof fee === "number" && fee > 0 ? fee : null,
      condition: YAHOO_CONDITION[i.itemCondition] ?? "",
      type,
      operation: operationFromTitle(i.title),
    });
  }
  return out;
}

function jst(d: Date): string {
  return d.toLocaleString("en-US", { timeZone: "Asia/Tokyo", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

/** Total paid: price plus domestic shipping (an unknown fee counts as ¥1,000, so a cheap "+ shipping" listing isn't favoured). */
export const UNKNOWN_SHIPPING = 1000;
export const totalCost = (f: Found) => f.price + (f.shipping ?? UNKNOWN_SHIPPING);

/**
 * Best first, as the skill judges: right product, working, better condition, buy now over bid, then cheaper.
 * Junk / untested titles go last; "New" orders only take New listings.
 */
export function rankFound(found: Found[], opts: { newOnly: boolean }): Found[] {
  const cond = (f: Found) => (CONDITION_ORDER.indexOf(f.condition) + 1 || 9);
  return found
    .filter((f) => !opts.newOnly || f.condition === "New")
    .sort(
      (a, b) =>
        Number(a.operation.startsWith("JUNK")) - Number(b.operation.startsWith("JUNK")) ||
        Number(b.operation.startsWith("Working")) - Number(a.operation.startsWith("Working")) ||
        Number(cond(a) > 4) - Number(cond(b) > 4) || // New…Fair count the same; Worn/Poor after
        Number(/Bid only/.test(a.type)) - Number(/Bid only/.test(b.type)) ||
        totalCost(a) - totalCost(b),
    );
}

/** Searches both sites for an item. Errors on one site don't hide the other's results. */
export async function searchJapan(keyword: string, max: number): Promise<{ found: Found[]; errors: string[] }> {
  const match = titleMatcher(keyword);
  const errors: string[] = [];
  const { search } = splitKeyword(keyword);
  const settled = await Promise.allSettled([searchMercari(search, max), searchYahoo(search, max)]);
  const found: Found[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") found.push(...s.value.filter((f) => match(f.title, f.url)));
    else errors.push(s.reason instanceof Error ? s.reason.message : String(s.reason));
  }
  return { found, errors };
}
