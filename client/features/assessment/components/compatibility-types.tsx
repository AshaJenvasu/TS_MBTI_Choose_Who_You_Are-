import type { GetResultResponse, PairReason } from "@/features/assessment/schemas/get-result.schema";

type CompatibilityTypesProps = Pick<
  GetResultResponse,
  "goldenPair" | "compatibleTypes" | "challengingTypes" | "pairReasons"
>;

const FOLDED = [
  { key: "love", label: "ความรัก" },
  { key: "friend", label: "เพื่อน" },
  { key: "work", label: "งาน" },
] as const;

type TypeGroupProps = {
  id: string;
  title: string;
  types: readonly string[];
  reason: PairReason | undefined;
};

function TypeGroup({ id, title, types, reason }: TypeGroupProps) {
  if (types.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h2 id={id} className="font-heading text-h2 font-bold">
        {title}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {types.map((type) => (
          <li
            key={type}
            className="rounded-field border-2 border-base-content px-4 py-1 font-semibold"
          >
            {type}
          </li>
        ))}
      </ul>
      {reason && (
        <>
          <p>{reason.summary}</p>
          {FOLDED.map(({ key, label }) => (
            <details key={key} className="rounded-box bg-base-200">
              <summary className="min-h-11 cursor-pointer rounded-box px-4 py-2 font-semibold">
                {label}
              </summary>
              <p className="px-4 pb-3">{reason[key]}</p>
            </details>
          ))}
        </>
      )}
    </section>
  );
}

export function CompatibilityTypes({
  goldenPair,
  compatibleTypes,
  challengingTypes,
  pairReasons,
}: CompatibilityTypesProps) {
  return (
    <div className="flex flex-col gap-4">
      <TypeGroup id="golden-heading" title="คู่ทอง" types={[goldenPair]} reason={pairReasons?.golden} />
      <TypeGroup id="good-heading" title="เข้ากันดี" types={compatibleTypes} reason={pairReasons?.compatible} />
      <TypeGroup id="watch-heading" title="ต้องระวัง" types={challengingTypes} reason={pairReasons?.challenging} />
      <p className="text-small text-muted">ความเข้ากันนี้ตามความนิยมในชุมชน MBTI</p>
    </div>
  );
}
