import type { Ref } from "react";
import { Button } from "@/shared/ui/button";
import { LinkWarning } from "./link-warning";

type ShareButtonProps = {
  ref: Ref<HTMLButtonElement>;
  sending: boolean;
  onShare: () => void;
};

export function ShareButton({ ref, sending, onShare }: ShareButtonProps) {
  return (
    <div className="flex flex-col gap-2">
      <Button ref={ref} loading={sending} onClick={onShare}>
        แชร์ผลของฉัน
      </Button>
      <LinkWarning />
    </div>
  );
}
