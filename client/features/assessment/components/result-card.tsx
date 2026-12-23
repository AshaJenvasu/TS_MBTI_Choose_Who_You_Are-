import type { NameState } from "@/features/assessment/hooks/reveal-phase";
import type { GetResultResponse } from "@/features/assessment/schemas/get-result.schema";
import { CharacterImage } from "./character-image";

type ResultCardProps = Pick<GetResultResponse, "mbtiType" | "character" | "house"> & {
  onImageSettled?: () => void;
  nameStamp?: NameState;
  /** Decoration laid over the picture window only, so it can never cover the text under it. */
  overPicture?: React.ReactNode;
};

// The letters are there in every state, so the name has its space before it lands.
const LETTER: Record<NameState, string> = {
  hidden: "inline-block opacity-0",
  stamping: "inline-block animate-[reveal-stamp_var(--reveal-stamp-land)_ease-out_both]",
  shown: "inline-block",
};

// Letters in their own boxes are not kerned. These are the only pairs of the 16 types that the
// heading font pulls together (by 0.06em), so the split name sits where the plain word did.
const KERNED = new Set(["TJ", "FJ"]);

export const CARD_FRAME = "mx-[4px] rounded-arch border-[5px] border-ink ring-4 ring-primary shadow-glow";

/** The result card of DESIGN.md: picture, type, house, tagline, body. */
export function ResultCard({
  mbtiType,
  character,
  house,
  onImageSettled,
  nameStamp = "shown",
  overPicture,
}: ResultCardProps) {
  return (
    <article
      className={`${CARD_FRAME} relative flex flex-col items-center gap-2 bg-card px-3.5 pt-3.5 pb-5 text-center text-ink`}
    >
      <CharacterImage name={character.name} src={character.imageUrl} onSettled={onImageSettled} />
      {overPicture && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3.5 top-3.5 flex aspect-3/4 items-center justify-center overflow-hidden"
        >
          {overPicture}
        </div>
      )}
      {/* The label is what gets read, once; the letters are only for the eye. */}
      <h1 aria-label={mbtiType} data-name={nameStamp} className="font-heading text-type font-black tracking-wide">
        {[...mbtiType].map((letter, place) => (
          <span
            // The letters of one type never move among themselves, and a letter can repeat.
            key={`${place}-${letter}`}
            data-letter=""
            aria-hidden="true"
            className={`${LETTER[nameStamp]} ${KERNED.has(mbtiType.slice(place - 1, place + 1)) ? "-ml-[0.06em]" : ""}`}
            style={nameStamp === "stamping" ? { animationDelay: `calc(var(--reveal-stamp-step) * ${place})` } : undefined}
          >
            {letter}
          </span>
        ))}
      </h1>
      <p className="rounded-field bg-ink px-5 py-1 font-heading text-h2 font-bold text-primary">{`บ้าน ${house}`}</p>
      <p className="font-heading text-h2 font-bold">{character.tagline}</p>
      <p className="text-small">{character.body}</p>
    </article>
  );
}
