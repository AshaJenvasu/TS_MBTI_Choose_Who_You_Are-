"use client";

import { Check, CircleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/shared/ui/button";
import { LinkWarning } from "./link-warning";

type InviteCardProps = {
  link: string;
  mbtiType: string;
  house: string;
  /** The character's picture: the result page owns it and hands it in. */
  picture: React.ReactNode;
  onClose: () => void;
};

type Notice = "copied" | "copy-failed" | "send-failed";

const NOTICE: Record<Notice, string> = {
  copied: "คัดลอกแล้ว",
  "copy-failed": "คัดลอกไม่ได้ กดค้างที่ลิงก์เพื่อคัดลอก",
  "send-failed": "ส่งไม่สำเร็จ คัดลอกลิงก์แล้วส่งแทนนะ",
};

const TITLE_ID = "invite-card-title";

// The small card: a row on a low screen, an arched playing card standing up on a tall one.
const SMALL_CARD =
  "flex items-center gap-4 rounded-box border-4 border-ink bg-card p-3 text-ink tall:mx-auto tall:w-55 tall:flex-col tall:gap-2 tall:rounded-arch tall:pt-4 tall:text-center tall:ring-4 tall:ring-primary";

// Never a `display` class here: it would show the dialog after it is closed.
const SHEET =
  "mx-auto mt-auto mb-0 max-h-[calc(100dvh-1rem)] w-full max-w-120 overflow-y-auto overscroll-contain rounded-t-box border-t-2 border-primary bg-base-100 p-0 text-base-content backdrop:bg-ink/70 motion-safe:animate-[share-rise_220ms_ease-out]";

/** The bottom sheet of DESIGN.md, "บัตรเชิญแชร์". A modal dialog: the page behind cannot be used. */
export function InviteCard({ link, mbtiType, house, picture, onClose }: InviteCardProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const pressedBackdrop = useRef(false);
  const sharing = useRef(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Only ever rendered in the browser, after a press.
  const canSend = typeof navigator.share === "function";

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const copy = async () => {
    try {
      // Not there at all on an insecure origin: that throws here too.
      await navigator.clipboard.writeText(link);
      setNotice("copied");
    } catch {
      field.current?.focus();
      field.current?.setSelectionRange(0, link.length);
      setNotice("copy-failed");
    }
  };

  const send = async () => {
    // A second call while the sheet is open is rejected by the browser.
    if (sharing.current) return;
    sharing.current = true;
    setNotice(null);
    try {
      await navigator.share({ title: "ชวนเพื่อนมาเทียบ", url: link });
    } catch (error) {
      // AbortError: the reader closed the sheet.
      if (!(error instanceof DOMException && error.name === "AbortError")) setNotice("send-failed");
    } finally {
      sharing.current = false;
    }
  };

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: the keyboard closes a modal dialog with Esc, which the browser handles itself.
    <dialog
      ref={dialog}
      aria-labelledby={TITLE_ID}
      className={SHEET}
      onClose={onClose}
      // The reveal skips on Enter, Space and Escape anywhere on the page: keys used here stay here.
      onKeyDown={(event) => event.stopPropagation()}
      // The backdrop is the dialog itself; its content is the box inside. Both ends of the press
      // have to be there, so that a selection dragged out of the link field does not close it.
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        if (pressedBackdrop.current && event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="flex flex-col gap-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id={TITLE_ID} className="font-heading text-h2 font-bold">
            ชวนเพื่อนมาเทียบ
          </h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-field px-3 font-semibold hover:bg-base-200"
          >
            <span aria-hidden="true">✕</span>
            ปิด
          </button>
        </div>
        <div className={SMALL_CARD}>
          <div className="w-20 shrink-0 tall:w-35">{picture}</div>
          <div className="flex flex-col items-start gap-1 tall:items-center">
            <p className="font-heading text-h1 font-black tall:text-display">{mbtiType}</p>
            <p className="rounded-field bg-ink px-3 font-heading font-bold text-primary">{`บ้าน ${house}`}</p>
          </div>
        </div>
        <input
          ref={field}
          readOnly
          value={link}
          aria-label="ลิงก์ผลของคุณ"
          className="min-h-11 w-full min-w-0 rounded-box border-2 border-control bg-base-200 px-3 text-small"
        />
        <div className="flex flex-col gap-3">
          <Button onClick={copy}>คัดลอกลิงก์</Button>
          {canSend && (
            <Button variant="secondary" onClick={send}>
              ส่งให้เพื่อน
            </Button>
          )}
        </div>
        {/* Always there, so that a screen reader hears what is put into it. */}
        <p role="status" className="flex items-start justify-center gap-2 empty:hidden">
          {notice === "copied" && <Check aria-hidden="true" className="mt-1 size-5 shrink-0 text-success" />}
          {notice !== null && notice !== "copied" && (
            <CircleAlert aria-hidden="true" className="mt-1 size-5 shrink-0 text-warning" />
          )}
          {notice && NOTICE[notice]}
        </p>
        <LinkWarning />
      </div>
    </dialog>
  );
}
