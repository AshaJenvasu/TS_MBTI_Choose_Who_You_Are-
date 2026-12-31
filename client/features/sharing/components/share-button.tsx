import type { Ref } from "react";
import { Button, type ButtonVariant } from "@/shared/ui/button";
import { LinkWarning } from "./link-warning";

type ShareButtonProps = {
  ref: Ref<HTMLButtonElement>;
  sending: boolean;
  onShare: () => void;
  /** Secondary when the page already has another main action. */
  variant?: ButtonVariant;
};

export function ShareButton({ ref, sending, onShare, variant }: ShareButtonProps) {
  return (
    <div className="flex flex-col gap-2">
      <Button ref={ref} variant={variant} loading={sending} onClick={onShare}>
        แชร์ผลของฉัน
      </Button>
      <LinkWarning />
    </div>
  );
}
