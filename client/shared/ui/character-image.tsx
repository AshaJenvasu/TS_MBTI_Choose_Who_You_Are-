"use client";

import { useRef, useState } from "react";

type CharacterImageProps = {
  name: string;
  src: string;
  onSettled?: () => void;
};

// Window of the card: arch top, ink border, 3:4 (DESIGN.md, "รูปตัวละคร").
const WINDOW =
  "relative aspect-3/4 w-full overflow-hidden rounded-[999px_999px_10px_10px] border-4 border-ink bg-[var(--color-house,var(--color-base-200))]";

/**
 * The picture, or a stand-in while there is none: the stand-in shows until the real picture has
 * loaded (and stays if it fails to load).
 */
export function CharacterImage({ name, src, onSettled }: CharacterImageProps) {
  const [loaded, setLoaded] = useState(false);
  const settled = useRef(false);
  const settle = () => {
    if (settled.current) return;
    settled.current = true;
    onSettled?.();
  };

  return (
    <div className={WINDOW}>
      {!loaded && (
        <div
          role="img"
          aria-label={`รูปสำรองของ ${name}`}
          className="absolute inset-0 flex items-end justify-center bg-[repeating-conic-gradient(from_0deg_at_50%_52%,var(--color-burst,var(--color-primary))_0deg_4deg,transparent_4deg_14deg)]"
        >
          <svg viewBox="0 0 200 220" aria-hidden="true" className="w-3/4 fill-ink">
            <circle cx="100" cy="80" r="46" />
            <path d="M20 220c0-52 36-82 80-82s80 30 80 82z" />
          </svg>
        </div>
      )}
      {src && (
        // A plain img on purpose: the path is used as given, and the file may fail to load.
        <img
          src={src}
          alt={`ตัวละคร ${name}`}
          onLoad={() => {
            setLoaded(true);
            settle();
          }}
          onError={() => {
            setLoaded(false);
            settle();
          }}
          className={loaded ? "absolute inset-0 size-full object-cover" : "hidden"}
        />
      )}
    </div>
  );
}
