"use client";
// AI 판별 결과를 보여주는 부분.
//  - 물고기가 아니면 → 다시 찍어 달라는 안내
//  - 1순위 확신도가 0.6 이상 → "AI 판별: 넙치 (87%)" 한 줄
//  - 0.6 미만 → "후보 중에서 골라주세요" 버튼 목록
// /identify, /log/new 에서 같이 사용합니다.

import type { IdentifyResult } from "@/lib/identify-types";
import { CONFIDENCE_THRESHOLD } from "@/lib/identify-api";
import AiBadge from "@/components/ai-badge";

type Props = {
  result: IdentifyResult;
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export default function CandidatePicker({ result, selectedId, onSelect }: Props) {
  const top = result.candidates[0];

  if (!result.is_fish || !top) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <p className="font-semibold">🐟 물고기를 찾지 못했어요</p>
        <p className="mt-1">
          물고기가 화면 가운데에 크게, 몸 전체가 보이도록 다시 찍어 주세요.
          밝은 곳에서 찍으면 더 정확해요.
        </p>
      </div>
    );
  }

  const isLowConfidence = top.confidence < CONFIDENCE_THRESHOLD;

  return (
    <div className="flex flex-col gap-2">
      <AiBadge>AI가 판별한 결과이며 틀릴 수 있어요</AiBadge>

      {isLowConfidence ? (
        <div className="rounded-xl bg-white p-4 shadow-sm">
          <p className="font-semibold">후보 중에서 골라주세요</p>
          <p className="mt-1 text-xs text-slate-500">
            AI가 확신하기 어려운 사진이에요. 목록에 없는 어종일 수도 있어요.
          </p>
          <div className="mt-3 flex flex-col gap-2">
            {result.candidates.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelect(c.id)}
                className={`rounded-lg border p-3 text-left ${
                  selectedId === c.id
                    ? "border-sky-600 bg-sky-50"
                    : "border-slate-200 bg-white"
                }`}
              >
                <span className="font-semibold">{c.name_ko}</span>
                <span className="ml-2 text-xs text-slate-500">
                  가능성 {Math.round(c.confidence * 100)}%
                </span>
                <p className="mt-1 text-xs text-slate-600">{c.reason}</p>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-white p-4 text-sm shadow-sm">
          <p>
            AI 판별: <span className="font-bold">{top.name_ko}</span>{" "}
            <span className="text-slate-500">
              (확신도 {Math.round(top.confidence * 100)}%)
            </span>
          </p>
          <p className="mt-1 text-slate-600">{top.reason}</p>
        </div>
      )}
    </div>
  );
}
