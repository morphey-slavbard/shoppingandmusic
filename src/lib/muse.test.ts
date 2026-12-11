import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMuseRequest, parseMuseResponse, querySchema, requestMuse } from "./muse.ts";
import { buildOutfit, buildOutfitBrief, buildOutfitBriefs, buildProductBrief, classifyProduct, matchesGender, MAX_BRIEF_LENGTH, PRODUCT_INSTRUCTION, withoutQuestions } from "./shopping-brief.ts";

const slot = { sku: "shirt-1", slotId: "slot-1", productData: { name: "Track top" } };
const wrap = (data: unknown) => ({
  choices: [{ variations: [{ payload: { type: "SHOPPING_MUSE", data } }] }],
});

test("outfit briefs use up to three unique artists in top-track order, with gender and within Muse's limit", () => {
  const briefs = buildOutfitBriefs([
    { artists: [" Oasis ", "Dua Lipa"] },
    { artists: ["Oasis", "Arctic Monkeys"] },
    { artists: ["Blur"] },
  ], "men");
  assert.deepEqual(briefs.map((brief) => brief.artist), ["Oasis", "Dua Lipa", "Arctic Monkeys"]);
  assert.equal(briefs[0].text, "Men's gig outfit inspired by Oasis's style: tees, trousers, trainers or boots, a jacket. Clothing only, no merch. One line on the inspiration.");
  for (const brief of briefs) {
    assert.equal(querySchema.safeParse({ text: brief.text }).success, true);
    assert.ok(buildProductBrief(brief.text).length <= 250);
  }
  assert.ok(buildOutfitBrief("Oasis", "any").startsWith("Gig outfit"));
  const longName = "x".repeat(250);
  assert.deepEqual(buildOutfitBriefs([{ artists: [longName, "Oasis", "", "   "] }], "women").map((brief) => brief.artist), ["Oasis"]);
  assert.throws(() => buildOutfitBriefs([], "any"), /load your top tracks/);
  assert.throws(() => buildOutfitBriefs([{ artists: [longName] }], "any"), /too long/);
});

test("removes Muse's trailing follow-up questions", () => {
  assert.equal(withoutQuestions("Oasis's **Britpop** swagger calls for denim. Would you prefer sneakers or boots?"), "Oasis's Britpop swagger calls for denim.");
});

test("builds a balanced, gender-filtered outfit across Muse's collections", () => {
  const product = (sku: string, product_type: string, categories: string, name = sku) => ({ sku, slotId: sku, productData: { name, product_type, categories } });
  const outfit = buildOutfit([
    { slots: [product("tee1", "T-Shirts", "Men,Clothing,T-Shirts"), product("tee2", "T-Shirts", "Men,Clothing,T-Shirts"), product("tee3", "T-Shirts", "Men,Clothing,T-Shirts")] },
    { slots: [product("jeans", "Denim & Jeans", "Men,Clothing,Denim & Jeans"), product("wtrousers", "Pants", "Women,Clothing,Pants")] },
    { slots: [product("sneaker", "Sneakers", "Men,Shoes,Sneakers")] },
    { slots: [product("boot", "Boots", "Men,Shoes,Boots")] },
    { slots: [product("denimjacket", "Coats & Jackets", "Men,Clothing,Coats & Jackets", "Denim Jacket"), product("tee1", "T-Shirts", "Men,Clothing,T-Shirts")] },
    { slots: [product("hat", "Hats", "Men,Accessories,Hats", "Bucket Hat")] },
  ], "men");
  assert.deepEqual(outfit.map((piece) => `${piece.role}:${piece.slot.sku}`), [
    "outerwear:denimjacket", "top:tee1", "top:tee2", "bottom:jeans", "shoes:sneaker", "shoes:boot",
  ]);
  assert.equal(classifyProduct({ name: "Washed Overshirt" }), "outerwear");
  assert.equal(classifyProduct({ name: "Logo Hoodie" }), "top");
  assert.equal(matchesGender({ categories: "Women,Clothing" }, "any"), true);
  assert.equal(matchesGender({ categories: "Women,Clothing" }, "men"), false);
  assert.equal(matchesGender({ name: "No category" }, "women"), true);
});

test("validates exact prompt boundary and first-request chatId omission", () => {
  assert.equal(querySchema.safeParse({ text: "x".repeat(MAX_BRIEF_LENGTH) }).success, true);
  assert.equal(querySchema.safeParse({ text: "x".repeat(MAX_BRIEF_LENGTH + 1) }).success, false);
  assert.equal(querySchema.safeParse({ text: " " }).success, false);
  assert.equal(querySchema.safeParse({ text: "shirt", chatId: "" }).success, false);
  const request = buildMuseRequest(querySchema.parse({ text: " shirt " }), "https://shop.example", "test", {});
  assert.deepEqual(request.query, { text: `shirt${PRODUCT_INSTRUCTION}` });
  const maximum = buildMuseRequest(querySchema.parse({ text: "x".repeat(MAX_BRIEF_LENGTH) }), "https://shop.example", "test", {});
  assert.equal(maximum.query.text.length, 250);
  assert.equal(maximum.query.text.endsWith(PRODUCT_INSTRUCTION), true);
  assert.deepEqual(request.user, { active_consent_accepted: false });
  assert.deepEqual(request.session, {});
  assert.deepEqual(request.context.page.data, []);
  assert.equal(request.selector.name, "Shopping Muse");
  const followup = buildMuseRequest({ text: "cheaper", chatId: "chat-1" }, "https://shop.example", "test", { userId: "u", sessionId: "s" });
  assert.equal(followup.query.chatId, "chat-1");
  assert.equal(followup.query.text, `cheaper${PRODUCT_INSTRUCTION}`);
  assert.deepEqual(followup.user, { dyid: "u", active_consent_accepted: false });
  assert.deepEqual(followup.session, { dy: "s" });
  const optedIn = buildMuseRequest({ text: "shirt" }, "https://shop.example", "test", { consent: true });
  assert.equal(optedIn.user.active_consent_accepted, true);
});

test("parses current response blocks and preserves product and support metadata", () => {
  const { result } = parseMuseResponse(wrap({
    chatId: "chat-1", blocks: [
      { type: "text", data: "Try these", support: true },
      { type: "markdown", data: { contentType: "table", content: "| Tees | Jeans |\n|---|---|" } },
      { type: "recommendation", data: [{ title: "Casual", slots: [slot] }] },
    ],
  }));
  assert.deepEqual(result.messages, ["Try these"]);
  assert.deepEqual(result.widgets[0].slots[0], slot);
  assert.equal(result.support, true);
});

test("handles legacy widgets and a clarification without products", () => {
  const { result } = parseMuseResponse(wrap({ chatId: "chat-2", assistant: "What budget?", widgets: null }));
  assert.deepEqual(result.messages, ["What budget?"]);
  assert.deepEqual(result.widgets, []);
  const products = parseMuseResponse(wrap({ chatId: "chat-3", widgets: [{ title: "Style", slots: [slot] }] }));
  assert.equal(products.result.widgets[0].slots[0].slotId, "slot-1");
});

test("rejects missing decisions and malformed content rather than returning fake success", () => {
  assert.throws(() => parseMuseResponse({ choices: [] }), /No Shopping Muse variation/);
  assert.throws(() => parseMuseResponse({
    choices: [], warnings: [{ code: "W004", message: "internal error was encountered in campaign" }],
  }), /W004: internal error/);
  assert.throws(() => parseMuseResponse(wrap({ chatId: "x" })), /unsupported/);
  assert.throws(() => parseMuseResponse(wrap({ chatId: "x", blocks: [{ type: "unknown" }] })), /unsupported/);
});

test("sends authenticated live request and reports upstream errors", async () => {
  const originalFetch = globalThis.fetch;
  const originalEnv = { ...process.env };
  process.env.DY_API_KEY = "test-key";
  process.env.DY_REGION = "EU";
  process.env.DY_PAGE_URL = "https://shop.example";
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://dy-api.eu/v2/serve/user/agent");
      assert.equal(new Headers(options?.headers).get("DY-API-Key"), "test-key");
      const body = JSON.parse(String(options?.body));
      assert.equal(body.query.text, `Oasis inspired${PRODUCT_INSTRUCTION}`);
      assert.equal("chatId" in body.query, false);
      return Response.json(wrap({ chatId: "chat-1", blocks: [{ type: "text", data: "What size?" }] }));
    };
    assert.equal((await requestMuse({ text: "Oasis inspired" }, "test", {})).result.chatId, "chat-1");
    globalThis.fetch = async () => new Response("", { status: 429 });
    await assert.rejects(requestMuse({ text: "shirt" }, "test", {}), /Rate limit/);
    globalThis.fetch = async () => Response.json({
      error: { message: "request must contain context page data; test-key" },
    }, { status: 422 });
    await assert.rejects(requestMuse({ text: "shirt" }, "test", {}), (error: unknown) =>
      error instanceof Error && error.message.includes("context page data") &&
      error.message.includes("[REDACTED]") && !error.message.includes("test-key"));
    globalThis.fetch = async () => new Response("not json");
    await assert.rejects(requestMuse({ text: "shirt" }, "test", {}), /invalid JSON/);
    delete process.env.DY_API_KEY;
    await assert.rejects(requestMuse({ text: "shirt" }, "test", {}), /not configured/);
  } finally {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
  }
});
