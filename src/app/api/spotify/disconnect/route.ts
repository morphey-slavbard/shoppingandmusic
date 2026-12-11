import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { deleteSession, SESSION_COOKIE, STATE_COOKIE, VERIFIER_COOKIE } from "@/lib/spotify";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json({ error: "Only same-origin requests are allowed." }, { status: 403 });
  }
  const store = await cookies();
  deleteSession(store.get(SESSION_COOKIE)?.value);
  const response = NextResponse.json({ connected: false }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  for (const name of [STATE_COOKIE, VERIFIER_COOKIE]) {
    response.cookies.set(name, "", { path: "/api/spotify", maxAge: 0 });
  }
  return response;
}
