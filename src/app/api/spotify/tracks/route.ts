import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { deleteSession, getSession, SESSION_COOKIE, spotifyConfig, SpotifyError, topTracks } from "@/lib/spotify";

export async function GET() {
  const store = await cookies();
  try {
    spotifyConfig();
    const id = store.get(SESSION_COOKIE)?.value;
    const session = getSession(id);
    if (!session) {
      return NextResponse.json({
        connected: false,
        ...(id ? { error: "Your local Spotify session expired or the server restarted. Reconnect your account." } : {}),
      }, { headers: { "Cache-Control": "no-store" } });
    }
    try {
      const tracks = await topTracks(session.accessToken);
      return NextResponse.json({ connected: true, tracks }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) {
      if (error instanceof SpotifyError && error.status === 401) {
        deleteSession(id);
        store.delete(SESSION_COOKIE);
      }
      throw error;
    }
  } catch (error) {
    const message = error instanceof SpotifyError ? error.message : "Unexpected Spotify error. Check the local server.";
    console.error("Spotify tracks request failed:", message);
    return NextResponse.json({ error: message }, {
      status: error instanceof SpotifyError ? error.status : 500,
      headers: { "Cache-Control": "no-store" },
    });
  }
}
