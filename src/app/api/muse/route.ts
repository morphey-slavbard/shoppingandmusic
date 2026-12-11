import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { MuseError, querySchema, requestMuse } from "@/lib/muse";
import { MAX_BRIEF_LENGTH } from "@/lib/shopping-brief";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json({ error: "Only same-origin requests are allowed." }, { status: 403 });
  }
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Request must contain valid JSON." }, { status: 400 });
  }
  const query = querySchema.extend({ consent: z.boolean() }).safeParse(raw);
  if (!query.success) {
    return NextResponse.json({ error: `Enter a brief of 1-${MAX_BRIEF_LENGTH} characters, supply a consent choice and omit chatId for a new conversation. Remaining space is reserved for the product-only instruction.` }, { status: 400 });
  }
  try {
    const store = await cookies();
    if (!query.data.consent) {
      store.delete("muse-user");
      store.delete("muse-session");
    }
    const { result, cookies: dyCookies } = await requestMuse(
      querySchema.parse(query.data), request.headers.get("user-agent") ?? "Local Muse demo",
      {
        ...(query.data.consent ? {
          userId: store.get("muse-user")?.value, sessionId: store.get("muse-session")?.value,
        } : {}),
        consent: query.data.consent,
      },
    );
    const response = NextResponse.json(result);
    for (const cookie of dyCookies) {
      const name = cookie.name === "_dyid" ? "muse-user" : cookie.name === "_dyjsession" ? "muse-session" : undefined;
      if (name && query.data.consent) response.cookies.set(name, cookie.value, {
        httpOnly: true, sameSite: "strict", secure: new URL(request.url).protocol === "https:", path: "/",
      });
    }
    if (!query.data.consent) {
      response.cookies.delete("muse-user");
      response.cookies.delete("muse-session");
    }
    return response;
  } catch (error) {
    if (error instanceof MuseError) {
      console.error("Muse request failed:", error.message);
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Unexpected Muse failure:", error);
    return NextResponse.json({ error: "Unexpected server error. Check the local server logs." }, { status: 500 });
  }
}
