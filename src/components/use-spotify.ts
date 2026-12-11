"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SpotifyTrack } from "@/lib/spotify";

const callbackErrors: Record<string, string> = {
  invalid_state: "Spotify login could not be verified or expired. Please try again.",
  denied: "You declined Spotify access. You can connect whenever you're ready.",
  authorization: "Spotify authorisation failed. Please try again.",
  missing_code: "Spotify did not return an authorisation code. Please try again.",
  credentials: "Spotify rejected the app credentials. Check the client ID and secret in .env.local.",
  exchange: "Could not complete Spotify login. Check credentials, redirect URI and your network.",
  certificate: "The server could not verify Spotify's certificate chain. Restart with npm run dev, then reconnect.",
};

export type SpotifyStatus = "loading" | "connected" | "disconnected";

export function useSpotify() {
  const [tracks, setTracks] = useState<SpotifyTrack[]>([]);
  const [status, setStatus] = useState<SpotifyStatus>("loading");
  const [error, setError] = useState("");
  const callbackErrorRef = useRef<string | null | undefined>(undefined);

  const load = useCallback((signal?: AbortSignal, callbackError?: string) =>
    fetch("/api/spotify/tracks", { cache: "no-store", signal })
      .then(async (response) => {
        const data: { connected?: boolean; tracks?: SpotifyTrack[]; error?: string } = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Spotify request failed.");
        if (signal?.aborted) return;
        setTracks(data.tracks ?? []);
        setStatus(data.connected ? "connected" : "disconnected");
        if (callbackError) setError(callbackErrors[callbackError] ?? "Spotify login failed. Please try again.");
        else if (data.error) setError(data.error);
      })
      .catch((error: unknown) => {
        if (signal?.aborted) return;
        setTracks([]);
        setStatus("disconnected");
        setError(error instanceof Error ? error.message : "Could not load Spotify tracks.");
      }), []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (callbackErrorRef.current === undefined) callbackErrorRef.current = params.get("spotify_error");
    const callbackError = callbackErrorRef.current;
    if (callbackError) {
      params.delete("spotify_error");
      const query = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    }
    const controller = new AbortController();
    void load(controller.signal, callbackError ?? undefined);
    return () => controller.abort();
  }, [load]);

  const refresh = useCallback(() => {
    setStatus("loading");
    setError("");
    void load();
  }, [load]);

  const disconnect = useCallback(async () => {
    setError("");
    try {
      const response = await fetch("/api/spotify/disconnect", { method: "POST" });
      if (!response.ok) throw new Error("Could not disconnect Spotify. Please try again.");
      setTracks([]);
      setStatus("disconnected");
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not disconnect Spotify.");
    }
  }, []);

  return { tracks, status, error, refresh, disconnect };
}
