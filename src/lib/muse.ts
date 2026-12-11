import { z } from "zod";
import { buildProductBrief, MAX_BRIEF_LENGTH } from "./shopping-brief.ts";

export const querySchema = z.object({
  text: z.string().trim().min(1).max(MAX_BRIEF_LENGTH),
  chatId: z.string().min(1).max(4096).optional(),
});

const widgetSchema = z.object({
  title: z.string(),
  slots: z.array(z.object({
    sku: z.string(),
    slotId: z.string(),
    productData: z.record(z.string(), z.unknown()),
  })),
});

const blockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), data: z.string(), support: z.boolean().optional() }),
  z.object({ type: z.literal("markdown"), data: z.object({ contentType: z.string().optional(), content: z.string() }), support: z.boolean().optional() }),
  z.object({ type: z.literal("recommendation"), data: z.array(widgetSchema), support: z.boolean().optional() }),
  z.object({ type: z.literal("redirect"), data: z.object({ url: z.string() }), support: z.boolean().optional() }),
]);

const dataSchema = z.object({
  chatId: z.string().min(1),
  status: z.string().optional(),
  blocks: z.array(blockSchema).optional(),
  assistant: z.string().optional(),
  widgets: z.array(widgetSchema).nullable().optional(),
  support: z.boolean().optional(),
}).refine((data) => data.blocks !== undefined || data.assistant !== undefined || data.widgets !== undefined, {
  message: "Missing Muse response content",
});

const responseSchema = z.object({
  choices: z.array(z.object({
    variations: z.array(z.object({
      payload: z.object({ type: z.string(), data: z.unknown() }),
    })),
  })),
  warnings: z.array(z.object({ code: z.string(), message: z.string() })).optional(),
  cookies: z.array(z.object({ name: z.string(), value: z.string() })).optional(),
});

export type MuseResult = {
  chatId: string;
  messages: string[];
  widgets: z.infer<typeof widgetSchema>[];
  support: boolean;
  warnings: string[];
};

export class MuseError extends Error {
  public status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function parseMuseResponse(raw: unknown) {
  const response = responseSchema.safeParse(raw);
  if (!response.success) throw new MuseError("DY returned an unexpected response structure.", 502);
  const payload = response.data.choices.flatMap((choice) => choice.variations)
    .find((variation) => variation.payload.type === "SHOPPING_MUSE")?.payload;
  if (!payload) {
    const warnings = (response.data.warnings ?? []).map((warning) => `${warning.code}: ${warning.message}`).join("; ");
    throw new MuseError(`No Shopping Muse variation returned. Check campaign targeting and activation.${warnings ? ` DY: ${warnings}` : ""}`, 502);
  }
  const parsed = dataSchema.safeParse(payload.data);
  if (!parsed.success) throw new MuseError("DY returned unsupported Shopping Muse content.", 502);
  const data = parsed.data;
  const messages = data.assistant ? [data.assistant] : [];
  const widgets = [...(data.widgets ?? [])];
  let support = data.support ?? false;
  for (const block of data.blocks ?? []) {
    support ||= block.support ?? false;
    if (block.type === "text") messages.push(block.data);
    // Table blocks repeat the product list as text, so only prose is kept.
    if (block.type === "markdown" && block.data.contentType !== "table") messages.push(block.data.content);
    if (block.type === "recommendation") widgets.push(...block.data);
    if (block.type === "redirect") messages.push(`Muse suggested a redirect: ${block.data.url}`);
  }
  const result: MuseResult = {
    chatId: data.chatId, messages, widgets, support,
    warnings: (response.data.warnings ?? []).map((warning) => `${warning.code}: ${warning.message}`),
  };
  return { result, cookies: response.data.cookies ?? [] };
}

export function buildMuseRequest(
  query: z.infer<typeof querySchema>,
  pageUrl: string,
  userAgent: string,
  identity: { userId?: string; sessionId?: string; consent?: boolean },
) {
  return {
    user: {
      ...(identity.userId ? { dyid: identity.userId } : {}),
      active_consent_accepted: identity.consent === true,
    },
    session: identity.sessionId ? { dy: identity.sessionId } : {},
    query: { ...query, text: buildProductBrief(query.text) },
    context: { page: { type: "HOMEPAGE", location: pageUrl, data: [] }, device: { userAgent }, channel: "WEB" },
    selector: { name: "Shopping Muse" },
    commerce: { cart_id: "local-demo-no-cart" },
  };
}

export async function requestMuse(
  query: z.infer<typeof querySchema>,
  userAgent: string,
  identity: { userId?: string; sessionId?: string; consent?: boolean },
) {
  const { DY_API_KEY: key, DY_REGION: region, DY_PAGE_URL: pageUrl } = process.env;
  if (!key || !pageUrl || !region) {
    throw new MuseError("Shopping Muse is not configured. Set DY_API_KEY, DY_REGION and DY_PAGE_URL in .env.local, then restart the app.", 503);
  }
  if (region !== "EU" && region !== "US") throw new MuseError("DY_REGION must be EU or US.", 503);
  if (!URL.canParse(pageUrl) || !["http:", "https:"].includes(new URL(pageUrl).protocol)) {
    throw new MuseError("DY_PAGE_URL must be an HTTP(S) page URL matching your campaign.", 503);
  }
  let response: Response;
  try {
    response = await fetch(`https://${region === "EU" ? "dy-api.eu" : "dy-api.com"}/v2/serve/user/agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "DY-API-Key": key },
      body: JSON.stringify(buildMuseRequest(query, pageUrl, userAgent, identity)),
      cache: "no-store",
      signal: AbortSignal.timeout(45000),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new MuseError("Shopping Muse timed out. Please try again.", 504);
    throw new MuseError("Could not reach Shopping Muse. Check your network and DY region.", 502);
  }
  if (!response.ok) {
    const body = await response.text();
    let detail = "";
    if (body) {
      let raw: unknown;
      try {
        raw = JSON.parse(body);
      } catch {
        detail = "DY returned non-JSON error content.";
      }
      const parsed = z.union([
        z.object({ message: z.string() }),
        z.object({ error: z.object({ message: z.string() }) }),
      ]).safeParse(raw);
      if (parsed.success) {
        const message = "message" in parsed.data ? parsed.data.message : parsed.data.error.message;
        detail = message.replaceAll(key, "[REDACTED]").slice(0, 500);
      }
    }
    throw new MuseError(`Shopping Muse returned HTTP ${response.status}. ${
      response.status === 429 ? "Rate limit reached; wait before retrying." :
      response.status === 401 || response.status === 403 ? "Check your server-side API key and permissions." :
      "Check your DY configuration and request requirements."
    }${detail ? ` DY: ${detail}` : ""}`, 502);
  }
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new MuseError("Shopping Muse returned invalid JSON.", 502);
  }
  return parseMuseResponse(raw);
}
