type PairCard = {
  mbtiType: string;
  /** The character's picture, handed in by the screen. */
  picture: React.ReactNode;
};

type PairCardsProps = {
  mine: PairCard;
  theirs: PairCard;
  /** The words of the seal. */
  seal: string;
};

// An arched playing card, no glow. The room below the type is where the seal comes over it.
const CARD =
  "flex min-w-0 flex-1 flex-col items-center rounded-arch border-4 border-ink bg-card px-3 pt-4 pb-8 text-ink ring-4 ring-primary";

function Card({ who, mbtiType, picture, lean }: PairCard & { who: string; lean: string }) {
  return (
    <div className={`${CARD} ${lean}`}>
      <div className="w-full max-w-28">{picture}</div>
      <p className="font-semibold">{who}</p>
      <p className="font-heading text-h1 font-black">{mbtiType}</p>
    </div>
  );
}

/** Two cards leaning towards each other, with a round seal over their lower edge. */
export function PairCards({ mine, theirs, seal }: PairCardsProps) {
  return (
    <div className="flex flex-col items-center px-2">
      <div className="flex w-full max-w-80 items-end gap-3">
        <Card who="คุณ" lean="rotate-4" {...mine} />
        <Card who="เพื่อน" lean="-rotate-4" {...theirs} />
      </div>
      <p className="relative -mt-5 flex size-28 items-center justify-center rounded-full border-4 border-ink bg-primary p-2 text-center font-heading text-h2 font-black leading-snug text-balance text-primary-content ring-4 ring-base-content">
        {seal}
      </p>
    </div>
  );
}
