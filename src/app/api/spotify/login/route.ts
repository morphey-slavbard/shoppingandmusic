import { NextResponse } from "next/server";
import { createAuthorization, SpotifyError, STATE_COOKIE, VERIFIER_COOKIE } from "@/lib/spotify";

export async function GET(request: Request) {
  const host = request.headers.get("host");
  try {
    const { url, state, verifier } = createAuthorization();
    const callback = new URL(url.searchParams.get("redirect_uri")!);
    if (host !== callback.host) {
      return NextResponse.json({ error: `Open the app at ${callback.origin} before connecting Spotify.` }, { status: 400 });
    }
    const response = NextResponse.redirect(url);
    const options = { httpOnly: true, sameSite: "lax" as const, path: "/api/spotify", maxAge: 600 };
    response.cookies.set(STATE_COOKIE, state, options);
    response.cookies.set(VERIFIER_COOKIE, verifier, options);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (error) {
    if (error instanceof SpotifyError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("Unexpected Spotify login error.");
    return NextResponse.json({ error: "Unable to start Spotify login. Check local server configuration." }, { status: 500 });
  }
}
