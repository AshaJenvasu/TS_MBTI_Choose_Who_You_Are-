import type { DoorPhase } from "@/features/assessment/hooks/door-phase";

// Drawn in a 320 x 440 box. The seal hangs at (160, 235), and everything turns, bursts and zooms
// around that point. Gold and ivory only: no house is known yet.
const BOX = "0 0 320 440";
const AT_SEAL = "absolute left-1/2 top-[53.4%] -translate-1/2";
const LAYER = "absolute inset-0 size-full";

const arch = (side: number, bottom: number) =>
  `M${side} ${bottom}V160A${160 - side} ${160 - side} 0 0 1 ${320 - side} 160V${bottom}Z`;
const DOORWAY = arch(28, 424);

/** A four-pointed star around (0, 0). */
export const star = (size: number) => {
  const waist = size * 0.17;
  return `M0 ${-size}L${waist} ${-waist} ${size} 0 ${waist} ${waist} 0 ${size} ${-waist} ${waist} ${-size} 0 ${-waist} ${-waist}Z`;
};

export const turns = (count: number) => Array.from({ length: count }, (_, i) => (i * 360) / count);

export const RUNES = ["M0-6V6M-4-2 4 2", "M-4-6 0 6 4-6", "M-4 6V-6L4 6V-6", "M0-6V6M0-6 4 0 0 1", "M0-6 4 0 0 6-4 0Z"];

export const LINES = turns(36).map((turn, i) => ({
  turn: turn + ((i * 7) % 5),
  from: 105 + ((i * 37) % 60),
  length: 70 + ((i * 53) % 60),
  width: 1.2 + (i % 3) * 0.8,
}));

const SHARDS = turns(16).map((turn, i) => ({ turn, reach: 150 + ((i * 61) % 140), spin: 120 + ((i * 97) % 240) }));

// Around the door, not behind it: near the edges of a phone screen.
const SPARKS = [
  "left-[8%] top-[17%]",
  "left-[22%] top-[6%] [animation-delay:-2.5s]",
  "left-[56%] top-[4%] [animation-delay:-1.9s]",
  "left-[93%] top-[21%] [animation-delay:-1.2s]",
  "left-[2%] top-[42%] [animation-delay:-0.8s]",
  "left-[97%] top-[55%] [animation-delay:-2.1s]",
  "left-[3%] top-[70%] [animation-delay:-0.4s]",
  "left-[96%] top-[80%] [animation-delay:-1.6s]",
  "left-[14%] top-[88%] [animation-delay:-2.8s]",
  "left-[84%] top-[87%] [animation-delay:-1s]",
];

/** One leaf, hung on the left. The right one is the same leaf in a mirror. */
function Leaf({ playing, className }: { playing: boolean; className: string }) {
  return (
    <div className={`absolute inset-y-0 w-1/2 ${className}`}>
      <svg
        viewBox="0 0 160 440"
        className={`size-full origin-[17.5%_50%] fill-none stroke-line stroke-2 ${
          playing ? "animate-[door-leaf_var(--door-ms)_ease-in-out_both]" : ""
        }`}
      >
        <path d={DOORWAY} className="fill-base-200 stroke-primary stroke-3" />
        <path d={`${arch(42, 410)}M42 130H160M42 340H160`} />
        {[130, 340].flatMap((y) =>
          [58, 96].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" className="fill-primary stroke-none" />),
        )}
        {[90, 376].map((y) => (
          <path key={y} d={star(18)} transform={`translate(100 ${y})`} className="stroke-primary stroke-[1.5]" />
        ))}
        <path d="M159 28V424" className="stroke-primary" />
      </svg>
    </div>
  );
}

function Frame() {
  return (
    <svg viewBox={BOX} className={`${LAYER} stroke-base-100 stroke-3`}>
      <path d={arch(8, 432) + DOORWAY} fillRule="evenodd" className="fill-base-300 stroke-primary" />
      {[-75, -60, -45, -30, -15, 15, 30, 45, 60, 75].map((turn) => (
        <path key={turn} d="M0-134V-150" transform={`translate(160 160) rotate(${turn})`} />
      ))}
      {[205, 301, 349, 397].map((y) => (
        <path key={y} d={`M10 ${y}H26M294 ${y}H310`} />
      ))}
      <path d={star(15)} transform="translate(160 18)" className="fill-primary stroke-none" />
      <path d="M18 238l8 16-8 22-8-22zM302 238l8 16-8 22-8-22z" className="fill-base-content stroke-primary stroke-2" />
    </svg>
  );
}

function Seal({ playing }: { playing: boolean }) {
  return (
    <div className={`${AT_SEAL} aspect-square w-[68%] ${playing ? "animate-[door-seal_var(--door-ms)_linear_both]" : ""}`}>
      <div className="absolute inset-[2%] rounded-full bg-base-100 opacity-90" />
      <svg
        viewBox="-109 -109 218 218"
        className={`${LAYER} fill-none stroke-primary motion-safe:animate-[door-spin_24s_linear_infinite]`}
      >
        <circle r="104" className="stroke-3" />
        <circle r="86" className="stroke-[1.5]" />
        {turns(20).map((turn, i) => (
          <path
            key={turn}
            d={RUNES[(i * 3) % RUNES.length]}
            transform={`rotate(${turn}) translate(0 -95)`}
            className="stroke-base-content stroke-[1.5]"
          />
        ))}
      </svg>
      <svg
        viewBox="-109 -109 218 218"
        className={`${LAYER} fill-none stroke-primary stroke-[1.5] motion-safe:animate-[door-spin_16s_linear_infinite_reverse]`}
      >
        {[0, 180].map((turn) => (
          <path key={turn} d="M0-84 72.7 42H-72.7Z" transform={`rotate(${turn})`} />
        ))}
        {turns(6).map((turn, i) => (
          <g key={turn} transform={`rotate(${turn}) translate(0 -84)`} className="stroke-2">
            <circle r="7" className="fill-base-200" />
            {playing && (
              <circle
                r="11"
                className="fill-base-content stroke-4 animate-[door-node_calc(var(--door-ms)*0.1)_ease-out_both]"
                style={{ animationDelay: `calc(var(--door-ms) * ${0.03 + i * 0.048})` }}
              />
            )}
          </g>
        ))}
      </svg>
      <svg viewBox="-109 -109 218 218" className={`${LAYER} stroke-primary stroke-2`}>
        <circle r="42" className="fill-base-200" />
        <path d={star(34)} className="fill-base-content" />
        <path d={star(18)} transform="rotate(45)" className="fill-primary stroke-none" />
      </svg>
    </div>
  );
}

/** What waits behind the doors: light, and the arches of the hall going away from the reader. */
function HallArches({ className, testId }: { className: string; testId?: string }) {
  return (
    <svg data-testid={testId} viewBox={BOX} className={`${LAYER} fill-none stroke-3 ${className}`}>
      {[0.14, 0.24, 0.38, 0.58, 0.83].map((size) => (
        <path key={size} d={DOORWAY} transform={`translate(160 235) scale(${size}) translate(-160 -235)`} />
      ))}
    </svg>
  );
}

function Streaks({ className }: { className: string }) {
  return (
    <svg viewBox="-350 -350 700 700" className={`${AT_SEAL} w-[219%] stroke-base-content ${className}`}>
      {LINES.map(({ turn, from, length, width }) => (
        <path key={turn} d={`M0 ${-from}v${-length}`} transform={`rotate(${turn})`} strokeWidth={width} strokeLinecap="round" />
      ))}
    </svg>
  );
}

/** The seal gives way: light, a ring, splinters of gold, then the rush into the hall. */
function Burst() {
  return (
    <>
      <div
        className={`${AT_SEAL} aspect-square w-1/2 rounded-full bg-[radial-gradient(closest-side,var(--color-card)_20%,color-mix(in_srgb,var(--color-primary)_60%,transparent)_55%,transparent)] animate-[door-core_var(--door-ms)_ease-in_both]`}
      />
      <Streaks className="animate-[door-gather_var(--door-ms)_ease-in_both]" />
      <div
        className={`${AT_SEAL} aspect-square w-[44%] rounded-full border-6 border-base-content animate-[door-ring_var(--door-ms)_ease-out_both]`}
      />
      {SHARDS.map(({ turn, reach, spin }) => (
        <span
          key={turn}
          className={`${AT_SEAL} h-4 w-2 bg-primary [clip-path:polygon(50%_0,100%_50%,50%_100%,0_50%)] animate-[door-shard_var(--door-ms)_cubic-bezier(0.1,0.7,0.3,1)_both]`}
          style={{ "--turn": `${turn}deg`, "--reach": `${-reach}px`, "--spin": `${spin}deg` } as React.CSSProperties}
        />
      ))}
      <Streaks className="animate-[door-rush_var(--door-ms)_ease-in_both]" />
      <div
        data-testid="flash"
        className="fixed inset-0 z-10 bg-card animate-[door-flash_var(--door-ms)_ease-in_both]"
      />
    </>
  );
}

/** The sealed door, its show, and the dark hall that stays until the quiz takes over. */
export function MagicDoor({ phase }: { phase: DoorPhase }) {
  const playing = phase === "playing";
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none relative aspect-[8/11] w-[min(100%,26rem,max(12rem,calc((100dvh-15.75rem)*8/11)))]"
    >
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(circle_at_50%_50%,var(--color-base-300),var(--color-base-100)_65%)]">
        {SPARKS.map((place) => (
          <span
            key={place}
            className={`absolute size-1 rounded-full bg-primary opacity-60 motion-safe:animate-[door-float_3s_ease-in-out_infinite] ${place}`}
          />
        ))}
      </div>
      {playing && (
        <div
          className={`${AT_SEAL} -z-10 size-[120vmax] bg-[repeating-conic-gradient(color-mix(in_srgb,var(--color-primary)_40%,transparent)_0deg_5deg,transparent_5deg_20deg)] [mask-image:radial-gradient(closest-side,black_30%,transparent)] animate-[door-rays_var(--door-ms)_linear_both]`}
        />
      )}
      <div className={`${LAYER} origin-[50%_53.4%] ${playing ? "animate-[door-world_var(--door-ms)_linear_both]" : ""}`}>
        <div className="absolute inset-x-[2.5%] inset-y-[1.8%] rounded-arch shadow-glow" />
        <div className="absolute inset-x-[8.75%] top-[6.4%] bottom-[3.6%] rounded-arch bg-[radial-gradient(circle_at_50%_52%,var(--color-card)_15%,var(--color-primary)_60%,var(--color-base-300)_110%)]" />
        <HallArches className="stroke-card" />
        <Frame />
        <Leaf playing={playing} className="left-0" />
        <Leaf playing={playing} className="right-0 -scale-x-100" />
        <Seal playing={playing} />
      </div>
      {playing && <Burst />}
      {phase !== "idle" && (
        <div
          className={`fixed inset-0 z-10 bg-base-100 ${playing ? "animate-[door-hall_var(--door-ms)_ease-out_both]" : ""}`}
        >
          {/* Only during the show, and gone by its end: nothing stands still while the quiz arrives. */}
          {playing && (
            <HallArches
              testId="hall-arches"
              className="stroke-primary origin-[50%_53.4%] animate-[door-arches_var(--door-ms)_ease-in_both]"
            />
          )}
        </div>
      )}
    </div>
  );
}
