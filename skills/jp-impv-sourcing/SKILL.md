---
name: "jp-impv-sourcing"
description: "Reads the Item Input tab (w/Tax profit as the budget) and checks Mercari and Yahoo! Auctions (incl. PayPay Fleamarket) for in-budget listings matching each eBay-sold item, with condition and working status, into a JP Impv Sourcing tab of the same Google Sheet, which the Purchase Hub website reads; on request also checks other JP shops (Rakuma, Surugaya, OFF MALL, Rakuten, etc.) into a second tab. Invoked only with the slash command."
---

# JP Impv Sourcing

A copy of jp-sourcing-check adapted to the `Item Input` tab and to the Purchase Hub website. The search, matching and judging rules are the same.

For each item in the `Item Input` tab of the given Google Sheet (JP Keyword, w/Tax profit as the budget, eBay order URL), find the best 5 currently-available listings on Mercari Japan and on Yahoo! Auctions Japan within budget — both buy-now listings AND auctions you can bid on — verify they are the same product as the eBay order, record sale type, external condition AND working (operation) status, and write the results as a new tab in the SAME spreadsheet.

Only when the user's message asks for it (e.g. "also check other sites", "+ other sites", "look into these sites too"), also run Step 6: check other Japanese shops (Rakuma, Surugaya, OFF MALL, Rakuten, Yahoo Shopping, Amazon, etc.) for the same items and write them to a second tab, one row per item with all qualified links in one cell. If the user asks only for the other sites, skip Steps 2–5 and run Step 1 (or reuse the eBay references from the latest `JP Impv Sourcing` tab) and Step 6.

## One spreadsheet only

Input and results always live in one spreadsheet. Never create a separate results file.

- Input: the `Item Input` tab of the spreadsheet the user gives. With no link, use https://docs.google.com/spreadsheets/d/1CrbN5kOh2xQyxcsEBoRbqUBSQiNFbFl7yMLnXVJcrrk/edit (the sheet the Purchase Hub website reads).
- Output: ONE new tab `JP Impv Sourcing YYYY-MM-DD` in that same spreadsheet. Never name it `JP Availability …`: that name belongs to jp-sourcing-check. The website reads the newest tab of either name, so keep the 15 column headers exactly as below. If a tab with that name already exists (second run on the same day), add a suffix: `JP Impv Sourcing YYYY-MM-DD (2)`. Do not split Mercari and Yahoo into separate tabs.
- When Step 6 is requested: a second new tab `Other JP Sites YYYY-MM-DD` (same suffix rule) in the same spreadsheet.
- If adding the tab fails with a permission error, STOP before searching and tell the user the connected Google account only has view access; ask them to give it edit access (or to send a copy they own). Do not create a new file as a fallback.

## Input

The `Item Input` tab with columns:
- `Order Number` – optional
- `JP Keyword` – Japanese search keyword
- `Note` – optional
- `Est. Prfoit` – estimated profit before buying (JPY); for information only
- `w/Tax` – profit with the tax refund, before buying (JPY, e.g. "¥15,046"). **This is the original sourcing price (the budget)** for every rule below. If `w/Tax` is empty for a row, use `Est. Prfoit` and say so in Notes.
- `Order URL` – eBay Seller Hub order URL (`https://www.ebay.com/mesh/ord/details?orderid=...`), used as the eBay comparison

Skip rows with no JP Keyword and no Order URL. Keep the Item Input row order in the output.

Read it with the Google Sheets connector (`get_spreadsheet` for tab names, then `get_values`). Always read the live sheet, not an uploaded snapshot. Header cells may have trailing spaces — match them trimmed. If the user also gave an instruction doc, follow it where it differs from this file.

Before any browser work, check write access by adding the output tab (`addSheet`) right away. That way a permission problem is found before the long search, not after.

## Fixed rules (from the sourcing instruction)

1. Search each platform at the **original** price first.
2. Only if a platform has **zero** matching listings at the original price, search again at **original + ¥4,000** for that platform. Never use the +¥4,000 budget when matches exist at the original price.
3. Apply rule 2 separately to Mercari and Yahoo.
4. Never assume unavailable without checking. If the exact keyword finds nothing, try a shortened or Japanese variant (e.g. drop the brand, use the character name) and say so in Notes.
5. Status per platform:
   - AVAILABLE – 5 or more qualifying listings
   - LIMITED – 1–4 qualifying listings
   - NOT AVAILABLE – checked, none in budget
   - UNABLE TO VERIFY – platform could not be checked

Tip: search once with the max set to original + ¥4,000, then split the results yourself into "≤ original" and "≤ original + ¥4,000". Use the second set only where the first is empty.

## Sale types (buy-now and bid both count)

A listing qualifies when it can be bought or bid on within the budget:

- **Fixed price** – flea-market / shop listings (Mercari, PayPay Fleamarket, Yahoo fixed-price). Price = listing price ≤ max.
- **Auction + BIN** – Yahoo auction with a Buy-It-Now price. Qualifies if BIN ≤ max (record the BIN price) OR current bid ≤ max (record the current bid, and give the BIN in the Type text).
- **Bid only** – Yahoo auction without BIN, or a Mercari auction (オークション商品). Qualifies if the current bid ≤ max. Record the current bid.

For every auction, write the end time (JST) and bid count in the Type text, e.g. `Bid only – ends 10/29 21:00, 3 bids` or `Auction + BIN ¥18,000 – ends 10/28 22:22, 0 bids`. The current bid can still rise above the budget, so note that in the summary for auctions ending soon.

Buy-now and bid listings are counted together for Qualifying Listings and the status.

## Defaults (agreed with the user)

- **Junk / untested** listings are included but flagged.
- **Condition must match the eBay order**: if the eBay item was sold New, only count sealed/new units (mention opened/like-new ones in Notes only).
- **Best 5** = right product first, then confirmed working, then better condition, then lower price. When two picks are otherwise equal, prefer the one you can buy now over one you have to bid on. Skip a pick with a stated fault (stuck aperture, faulty VR, dead backlight, etc.) when a working in-budget listing exists.
- A near-variant (e.g. G430 HL SFT vs G430 SFT, ladies' vs men's driver, left- vs right-handed, wrong loft, special/anniversary edition, other colourway) is NOT a qualifying listing. It may be shown with an `ISSUE:` operation note or mentioned in Notes, but is not counted.
- Head-only golf items: complete drivers with the same head are counted (the head can be removed), but say so in the Operation text and prefer true head-only listings.

## Step 1 – Identify each eBay item exactly

Use the browser (Claude in Chrome). The orders must be opened in the browser logged in to the seller account that owns them — ask which browser if several are connected (don't hardcode one). Love of Japan items (cameras, lenses, watches, figures, golf, general goods) belong to the **love-of-japan** seller; if the order page shows "Unfortunately there has been an error retrieving your order", the browser is on the wrong account (e.g. jdm-direct-motors) — tell the user and switch to the other connected browser.

1. Open any eBay page, then use in-page `fetch('/mesh/ord/details?orderid=ID',{credentials:'include'})` for every order. Regex the raw HTML (DOMParser innerText comes back empty): `/Item ID:?(?:<[^>]*>|\s)*(\d{12})/`.
2. For each Item ID, `fetch('/itm/ID')` and read the `h1` title plus the item specifics from `[data-testid="x-about-this-item"]` (condition New/Used, MPN, model, set includes, handedness, loft, mount, colour). The generic `.ux-labels-values` selector picks up price/shipping rows instead.
3. Note variants that change the match: e.g. DX超合金 vs HI-METAL R, model suffixes (902KC/903KC), lens mount/version (Ai-S Micro vs non-Micro), colour, special editions, handedness, loft, HL/ladies' versions, head only vs full club, New vs Used.
4. If item specifics contradict themselves, check the photos: pull `https://i.ebayimg.com/images/g/<id>/s-l500.jpg` URLs from the page HTML, inject them as `<img>` into the current tab and screenshot.

## Step 2 – Mercari search

Mercari is client-rendered. Use its own search API response:

1. Navigate to any `https://jp.mercari.com/search?keyword=...` page.
2. Patch `XMLHttpRequest` to capture responses whose URL contains `entities:search` (store request body + parsed response).
3. For each keyword call `window.next.router.push('/search?keyword=<kw>&price_max=<max>&status=on_sale&_t=<now>')` and wait for the capture. Run the whole keyword list in one background loop in the page and poll a `done` counter.
4. **Mercari sometimes fires an extra search with `priceMax: 0` before the filtered one.** So don't trust a single capture: union all captures whose `searchCondition.keyword` is one of the item's keywords, de-duplicate by id, and filter by price yourself (`price <= max`). The unfiltered captures also show the cheapest over-budget price, useful for the Notes of a NOT AVAILABLE row.
5. Each item has `id`, `name`, `price`, `itemConditionId`, `itemType`.
   - Link: `ITEM_TYPE_BEYOND` → `https://jp.mercari.com/shops/product/<id>`, otherwise `https://jp.mercari.com/item/<id>`.
   - Condition IDs: 1 New, 2 Like new, 3 Good (no noticeable scratches), 4 Fair (minor scratches), 5 Worn (scratches/marks), 6 Poor.
   - Mercari auctions appear in the same results; their `price` is the current bid. Step 4 tells them apart (no 購入手続きへ button, オークション label) — record them as Bid only with end time and bid count from the item page.
6. Search the original keyword plus 1–2 alternative keywords per item, at the original price and at +¥4,000 (use +¥4,000 only where rule 2 applies).
7. Filter titles with a per-item regex (model number + key attribute, e.g. loft `12(\.0)?(度|°)`, `micro|マイクロ`), and exclude accessories and paper items (catalogues カタログ, manuals 説明書/マニュアル, magazines, cases, straps, bezels, bands, case backs 裏蓋/裏フタ, O-rings, weights, stands 作業台, empty boxes 空箱, lots まとめ/セット, etc.). Also exclude near-variants (レディース, レフティ, MAX/LST/SFT/LS TEC, colour words, 60周年, other products that share the number, e.g. figma 286 「346プロダクション」). Print the surviving titles once per item and check them by eye.

## Step 3 – Yahoo! Auctions search

From any `auctions.yahoo.co.jp` page, run TWO in-page fetches per keyword and merge them by `auctionId`:

- Buy-now: `/search/search?p=<kw>&va=<kw>&max=<max>&price_type=bidorbuyprice&n=100`
- Current bid: `/search/search?p=<kw>&va=<kw>&max=<max>&price_type=currentprice&n=100`

Parse `__NEXT_DATA__` → `props.pageProps.initialState.search.items.listing.items`. Fields: `auctionId`, `title`, `buyNowPrice`, `price` (current bid / fixed price), `itemCondition`, `isFixedPrice`, `endTime`, `bidCount`.

- Keep an item if (`buyNowPrice` > 0 and ≤ max) OR (`price` ≤ max). Classify it with the Sale types section above.
- Yahoo search mixes in loosely matching items — filter titles with the same per-item regex and exclusions as Mercari.
- Condition codes: NEW New, USED10 Like new, USED20 Good, USED40 Fair, USED60 Worn, USED80 Poor.
- **IDs starting with `z` are PayPay Fleamarket items** (always Fixed price) → link `https://paypayfleamarket.yahoo.co.jp/item/<id>`. All other IDs → `https://auctions.yahoo.co.jp/jp/auction/<id>`.

## Step 4 – Working (operation) status for every candidate

Read the description of each candidate (up to ~9 per item per platform; take more if the top ones turn out faulty) before choosing the best 5.

- **Mercari**: on a Mercari page (DOM intact), `window.next.router.push('/item/<id>')` or `/shops/product/<id>`, wait until `[data-testid="description"]` changes and `location.pathname` contains the id, read its text. If there is no checkout button (購入手続きへ), check for オークション (auction → read end time and bid count) or 売り切れ (sold → drop it). A long loop of these (~1.5 s per item) exceeds the 45 s tool timeout; run it in the background in the page, poll a counter, then read the stored results.
- **Yahoo Auctions**: fetch `/jp/auction/<id>`, take `"descriptionHtml"` from the page, strip tags. These can run in parallel with `Promise.all`.
- **PayPay Fleamarket**: open a `paypayfleamarket.yahoo.co.jp` tab, fetch `/item/<id>` and take `"description"` from the page JSON. If the description is empty, use the title.
- Pull sentences containing: 動作, 作動, 確認, 未確認, ジャンク, 不良, 故障, 通電, 起動, 音出し, 現状, 不具合, 正常, 稼働/稼動, 試奏, 欠品, 未開封, 開封, 電池, カビ, クモリ, 絞り, ヘリコイド, ヘッドのみ. Drop shop-policy boilerplate (入札, 発送, 返品, ご了承, 当店). A rank legend that lists "F：ジャンク" is not a junk statement.
- Summarise in short English: "Working – fully checked", "Powers on only; rest untested", "UNTESTED – junk", "DOES NOT POWER ON – junk", "Sealed", "N/A (figure)", "Not stated". Put problems in CAPS words (UNTESTED, JUNK, FAULTY, MISSING, ISSUE) so formatting flags them.
- Prefer working units: if a pick turns out non-working and a working in-budget listing exists, swap it in.
- Note when the same item is cross-listed on both platforms (same price/title/description, or the same seller's stock number).

## Step 5 – Output (one tab, Mercari and Yahoo rows paired)

Write to the `JP Impv Sourcing YYYY-MM-DD` tab created at the start (see "One spreadsheet only").

**Row order:** one row per item × platform. For each item, in the same order as the `Item Input` tab, write the Mercari row first and the Yahoo! Auctions row directly below it (PayPay Fleamarket listings go in the Yahoo row).

**15 columns:**
`Platform | JP Keyword | eBay Reference | Original Sourcing Price (JPY) | Found at Original Price? | +¥4,000 Needed? | Max Price Used (JPY) | Availability Status | Qualifying Listings | Links | Prices (JPY) | Conditions | Types | Operations | Notes`

- Platform values: `Mercari`, `Yahoo! Auctions`.
- eBay Reference: only the eBay listing link `https://www.ebay.com/itm/<Item ID>` (from Step 1), same value in both rows of the pair. No title, condition or order link.
- **Links, Prices, Conditions, Types, Operations are multi-line cells**: up to 5 picks, one per line, joined with `\n`, in the same best-5 order in every one of these cells, so line N of each cell is listing N.
  - Links: full URL per line.
  - Prices: `¥13,500` per line (BIN or current bid, per Sale types).
  - Conditions: English condition per line (mapping above).
  - Types: `Fixed price`, `Auction + BIN ¥X – ends MM/DD HH:MM, N bids`, or `Bid only – ends MM/DD HH:MM, N bids` per line.
  - Operations: short working-status text per line.
  - If a platform has no qualifying listing, leave these five cells empty.
- Notes: one short English line (what the eBay item is if it matters, alternative keywords used, cross-listings, how many qualifying listings are bid-only, notable skipped listings, cheapest over-budget price for NOT AVAILABLE).
- Build the rows with a Python script that asserts every row has exactly 15 cells and that each item's Mercari and Yahoo rows are adjacent, then write with `update_values` to `'<tab name>'!A1:O<n>`.
- **Write the header `+¥4,000 Needed?` as `'+¥4,000 Needed?`** (leading apostrophe) — otherwise Sheets reads the `+` as a formula and shows #ERROR!.

**Formatting** (one `update_spreadsheet` call, using the new tab's sheetId):
- Header row: bold, grey background, wrapped. Freeze row 1 and columns A–B.
- All data cells: wrap, vertical align TOP — except columns C (eBay Reference), J (Links), M (Types), N (Operations) and O (Notes): set `wrapStrategy` to `CLIP`.
- Platform column (A): bold; Mercari cells peach (`1, .9, .85`), Yahoo cells lavender (`.88, .85, 1`).
- Thick black bottom border (`SOLID_THICK`) under every Yahoo row, so each Mercari + Yahoo pair reads as one item. Clear other horizontal borders first.
- Status colours via conditional format on column H: AVAILABLE green, LIMITED yellow, NOT AVAILABLE red.
- Types column (M): light blue background when `=REGEXMATCH(M2,"Bid only|Auction")`.
- Operations column (N): light red background when `=REGEXMATCH(N2,"UNTESTED|JUNK|DOES NOT|FAULTY|MISSING|NOT PLAY|ISSUE")`.
- Column widths: every column A–O the standard 100 px (one `updateDimensionProperties` over startIndex 0 to endIndex 15).
- In `repeatCell` field masks use dotted paths (`userEnteredFormat.textFormat.bold,userEnteredFormat.backgroundColorStyle`), not the parenthesised form — the connector rejects that.
- Read back A1:I<n> to confirm nothing shows #ERROR!.

Finish with the full sheet URL (with `#gid=<sheetId>`), a status table per item (Mercari / Yahoo), and the items needing attention (mismatches with the eBay order, no working units in budget, auctions ending soon — with their current bid vs budget). Mention that a cell with several URLs may not make each one clickable in Sheets.

## Step 6 – Other JP sites (only when the user asks)

Use the same items, the same eBay item identification (Step 1) and the same matching rules (exact model, variants not counted, condition must match a New eBay item, junk included but flagged). Use the browser the user picks for this run.

### Sites

Check the general used sites for every item, plus the category sites that fit it. Skip sites that don't fit the item (golf sites for non-golf items, ToysRus, Yodobashi, Music Plant for non-instruments). Mercari Shops and PayPay Fleamarket are already covered by Steps 2–3.

| Site | How to search (all from a tab on that site's own domain) |
|---|---|
| Rakuma (fril.jp) | `fetch('/s?query=<kw>&transaction=selling&max=<orig+4000>')`, parse `.item`: title `.item-box__item-name`, price `.item-box__item-price`, link first `a` (`https://item.fril.jp/<hash>`). Don't sort by price (it puts unrelated items first). |
| Surugaya | `fetch('/search?category=&search_word=<kw>')`, parse `div.item`: title `.product-name`, price = smallest `￥` in `.item_price` (ignore `円` shipping text), skip blocks containing 品切れ. Link `https://www.suruga-ya.jp/product/detail/<id>`. Read the detail page for condition notes (状態難, 不備, ジャンク). |
| OFF MALL (netmall.hardoff.co.jp) | `fetch('/search/?q=<kw>&exso=1')`, parse `.itemcolmn_item:not(.itemcolmn_item--soldout):not(.swiper-slide)`. **Wait ~1.5 s between requests** or it returns empty pages. Specs and notes: on `/product/<id>/`, take the text between 発送目安 and WEB No (CPU, memory, 特徴・備考). Note listings that say 配送非対応 (store pickup only) and don't count them. |
| 2nd Street | `fetch('/search?keyword=<kw>')`, `a[href*="/goods/detail"]`, text of `closest('li')`. When the search has no real match it returns ~60 unrelated items; the regex filter removes them. |
| Yahoo Shopping | `fetch('/search?p=<kw>')`, parse `__NEXT_DATA__` and walk it for objects with `name`, `price`, `url` (`props.initialState.bff.searchResults`). Link `https://store.shopping.yahoo.co.jp/<store>/<item>.html`. |
| Rakuten | `fetch('/search/mall/<kw>/')` on search.rakuten.co.jp, parse `.searchresultitem`: title = longest `a` to `item.rakuten.co.jp`, price = first `円` number in `[class^=price--]`. Link `https://item.rakuten.co.jp/<shop>/<item>/`. |
| Amazon | `fetch('/s?k=<kw>')`, `[data-component-type="s-search-result"]`, title `h2`, link `https://www.amazon.co.jp/dp/<data-asin>`. Run the loop in the background and poll it (it exceeds the 45 s tool timeout). Most hits are accessories or third-party parts; confirm specs on `/dp/<asin>` (`#productTitle`). |
| Trefac (ec.treasure-f.com) | `fetch('/search?q=<kw>')`, `a[href*="/item/"]`, skip SOLD OUT. |
| DigiMart (instruments) | `fetch('/search?keywordAnd=<kw>')`, `a[href*="/DS"]`; walk up parents to find the `￥` price. |
| Sofmap (PC, camera, game) | Client-rendered; navigate to `https://www.sofmap.com/search_result.aspx?product_type=USED&keyword=<kw>` and read `ul.product_list > li` (link = the `new_jan` used-stock list). Blocks access after a few fast searches; if blocked, mark it as not checked. |
| Others | Janpara and ReColle were down for maintenance and Amiami showed a Cloudflare check (2026-12). Try them once; if a site is down or shows a bot check, don't try to get around it: mark it "not checked" and move on. GEO's search is Shift-JIS, so only model-number keywords work. |

Tips:
- Put the keyword list, a per-item `[regex, orig, exclude]` table, and a `flt()` filter into `window`, then fetch all items in one loop per site and print only matches ≤ orig + ¥4,000. Re-inject them after each navigation to a new site.
- Tighten regexes for PCs to the spec (`CF-?SV1(?=.*i7)(?=.*32\s?GB)`) and for colour items to the colour stated in the title (`SX710(?=.*(ブラック|black|黒))`). Count colour-not-stated units only in Notes ("check photos").
- Exclude look-alikes found this way: Mitsubishi PLC parts for QY70, third-party MB-D18 grips, `Re:結束バンド` vs `結束バンド`, Splatune 2/3, BRS2035 vs figma 035, BDR-209XJBK vs BDR-209XJB, PSP-1000 vs PSP-2000.
- Keep a running notes file of each site's findings so nothing is lost when output is truncated.

### Price rule (across all other sites together)

If any site has a qualifying listing at or under the original price, list only those. Use original + ¥4,000 only when no site has one at or under the original price. Status: AVAILABLE 5+, LIMITED 1–4, NOT AVAILABLE 0.

### Output tab `Other JP Sites YYYY-MM-DD`

One row per item, in Item Input order. 12 columns:
`JP Keyword | eBay Reference | Original Sourcing Price (JPY) | Found at Original Price? | +¥4,000 Needed? | Max Price Used (JPY) | Availability Status | Qualifying Listings | Sites Found | Links | Details (site · price · condition) | Notes`

- **Links: all qualified links of the item in ONE cell**, one URL per line, cheapest first.
- Details: one line per link in the same order, `Site · ¥price · condition` (flag JUNK / 訳あり / as-is / missing parts).
- Notes: over-budget listings worth knowing, colour-not-stated units, same-stock duplicates, a seller that looks too cheap ("check the shop").
- After the item rows, leave one blank row and add a line listing the sites checked, the sites that could not be checked and why, the skipped sites, the price rule and the check date.
- Write `'+¥4,000 Needed?` with a leading apostrophe.
- Formatting: compact layout. Arial 10, every cell `wrapStrategy` CLIP, row height 21, header bold white on dark blue, freeze row 1 and column A, `¥#,##0` on columns C and F. Widths: A 220, B 150, C–H 110, I 160, J–L 300. Let the sites-checked line overflow.
- Read back A1:I<n> to confirm no #ERROR!.

Finish with the full URL of the new tab (`#gid=<sheetId>`), how many items had a qualified listing, the items with none, notable finds, and the sites that could not be checked.

## Gotchas

- `javascript_tool` output is truncated around 1,500–2,000 characters — return results in small chunks, or keep data in `window` variables and print slices. Output can be blocked ("Cookie/query string data") when it contains full URLs or `key=value` text; print IDs instead, replace `=` with `:`, and build links later in Python.
- Do NOT replace `document.body` on Mercari while you still need `next.router` — it breaks the app; reload the page if it happens.
- Keep the Mercari tab open while working in Yahoo/PayPay tabs, so its `window` data stays available.
- Loading many pages in hidden iframes can freeze the tab; prefer `fetch` + `__NEXT_DATA__`.
- Listings sell quickly and bids change — state the check date and time (JST) in the summary.
- Close the browser tabs you opened when done, in every browser you used.
- Mercari sometimes does a full page reload during the `router.push` loop (seen with some keywords), which wipes `window` variables and the XHR patch. Store captures and the loop index in `sessionStorage` after each search / description read, and resume from the saved index after re-patching.
- Fetching many `/itm/<id>` pages on eBay at once returns "Error Page" for some (rate limit). Retry those one by one with a 3–5 s pause. DOMParser may return empty text on eBay — use regex on the raw HTML (`<title>`, and strip tags from the `x-about-this-item` section) instead.