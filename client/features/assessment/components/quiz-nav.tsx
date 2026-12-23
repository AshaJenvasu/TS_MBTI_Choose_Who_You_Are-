import { Button } from "@/shared/ui/button";

type QuizNavProps = {
  canGoBack: boolean;
  canGoNext: boolean;
  onBack: () => void;
  onNext: () => void;
  canSubmit: boolean;
  remaining: number;
  onSubmit: () => void;
  /** The send is on its way: the button shows it is busy and ignores presses. */
  sending: boolean;
};

export function QuizNav({
  canGoBack,
  canGoNext,
  onBack,
  onNext,
  canSubmit,
  remaining,
  onSubmit,
  sending,
}: QuizNavProps) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" disabled={!canGoBack} onClick={onBack}>
          ข้อก่อนหน้า
        </Button>
        <Button variant="secondary" className="flex-1" disabled={!canGoNext} onClick={onNext}>
          ข้อถัดไป
        </Button>
      </div>
      <Button disabled={!canSubmit} loading={sending} aria-describedby="submit-hint" onClick={onSubmit}>
        ส่งคำตอบ
      </Button>
      <p id="submit-hint" aria-live="polite" className="text-center text-small text-muted">
        {canSubmit ? "ตอบครบแล้ว พร้อมส่ง" : `เหลืออีก ${remaining} ข้อ`}
      </p>
    </div>
  );
}
