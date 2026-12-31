import type { NameState } from "@/features/assessment/hooks/reveal-phase";
import type { GetResultResponse } from "@/features/assessment/schemas/get-result.schema";
import { CharacterImage } from "@/shared/ui/character-image";

type ResultCardProps = Pick<GetResultResponse, "mbtiType" | "character" | "house"> & {
  onImageSettled?: () => void;
  nameStamp?: NameState;
};

// The letters are there in every state, so the name has its space before it lands.
const LETTER: Record<NameState, string> = {
  hidden: "inline-block opacity-0",
  stamping: "inline-block animate-[reveal-stamp_var(--reveal-stamp-land)_ease-out_both]",
  shown: "inline-block",
};

// The house and the tagline come in after the last letter of the name is on its way down.
const FOLLOW: Record<NameState, string> = {
  hidden: "opacity-0",
  stamping: "animate-[reveal-follow_var(--reveal-stamp-land)_ease-out_both]",
  shown: "",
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
}: ResultCardProps) {
  const after =
    nameStamp === "stamping"
      ? { animationDelay: `calc(var(--reveal-stamp-delay) + var(--reveal-stamp-step) * ${mbtiType.length})` }
      : undefined;
  return (
    <article
      className={`${CARD_FRAME} relative flex flex-col items-center gap-2 bg-card px-3.5 pt-3.5 pb-5 text-center text-ink`}
    >
      <CharacterImage name={character.name} src={character.imageUrl} onSettled={onImageSettled} />
      {/* The label is what gets read, once; the letters are only for the eye. */}
      <h1 aria-label={mbtiType} data-name={nameStamp} className="font-heading text-type font-black tracking-wide">
        {[...mbtiType].map((letter, place) => (
          <span
            // The letters of one type never move among themselves, and a letter can repeat.
            key={`${place}-${letter}`}
            data-letter=""
            aria-hidden="true"
            className={`${LETTER[nameStamp]} ${KERNED.has(mbtiType.slice(place - 1, place + 1)) ? "-ml-[0.06em]" : ""}`}
            style={nameStamp === "stamping" ? { animationDelay: `calc(var(--reveal-stamp-delay) + var(--reveal-stamp-step) * ${place})` } : undefined}
          >
            {letter}
          </span>
        ))}
      </h1>
      <p className={`rounded-field bg-ink px-5 py-1 font-heading text-h2 font-bold text-primary ${FOLLOW[nameStamp]}`} style={after}>{`บ้าน ${house}`}</p>
      <p className={`font-heading text-h2 font-bold ${FOLLOW[nameStamp]}`} style={after}>{character.tagline}</p>
      <p className="text-small">{character.body}</p>
    </article>
  );
}
