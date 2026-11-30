"use client";

// 물때 설명 ⓘ 버튼 + 팝업 (사리(대조기)·조금(소조기)·중간 물때, 해당하는 칸은 강조). 바깥을 누르거나 Esc를 누르면 닫힘
//  - 추천 카드 위쪽 핵심 숫자(key-facts.tsx)의 "물때 ⓘ", "조차 · 물살 ⓘ"에서 씀
//  - InfoTip: 조석 상세(tide-box.tsx)의 "바닷물 높이 ⓘ" 같은 한 줄 설명

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { TIDE_INFO, type TideKind } from "@/lib/tide";

/** 팝업 열림 상태 + 바깥 클릭·Esc로 닫기. boxRef는 버튼과 팝업을 감싸는 요소에 붙임 */
export function useTideHelp() {
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const popupId = useId();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return { boxRef, help: { open, setOpen, popupId } };
}

type TideHelp = ReturnType<typeof useTideHelp>["help"];

export function TideHelpButton({ help, label }: { help: TideHelp; label: string }) {
  return (
    <button
      type="button"
      onClick={() => help.setOpen((v) => !v)}
      aria-expanded={help.open}
      aria-controls={help.popupId}
      aria-label={label}
      className="-my-1 mx-1 inline-flex h-6 w-6 items-center justify-center rounded-full align-middle text-sm font-normal text-sea-700 hover:bg-sea-100"
    >
      ⓘ
    </button>
  );
}

/** 팝업 본문 (가까운 relative 부모 기준으로 아래에 뜸) */
export function TideHelpPopup({
  help,
  highlight,
  highlightLabel = "이날 물때",
  footnote,
  align = "left",
}: {
  help: TideHelp;
  highlight: TideKind | null;
  highlightLabel?: string;
  footnote?: ReactNode;
  align?: "left" | "right"; // 오른쪽 칸에서 열 때는 오른쪽 끝에 맞춰 화면 밖으로 나가지 않게
}) {
  if (!help.open) return null;
  return (
    <div
      id={help.popupId}
      role="dialog"
      aria-label="물때 설명"
      className={`absolute top-full ${align === "right" ? "right-0" : "left-0"} z-20 mt-1 w-[min(18rem,calc(100vw-4rem))] rounded-lg border border-ink-200 bg-surface p-3 text-xs leading-relaxed shadow-md`}
    >
      <ul className="flex flex-col gap-2">
        {TIDE_INFO.map((t) => (
          <li
            key={t.kind}
            className={t.kind === highlight ? "rounded-md bg-sea-50 p-2 ring-1 ring-sea-300" : "p-2"}
          >
            <b className="text-ink-800">
              {t.title}
              {t.kind === highlight && <span className="ml-1 text-sea-700">← {highlightLabel}</span>}
            </b>
            <p className="text-ink-600">{t.text}</p>
          </li>
        ))}
      </ul>
      {footnote && <p className="mt-2 text-ink-500">{footnote}</p>}
      <button
        type="button"
        onClick={() => help.setOpen(false)}
        className="mt-2 w-full rounded-md bg-ink-100 py-2 font-semibold text-ink-700"
      >
        닫기
      </button>
    </div>
  );
}

/** 짧은 설명 한 줄짜리 ⓘ (children 뒤에 버튼, 누르면 아래에 설명) */
export function InfoTip({ label, text, children }: { label: string; text: string; children: ReactNode }) {
  const { boxRef, help } = useTideHelp();
  return (
    <div ref={boxRef} className="relative">
      {children}
      <TideHelpButton help={help} label={label} />
      {help.open && (
        <p
          id={help.popupId}
          role="dialog"
          aria-label={label}
          className="absolute top-full left-0 z-20 mt-1 w-[min(16rem,calc(100vw-4rem))] rounded-lg border border-ink-200 bg-surface p-3 text-xs leading-relaxed text-ink-700 shadow-md"
        >
          {text}
        </p>
      )}
    </div>
  );
}
