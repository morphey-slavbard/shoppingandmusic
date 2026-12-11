import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";

export const SESSION_COOKIE = "spotify-demo-session";
export const STATE_COOKIE = "spotify-demo-state";
export const VERIFIER_COOKIE = "spotify-demo-verifier";

export class SpotifyError extends Error {
  public status: number;
  public code?: "certificate";

  constructor(message: string, status: number, code?: "certificate") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function spotifyConfig() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  const redirectUri = process.env.SPOTIFY_REDIRECT_URI;
  if (!clientId || !clientSecret || !redirectUri) {
    throw new SpotifyError("Add SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and SPOTIFY_REDIRECT_URI to .env.local, then restart the app. Never paste your secret into chat.", 503);
  }
  if (!URL.canParse(redirectUri)) throw new SpotifyError("SPOTIFY_REDIRECT_URI must be a valid loopback callback URL.", 503);
  const url = new URL(redirectUri);
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port ||
      url.pathname !== "/api/spotify/callback" || url.search || url.hash || url.username || url.password) {
    throw new SpotifyError("For this local demo, use http://127.0.0.1:3000/api/spotify/callback and open the app at the same host and port.", 503);
  }
  return { clientId, clientSecret, redirectUri };
}

export function createAuthorization() {
  const config = spotifyConfig();
  const state = randomBytes(32).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const url = new URL("https://accounts.spotify.com/authorize");
  url.search = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: config.redirectUri,
    scope: "user-top-read",
    state,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  }).toString();
  return { url, state, verifier };
}

export function validState(actual: string | null, expected: string | undefined) {
  if (!actual || !expected) return false;
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

const tokenSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string().refine((value) => value.toLowerCase() === "bearer"),
  expires_in: z.number().int().positive().max(86400),
  scope: z.string().refine((value) => value.split(" ").includes("user-top-read")),
});

async function spotifyFetch(url: string, options: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, { ...options, cache: "no-store", signal: AbortSignal.timeout(15000) });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") throw new SpotifyError("Spotify timed out. Please try again.", 504);
    const cause = error instanceof Error ? error.cause : undefined;
    if (cause && typeof cause === "object" && "code" in cause &&
        ["SELF_SIGNED_CERT_IN_CHAIN", "DEPTH_ZERO_SELF_SIGNED_CERT", "UNABLE_TO_GET_ISSUER_CERT_LOCALLY", "UNABLE_TO_VERIFY_LEAF_SIGNATURE"].includes(String(cause.code))) {
      throw new SpotifyError("Node could not verify Spotify's certificate chain. Restart using npm run dev to load trusted system certificates; do not disable TLS verification.", 502, "certificate");
    }
    throw new SpotifyError("Could not reach Spotify. Check your network and try again.", 502);
  }
  if (!response.ok) {
    if (response.status === 401) throw new SpotifyError("Spotify authorisation expired or was rejected. Reconnect your account.", 401);
    if (response.status === 403) throw new SpotifyError("Spotify denied access. Check Premium eligibility, your app's user allowlist and the user-top-read scope.", 403);
    if (response.status === 429) throw new SpotifyError("Spotify rate limit reached. Wait before trying again.", 429);
    throw new SpotifyError(`Spotify returned HTTP ${response.status}. Check app credentials, callback settings and account access.`, 502);
  }
  try {
    const raw: unknown = await response.json();
    return raw;
  } catch {
    throw new SpotifyError("Spotify returned invalid JSON.", 502);
  }
}

export async function exchangeCode(code: string, verifier: string) {
  const config = spotifyConfig();
  const raw = await spotifyFetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code", code,
      redirect_uri: config.redirectUri, code_verifier: verifier,
    }),
  });
  const parsed = tokenSchema.safeParse(raw);
  if (!parsed.success) throw new SpotifyError("Spotify returned an unsupported token response or did not grant user-top-read. Reconnect your account.", 502);
  return parsed.data;
}

type Session = { accessToken: string; expiresAt: number };

declare global {
  var spotifyDemoSessions: Map<string, Session> | undefined;
}

function sessions() {
  return globalThis.spotifyDemoSessions ??= new Map<string, Session>();
}

export function createSession(accessToken: string, expiresIn: number) {
  const id = randomBytes(32).toString("base64url");
  sessions().set(id, { accessToken, expiresAt: Date.now() + expiresIn * 1000 });
  setTimeout(() => sessions().delete(id), expiresIn * 1000).unref();
  return id;
}

export function deleteSession(id: string | undefined) {
  if (id) sessions().delete(id);
}

export function getSession(id: string | undefined) {
  if (!id) return undefined;
  const session = sessions().get(id);
  if (session && session.expiresAt > Date.now()) return session;
  sessions().delete(id);
  return undefined;
}

const spotifyLink = z.string().url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && url.hostname === "open.spotify.com";
});
const trackSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  artists: z.array(z.object({ name: z.string() })),
  album: z.object({
    name: z.string(),
    images: z.array(z.object({ url: z.string().url().refine((value) => new URL(value).protocol === "https:") })),
  }),
  external_urls: z.object({ spotify: spotifyLink }),
});

export type SpotifyTrack = {
  id: string;
  name: string;
  artists: string[];
  album: string;
  image?: string;
  url: string;
};

export async function topTracks(accessToken: string): Promise<SpotifyTrack[]> {
  const raw = await spotifyFetch("https://api.spotify.com/v1/me/top/tracks?time_range=medium_term&limit=10", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const parsed = z.object({ items: z.array(trackSchema).max(10) }).safeParse(raw);
  if (!parsed.success) throw new SpotifyError("Spotify returned an unexpected top-tracks response.", 502);
  return parsed.data.items.map((track) => ({
    id: track.id, name: track.name,
    artists: track.artists.map((artist) => artist.name),
    album: track.album.name,
    image: track.album.images[0]?.url,
    url: track.external_urls.spotify,
  }));
}
