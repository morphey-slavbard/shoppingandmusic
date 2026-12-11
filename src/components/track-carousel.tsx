"use client";

import Image from "next/image";
import type { SpotifyTrack } from "@/lib/spotify";

export function TrackCarousel({ tracks }: { tracks: SpotifyTrack[] }) {
  const loop = [...tracks, ...tracks];
  return (
    <div className="carousel" aria-label="Your top tracks">
      <ul className="carousel-track" style={{ animationDuration: `${Math.max(tracks.length, 4) * 5}s` }}>
        {loop.map((track, index) => {
          const duplicate = index >= tracks.length;
          return (
            <li key={`${track.id}-${index}`} className="track-card" aria-hidden={duplicate || undefined}>
              <a href={track.url} target="_blank" rel="noreferrer" tabIndex={duplicate ? -1 : undefined}
                aria-label={`${track.name} by ${track.artists.join(", ")}, open in Spotify`}>
                <div className="track-art">
                  {track.image
                    ? <Image unoptimized src={track.image} alt={`Album cover: ${track.album}`} width={240} height={240} loading={duplicate ? "lazy" : "eager"} />
                    : <span className="track-art-placeholder" />}
                  <span className="track-rank">#{(index % tracks.length) + 1}</span>
                </div>
                <div className="track-meta">
                  <strong title={track.name}>{track.name}</strong>
                  <span title={track.artists.join(", ")}>{track.artists.join(", ")}</span>
                  <em>Open in Spotify ↗</em>
                </div>
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function CarouselSkeleton() {
  return (
    <div className="carousel" aria-hidden>
      <ul className="carousel-track paused">
        {Array.from({ length: 8 }, (_, index) => <li key={index} className="track-card skeleton-card"><div className="track-art shimmer" /><div className="track-meta"><span className="shimmer line" /><span className="shimmer line short" /></div></li>)}
      </ul>
    </div>
  );
}
