"use client";
// /log/new 폼 껍데기.
// 주소에 ?h=번호 가 있으면 /identify("이 물고기 일지에 기록하기")에서 맡겨 둔 값(사진·어종·AI 결과·EXIF)을
// 꺼내 폼을 미리 채운 상태로 시작합니다. AI 판별은 다시 부르지 않아요.
//  - 넘겨받은 값은 sessionStorage에 있어서 브라우저에서만 읽음 → use(browser())로 서버 렌더링에서 제외
//  - key를 번호로 줘서, 새로 넘겨받을 때마다 폼을 새로 만듦 (그냥 /log/new는 작성 중이던 내용 유지)

import { use, useMemo } from "react";
import { browser } from "react-dom";
import { useSearchParams } from "next/navigation";
import { readHandoff } from "@/lib/catch-handoff";
import CatchForm from "../catch-form";

export default function NewCatchForm() {
  const h = useSearchParams().get("h");
  if (h) use(browser("판별 화면에서 넘겨받은 사진은 브라우저 sessionStorage에 있어요."));
  const handoff = useMemo(() => (h ? readHandoff(h) : null), [h]);

  return (
    <>
      {h && !handoff && (
        <p className="mb-4 border-l-4 border-caution-500 bg-caution-50 p-3 text-sm text-caution-900">
          넘겨받은 판별 결과를 찾지 못했어요(다른 탭이거나 이미 저장한 기록일 수 있어요). 사진을 다시 골라 주세요.
        </p>
      )}
      <CatchForm key={h ?? "new"} handoff={handoff ?? undefined} />
    </>
  );
}
