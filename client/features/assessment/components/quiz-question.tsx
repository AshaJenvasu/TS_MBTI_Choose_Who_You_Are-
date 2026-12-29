import { useEffect, useEffectEvent, useRef, useState } from "react";
import { ANSWER_SCALE } from "./answer-scale";

type QuizQuestionProps = {
  question: { id: number; scene: string; left: string; right: string };
  value: number | undefined;
  onChange: (value: number) => void;
  /** Called 350ms after the last pick. Left out on the last question: it never sends by itself. */
  onAdvance?: () => void;
  /** Focus the heading on mount: the reader came here by a pick, not by a button. */
  focusHeading?: boolean;
  /** The answers are being sent: they cannot be changed. */
  disabled?: boolean;
};

const ADVANCE_DELAY_MS = 350;
const ARROW_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);

// Four-point star above the question. Decoration only: hidden from screen readers.
function Star() {
  return (
    <svg width="40" height="40" viewBox="0 0 54 54" aria-hidden="true" className="fill-primary stroke-ink">
      <path d="M27 2l6 19 19 6-19 6-6 19-6-19-19-6 19-6z" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

// Native radios of one group: Tab enters the group, the arrow keys move and select (AC4).
// The input itself is hidden from the eye (sr-only) and the cell around it is the visible control.
// The two sides sit side by side, left on the left, and the five steps run left to right under
// them in value order (1 next to the left side), so the arrow keys and the words ซ้าย/ขวา agree.
// A screen reader gets the scene as the group's name and both sides, each said with its side,
// as the group's description.
// A click on a radio is a pick (tap, mouse, Space, a screen reader). The browser also clicks while
// an arrow key moves through the group: that is browsing, and it stops a waiting pick. Enter, and
// Space on a radio that is already checked, send no click, so the keys are picks by themselves.
// The screen keys this component by question, so moving to another question drops the timer.
export function QuizQuestion({
  question,
  value,
  onChange,
  onAdvance,
  focusHeading,
  disabled,
}: QuizQuestionProps) {
  const labelId = `question-${question.id}`;
  const leftId = `${labelId}-left`;
  const rightId = `${labelId}-right`;
  // Number of picks so far; 0 = nothing waits to go on. A new pick starts the 350ms again.
  const [picks, setPicks] = useState(0);
  const browsing = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const advance = useEffectEvent(() => onAdvance?.());

  useEffect(() => {
    if (picks === 0) return;
    const timer = setTimeout(() => advance(), ADVANCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [picks]);

  useEffect(() => {
    if (focusHeading) heading.current?.focus();
  }, []);

  const pick = () => setPicks((count) => count + 1);

  return (
    <div className="flex flex-col gap-4 motion-safe:animate-[quiz-enter_200ms_ease-out]">
      <div className="mx-[3px] flex flex-col items-center gap-2 rounded-arch border-4 border-ink bg-card px-6 pt-8 pb-5 text-center text-ink ring-3 ring-primary">
        <Star />
        <h2
          ref={heading}
          id={labelId}
          tabIndex={-1}
          className="text-balance font-heading text-h2 font-bold outline-none!"
        >
          {question.scene}
        </h2>
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={`${leftId} ${rightId}`}
        className="flex flex-col gap-3 px-[3px]"
        onKeyDown={(event) => {
          if (ARROW_KEYS.has(event.key)) browsing.current = true;
        }}
        onKeyUp={() => {
          browsing.current = false;
        }}
        onPointerDown={() => {
          browsing.current = false;
        }}
      >
        <div className="grid grid-cols-2 gap-2 font-semibold">
          <p id={leftId} className="rounded-box bg-base-200 p-3 text-left">
            <span className="sr-only">ฝั่งซ้าย: </span>
            <span>{question.left}</span>
          </p>
          <p id={rightId} className="rounded-box bg-base-200 p-3 text-right">
            <span className="sr-only">ฝั่งขวา: </span>
            <span>{question.right}</span>
          </p>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {ANSWER_SCALE.map((option) => {
            const selected = value === option.value;
            return (
              <label
                key={option.value}
                className="flex min-h-12 cursor-pointer has-disabled:cursor-not-allowed flex-col items-center rounded-box border-2 border-control px-0.5 pb-2 text-center has-checked:border-ink has-checked:bg-primary has-checked:text-primary-content has-checked:ring-3 has-checked:ring-base-content has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary has-checked:has-focus-visible:outline-offset-6"
              >
                <input
                  type="radio"
                  name={`answer-${question.id}`}
                  value={option.value}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => onChange(option.value)}
                  onClick={() => (browsing.current ? setPicks(0) : pick())}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter" || event.repeat) return;
                    onChange(option.value);
                    pick();
                  }}
                  onKeyUp={(event) => {
                    if (event.key !== " ") return;
                    onChange(option.value);
                    pick();
                  }}
                  className="sr-only"
                />
                {/* Always takes its line, so picking an answer does not move the row. */}
                <span aria-hidden="true" className="h-6">
                  {selected && "✦"}
                </span>
                <span>{option.label}</span>
              </label>
            );
          })}
        </div>
      </div>
    </div>
  );
}
