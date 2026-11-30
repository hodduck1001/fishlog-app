"use client";

// 물때 설명 ⓘ 버튼 + 팝업 (사리(대조기)·조금(소조기)·중간 물때, 해당하는 칸은 강조). 바깥을 누르거나 Esc를 누르면 닫힘
//  - TideInfo: 카드 데이터 칸의 "🌊 물때 ⓘ 사리(대조기)" 항목. 조석을 못 불러온 카드에서만 씀
//    (조석이 있으면 물때는 조석 상자에 "12물 · 중간 물때" 한 줄로 합쳐서 보여 줌)
//  - 조석 상자(tide-box.tsx)의 "물때 ⓘ", "물살 ⓘ"에서도 같은 팝업을 씀

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { TIDE_INFO, getTideKind, tideLabel, type TideKind } from "@/lib/tide";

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
      className="-my-1 mx-0.5 inline-flex h-6 w-6 items-center justify-center rounded-full align-middle text-sm font-normal text-sky-700 hover:bg-sky-100"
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
}: {
  help: TideHelp;
  highlight: TideKind | null;
  highlightLabel?: string;
  footnote?: ReactNode;
}) {
  if (!help.open) return null;
  return (
    <div
      id={help.popupId}
      role="dialog"
      aria-label="물때 설명"
      className="absolute top-full left-0 z-20 mt-1 w-[min(18rem,calc(100vw-4rem))] rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed shadow-lg"
    >
      <ul className="flex flex-col gap-2">
        {TIDE_INFO.map((t) => (
          <li
            key={t.kind}
            className={t.kind === highlight ? "rounded-md bg-sky-50 p-1.5 ring-1 ring-sky-300" : "p-1.5"}
          >
            <b className="text-slate-800">
              {t.title}
              {t.kind === highlight && <span className="ml-1 text-sky-700">← {highlightLabel}</span>}
            </b>
            <p className="text-slate-600">{t.text}</p>
          </li>
        ))}
      </ul>
      {footnote && <p className="mt-2 text-slate-500">{footnote}</p>}
      <button
        type="button"
        onClick={() => help.setOpen(false)}
        className="mt-2 w-full rounded-md bg-slate-100 py-1.5 font-semibold text-slate-700"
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
          className="absolute top-full left-0 z-20 mt-1 w-[min(16rem,calc(100vw-4rem))] rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-700 shadow-lg"
        >
          {text}
        </p>
      )}
    </div>
  );
}

/** 카드 데이터 칸의 "🌊 물때 ⓘ 사리(대조기)" (바다낚시지수 API 값을 낚시인 표기로) */
export default function TideInfo({ tide }: { tide: string | null }) {
  const { boxRef, help } = useTideHelp();
  return (
    <div ref={boxRef} className="relative">
      <dt className="inline font-semibold text-slate-700">
        🌊 물때
        <TideHelpButton help={help} label="물때 설명 보기" />
      </dt>
      <dd className="inline text-slate-800">{tideLabel(tide) ?? "-"}</dd>
      <TideHelpPopup help={help} highlight={getTideKind(tide)} />
    </div>
  );
}
