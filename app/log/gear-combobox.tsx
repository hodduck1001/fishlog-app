"use client";

// 채비·미끼 입력 콤보박스 (/log/new, 수정 화면)
//  - 입력칸을 누르면 아래로 목록이 펼쳐짐 (입력칸 위에 겹쳐 떠서 화면 전체가 길어지지 않음)
//  - 구역 2개: "내가 쓴 것"(내 기록 — 같은 어종 먼저, 많이 쓴 순) / "추천"(species.json rig)
//  - 목록은 최대 높이 안에서만 스크롤
//  - 글자를 치면 그 글자가 들어간 항목만 보여 줌 (띄어쓰기·대소문자 무시)
//  - 목록에 없는 값도 그대로 입력 가능 → 저장하면 다음부터 "내가 쓴 것"에 나옴
//  - 바깥을 누르거나 Esc → 닫힘. 키보드 ↑↓ Enter로도 고를 수 있음

import { useEffect, useId, useRef, useState } from "react";

type Props = {
  label: string; // 화면 읽기 프로그램용 이름 (예: "사용 채비")
  value: string;
  onChange: (value: string) => void;
  mine: string[]; // 내가 쓴 것 (순서대로)
  recommended: string[]; // 추천
  placeholder?: string;
};

const normalize = (s: string) => s.replace(/\s/g, "").toLowerCase();

export default function GearCombobox({ label, value, onChange, mine, recommended, placeholder }: Props) {
  const [open, setOpen] = useState(false);
  // 목록을 거르는 글자: 목록을 열 때는 비워서 전체를 보여 주고, 글자를 치면 그 글자로 거름
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(-1); // 키보드로 고르는 중인 항목 (목록 전체에서의 순번)
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const baseId = useId();

  // 목록 만들기: 추천에서 내가 쓴 것과 같은 값은 뺌, 그다음 글자로 거르기
  const q = normalize(query);
  const matches = (opt: string) => !q || normalize(opt).includes(q);
  const mineShown = mine.filter(matches);
  const recShown = recommended.filter((r) => !mine.some((m) => normalize(m) === normalize(r))).filter(matches);
  const flat = [...mineShown, ...recShown];
  const optionId = (i: number) => `${baseId}-opt-${i}`;

  // 바깥을 누르면 닫기
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: PointerEvent) {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  // 키보드로 고르는 항목이 목록 밖에 있으면 보이게 스크롤
  useEffect(() => {
    if (open && active >= 0) document.getElementById(optionId(active))?.scrollIntoView({ block: "nearest" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- optionId는 baseId로만 정해짐
  }, [open, active]);

  function openList() {
    setQuery("");
    setActive(-1);
    setOpen(true);
  }

  function pick(opt: string) {
    onChange(opt);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!open) return openList();
      setActive((i) => Math.min(i + 1, flat.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter" && open && active >= 0 && flat[active]) {
      e.preventDefault(); // 폼 제출 대신 항목 고르기
      pick(flat[active]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  const option = (opt: string, i: number) => (
    <li
      key={`${i}-${opt}`}
      id={optionId(i)}
      role="option"
      aria-selected={opt === value}
      // 마우스로 누를 때 입력칸에서 포커스가 빠지지 않게 (터치·클릭 선택은 onClick)
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => pick(opt)}
      className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 text-sm ${
        i === active ? "bg-sky-100" : "active:bg-sky-50"
      }`}
    >
      <span className="w-4 shrink-0 text-sky-700">{opt === value ? "✓" : ""}</span>
      <span className="min-w-0 break-keep">{opt}</span>
    </li>
  );

  return (
    <div ref={boxRef} className="relative">
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-label={label}
          aria-expanded={open}
          aria-controls={`${baseId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          value={value}
          placeholder={placeholder}
          onChange={(e) => {
            onChange(e.target.value);
            setQuery(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onClick={() => !open && openList()}
          onKeyDown={onKeyDown}
          autoComplete="off"
          className="w-full rounded-lg border border-slate-300 bg-white py-2.5 pr-16 pl-3 text-base text-slate-900"
        />
        {/* 지우기 · 목록 열기/닫기 */}
        <div className="absolute inset-y-0 right-1 flex items-center">
          {value && (
            <button
              type="button"
              aria-label={`${label} 지우기`}
              onClick={() => {
                onChange("");
                inputRef.current?.focus();
                openList();
              }}
              className="flex h-9 w-7 items-center justify-center text-slate-400"
            >
              ✕
            </button>
          )}
          <button
            type="button"
            aria-label={open ? "목록 닫기" : "목록 열기"}
            onClick={() => (open ? setOpen(false) : (inputRef.current?.focus(), openList()))}
            className="flex h-9 w-8 items-center justify-center text-slate-500"
          >
            {open ? "▴" : "▾"}
          </button>
        </div>
      </div>

      {open && (
        <div
          id={`${baseId}-list`}
          role="listbox"
          aria-label={`${label} 목록`}
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-60 overflow-y-auto overscroll-contain rounded-lg border border-slate-200 bg-white shadow-lg"
        >
          {mineShown.length > 0 && (
            <ul role="group" aria-label="내가 쓴 것">
              <li role="presentation" className="sticky top-0 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                내가 쓴 것
              </li>
              {mineShown.map((opt, i) => option(opt, i))}
            </ul>
          )}
          {recShown.length > 0 && (
            <ul role="group" aria-label="추천">
              <li role="presentation" className="sticky top-0 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800">
                추천
              </li>
              {recShown.map((opt, i) => option(opt, mineShown.length + i))}
            </ul>
          )}
          {flat.length === 0 && (
            <p className="px-3 py-3 text-xs text-slate-500">
              {q
                ? "목록에 없는 값이에요. 이대로 저장하면 다음부터 '내가 쓴 것'에 나와요."
                : "어종을 고르면 추천이 나와요. 직접 입력해도 돼요."}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
