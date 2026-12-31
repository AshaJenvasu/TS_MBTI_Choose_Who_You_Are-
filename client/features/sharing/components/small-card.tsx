type SmallCardProps = {
  mbtiType: string;
  house: string;
  /** The character's picture, handed in by whoever owns it. */
  picture: React.ReactNode;
};

// A row on a low screen, an arched playing card standing up on a tall one. No glow.
const CARD =
  "flex items-center gap-4 rounded-box border-4 border-ink bg-card p-3 text-ink tall:mx-auto tall:w-55 tall:flex-col tall:gap-2 tall:rounded-arch tall:pt-4 tall:text-center tall:ring-4 tall:ring-primary";

/** The small card of the invite sheet and of the shared page (DESIGN.md, "บัตรเชิญแชร์"). */
export function SmallCard({ mbtiType, house, picture }: SmallCardProps) {
  return (
    <div className={CARD}>
      <div className="w-20 shrink-0 tall:w-35">{picture}</div>
      <div className="flex flex-col items-start gap-1 tall:items-center">
        <p className="font-heading text-h1 font-black tall:text-display">{mbtiType}</p>
        <p className="rounded-field bg-ink px-3 font-heading font-bold text-primary">{`บ้าน ${house}`}</p>
      </div>
    </div>
  );
}
