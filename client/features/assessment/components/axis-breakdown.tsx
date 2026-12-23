import type { GetResultResponse } from "@/features/assessment/schemas/get-result.schema";

type AxisBreakdownProps = Pick<GetResultResponse, "mbtiType" | "breakdown">;

// Each value is the % of the first letter; the other letter is 100 minus it.
const AXES = [
  { key: "ei", first: "E", second: "I" },
  { key: "sn", first: "S", second: "N" },
  { key: "tf", first: "T", second: "F" },
  { key: "jp", first: "J", second: "P" },
] as const;

function Side({ text, mine }: { text: string; mine: boolean }) {
  if (!mine) return <span className="text-muted">{text}</span>;
  return (
    <span className="rounded-field bg-primary px-2 font-bold text-primary-content">
      <span aria-hidden="true">✦ </span>
      {text}
      <span className="sr-only">ฝั่งของคุณ</span>
    </span>
  );
}

export function AxisBreakdown({ mbtiType, breakdown }: AxisBreakdownProps) {
  return (
    <section aria-labelledby="axes-heading" className="flex flex-col gap-3">
      <h2 id="axes-heading" className="font-heading text-h2 font-bold">
        สัดส่วนของแต่ละแกน
      </h2>
      {AXES.map(({ key, first, second }, index) => {
        const percent = breakdown[key];
        const firstWins = mbtiType[index] === first;
        return (
          <div key={key}>
            <div className="mb-1 flex justify-between text-small font-semibold">
              <Side text={`${first} ${percent}%`} mine={firstWins} />
              <Side text={`${second} ${100 - percent}%`} mine={!firstWins} />
            </div>
            <div
              aria-hidden="true"
              className={`flex h-2.5 overflow-hidden rounded-field border-2 border-base-content ${firstWins ? "" : "justify-end"}`}
            >
              <div
                className="h-full bg-primary"
                style={{ width: `${firstWins ? percent : 100 - percent}%` }}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}
