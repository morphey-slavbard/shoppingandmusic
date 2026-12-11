import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  createSession, deleteSession, exchangeCode, SESSION_COOKIE, spotifyConfig,
  SpotifyError, STATE_COOKIE, validState, VERIFIER_COOKIE,
} from "@/lib/spotify";

export async function GET(request: Request) {
  const store = await cookies();
  let destination: URL;
  try {
    destination = new URL("/", spotifyConfig().redirectUri);
  } catch (error) {
    return NextResponse.json({ error: error instanceof SpotifyError ? error.message : "Spotify configuration failed." }, { status: 503 });
  }
  const params = new URL(request.url).searchParams;
  let sessionId: string | undefined;
  let expiresIn = 0;
  const verifier = store.get(VERIFIER_COOKIE)?.value;
  if (!validState(params.get("state"), store.get(STATE_COOKIE)?.value) || !verifier) {
    destination.searchParams.set("spotify_error", "invalid_state");
  } else if (params.has("error")) {
    destination.searchParams.set("spotify_error", params.get("error") === "access_denied" ? "denied" : "authorization");
  } else if (!params.get("code")) {
    destination.searchParams.set("spotify_error", "missing_code");
  } else {
    try {
      const token = await exchangeCode(params.get("code")!, verifier);
      deleteSession(store.get(SESSION_COOKIE)?.value);
      sessionId = createSession(token.access_token, token.expires_in);
      expiresIn = token.expires_in;
    } catch (error) {
      console.error("Spotify code exchange failed:", error instanceof SpotifyError ? error.message : "Unexpected error.");
      destination.searchParams.set("spotify_error",
        error instanceof SpotifyError && error.code === "certificate" ? "certificate" :
        error instanceof SpotifyError && error.status === 401 ? "credentials" : "exchange");
    }
  }
  const response = NextResponse.redirect(destination);
  for (const name of [STATE_COOKIE, VERIFIER_COOKIE]) {
    response.cookies.set(name, "", { path: "/api/spotify", maxAge: 0 });
  }
  if (sessionId) response.cookies.set(SESSION_COOKIE, sessionId, {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: expiresIn,
  });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}
