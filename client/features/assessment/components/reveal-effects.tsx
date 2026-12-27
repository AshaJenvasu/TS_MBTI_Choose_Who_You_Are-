/**
 * The pieces of the card reveal (DESIGN.md, กาชา reveal). Decoration only: every one is hidden from
 * screen readers and lets taps through. Gold and ivory until the burst, then the house colour too.
 */
import { LINES, RUNES, star, turns } from "./magic-door";

const AT_CARD = "pointer-events-none absolute left-1/2 -translate-1/2";

const range = (count: number) => Array.from({ length: count }, (_, i) => i);

/**
 * The seal on the back of the card. Its six points light up one by one during the build-up, and it
 * stays lit while the card is still to be seen.
 */
export function CardSeal({ lit }: { lit: boolean }) {
  return (
    <svg viewBox="-112 -112 224 224" aria-hidden="true" className="w-full fill-none stroke-primary">
      <g className={lit ? "animate-[reveal-seal_var(--reveal-build-up)_ease-in_both]" : ""}>
        <circle r="104" strokeWidth="3" />
        <circle r="86" strokeWidth="1.5" />
        {turns(24).map((turn, i) => (
          <path
            key={turn}
            d={RUNES[(i * 3) % RUNES.length]}
            transform={`rotate(${turn}) translate(0 -95)`}
            strokeWidth="1.5"
            className="stroke-base-content"
          />
        ))}
      </g>
      <g className={lit ? "animate-[reveal-seal_var(--reveal-build-up)_ease-in_reverse_both]" : ""}>
        {[0, 180].map((turn) => (
          <path key={turn} d="M0-84 72.7 42H-72.7Z" transform={`rotate(${turn})`} strokeWidth="1.5" />
        ))}
      </g>
      {turns(6).map((turn, i) => (
        <g key={turn} transform={`rotate(${turn}) translate(0 -84)`} strokeWidth="2">
          <circle r="7" className="fill-base-200" />
          {lit && (
            <circle
              r="12"
              strokeWidth="4"
              className="fill-base-content animate-[reveal-node_calc(var(--reveal-build-up)*0.12)_ease-out_both]"
              style={{ animationDelay: `calc(var(--reveal-build-up) * ${0.06 + i * 0.11})` }}
            />
          )}
        </g>
      ))}
      <circle r="42" strokeWidth="2" />
      <path d={star(38)} className="fill-primary stroke-none" />
      <path d={star(20)} transform="rotate(45)" className="fill-base-content stroke-none" />
    </svg>
  );
}

/** Around the card while it charges: a circle on the floor closing in, and power rushing in. */
export function BuildUp() {
  return (
    <div data-testid="build-up" aria-hidden="true" className="pointer-events-none absolute inset-0">
      <svg
        viewBox="-190 -190 380 380"
        className={`${AT_CARD} top-1/2 w-[118%] fill-none stroke-primary -z-10 animate-[reveal-floor_var(--reveal-build-up)_linear_both]`}
      >
        <circle r="168" strokeWidth="2" strokeDasharray="3 9" />
        <circle r="186" strokeWidth="1" />
      </svg>
      <svg
        viewBox="-350 -350 700 700"
        className={`${AT_CARD} top-1/2 z-10 w-[219%] stroke-base-content animate-[reveal-gather_var(--reveal-build-up)_ease-in_both]`}
      >
        {LINES.map(({ turn, from, length, width }) => (
          <path
            key={turn}
            d={`M0 ${-from}v${-length}`}
            transform={`rotate(${turn})`}
            strokeWidth={width}
            strokeLinecap="round"
          />
        ))}
      </svg>
    </div>
  );
}

/** The light in the middle of the card: it grows while charging and draws tight in the dark. */
export function CoreLight({ squeezing }: { squeezing: boolean }) {
  return (
    <span aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 flex items-center justify-center">
      <span
        className={`size-56 rounded-full bg-[radial-gradient(circle,var(--color-card)_0%,var(--color-primary)_30%,transparent_70%)] ${
          squeezing
            ? "animate-[reveal-squeeze_var(--reveal-hush)_ease-in_both]"
            : "animate-[reveal-core_var(--reveal-build-up)_ease-in_both]"
        }`}
      />
    </span>
  );
}

const SHARD_TONES = ["bg-base-content", "bg-primary", "bg-(--color-house)"];
const SHARDS = turns(30).map((turn, i) => ({
  turn,
  reach: 180 + ((i * 61) % 180),
  spin: 120 + ((i * 97) % 360),
  tone: SHARD_TONES[i % SHARD_TONES.length],
}));

/** Splinters of gold thrown out by the burst. */
export function Shards() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {SHARDS.map(({ turn, reach, spin, tone }) => (
        <span
          key={turn}
          className={`absolute left-1/2 top-[45%] h-5 w-2.5 ${tone} [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)] animate-[reveal-shard_var(--reveal-turn)_cubic-bezier(0.1,0.7,0.3,1)_both]`}
          style={{ "--turn": `${turn}deg`, "--reach": `${-reach}px`, "--spin": `${spin}deg` } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

/** The second wave, thrown out where the card lands. */
export function LandingRing() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center overflow-hidden">
      <div className="aspect-[2/3] w-2/3 shrink-0 rounded-[50%] border-4 border-(--color-house) animate-[reveal-ring_calc(var(--reveal-celebrate)*0.18)_ease-out_both]" />
    </div>
  );
}

const CONFETTI_TONES = ["bg-(--color-house)", "bg-primary", "bg-base-content"];
// Shares of the celebration: the last piece starts at 0.38 and falls for 0.6, so all have stopped
// before it ends.
const CONFETTI = range(48).map((i) => ({
  left: (i * 137) % 100,
  delay: ((i * 29) % 39) / 100,
  width: 5 + (i % 5),
  height: 10 + ((i * 7) % 9),
  drift: ((i * 53) % 90) - 45,
  spin: 360 + ((i * 101) % 540),
  tone: CONFETTI_TONES[i % CONFETTI_TONES.length],
}));

/** One round of confetti over the page. */
export function Confetti() {
  return (
    <div data-testid="confetti" aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {CONFETTI.map(({ left, delay, width, height, drift, spin, tone }) => (
        <span
          key={`${left}-${delay}`}
          className={`absolute -top-6 ${tone} animate-[reveal-confetti_calc(var(--reveal-celebrate)*0.6)_linear_both]`}
          style={
            {
              left: `${left}%`,
              width,
              height,
              animationDelay: `calc(var(--reveal-celebrate) * ${delay})`,
              "--drift": `${drift}px`,
              "--spin": `${spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Behind the card after the show: rays and a glow that rise once, then stand still. */
export function Afterglow({ rising }: { rising: boolean }) {
  return (
    <div data-testid="afterglow" aria-hidden="true" className="pointer-events-none absolute -inset-x-4 inset-y-0 -z-10">
      <div className="absolute inset-0 opacity-45 bg-[repeating-conic-gradient(from_0deg_at_50%_40%,var(--color-burst)_0deg_3deg,transparent_3deg_15deg)] [mask-image:radial-gradient(circle_at_50%_40%,black_30%,transparent_75%)]" />
      <div
        className={`absolute inset-x-0 top-[10%] aspect-square rounded-full bg-[radial-gradient(circle,var(--color-house)_30%,transparent_70%)] opacity-45 ${
          rising ? "animate-[reveal-halo_calc(var(--reveal-celebrate)*0.3)_ease-out_both]" : ""
        }`}
      />
    </div>
  );
}
