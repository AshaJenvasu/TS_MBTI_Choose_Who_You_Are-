import { CircleAlert } from "lucide-react";

/** No link can be made for this result, however often it is asked: words only, no retry. */
export function ShareNoResult() {
  return (
    <div role="alert" className="rounded-box border border-error bg-base-200 p-4">
      <p className="flex items-start gap-3">
        <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-error" />
        <span>ไม่พบผลของคุณในเครื่องนี้</span>
      </p>
    </div>
  );
}
