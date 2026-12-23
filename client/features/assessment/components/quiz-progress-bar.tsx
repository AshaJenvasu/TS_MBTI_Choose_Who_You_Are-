type QuizProgressBarProps = {
  answered: number;
  total: number;
  /** 1-based number of the card on screen. */
  position: number;
};

export function QuizProgressBar({ answered, total, position }: QuizProgressBarProps) {
  const percent = total === 0 ? 0 : Math.round((answered / total) * 100);
  return (
    <div>
      <div className="mb-2 flex justify-between text-small">
        <span className="font-semibold text-primary">{`ไพ่ใบที่ ${position}`}</span>
        <span className="text-muted">{`ตอบแล้ว ${answered}/${total}`}</span>
      </div>
      <div
        role="progressbar"
        aria-label="ความคืบหน้า"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={answered}
        className="h-2.5 overflow-hidden rounded-field border-2 border-base-content"
      >
        <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
