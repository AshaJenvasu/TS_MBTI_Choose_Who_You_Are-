"use client";

import { useId, useRef, useState } from "react";
import type { PairReason } from "@/features/sharing/schemas/compare.schema";

const TABS = [
  { key: "love", name: "ความรัก" },
  { key: "friend", name: "เพื่อน" },
  { key: "work", name: "งาน" },
] as const;

/** One tab stop; the arrows, Home and End move between the tabs and open the one they reach. */
export function PairTabs({ reason }: { reason: PairReason }) {
  const id = useId();
  const [chosen, setChosen] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const open = TABS[chosen] ?? TABS[0];

  const onKeyDown = (event: React.KeyboardEvent) => {
    const to = {
      ArrowRight: (chosen + 1) % TABS.length,
      ArrowLeft: (chosen + TABS.length - 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setChosen(to);
    buttons.current[to]?.focus();
  };

  return (
    <div className="flex flex-col gap-2 text-left">
      <div role="tablist" aria-label="ความเข้ากันในแต่ละเรื่อง" className="flex gap-2">
        {TABS.map((tab, index) => (
          <button
            key={tab.key}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`${id}-${tab.key}`}
            aria-selected={index === chosen}
            aria-controls={`${id}-panel`}
            tabIndex={index === chosen ? 0 : -1}
            onClick={() => setChosen(index)}
            onKeyDown={onKeyDown}
            className="min-h-11 flex-1 rounded-field border-2 border-control font-semibold aria-selected:border-primary aria-selected:bg-primary aria-selected:text-primary-content"
          >
            {tab.name}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`${id}-panel`}
        aria-labelledby={`${id}-${open.key}`}
        className="rounded-box bg-base-200 p-4"
      >
        {reason[open.key]}
      </div>
    </div>
  );
}
