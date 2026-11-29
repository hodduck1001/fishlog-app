"use client";
// 조과 기록 1건을 보여주는 줄 (왼쪽 사진 썸네일 + 오른쪽 정보 + 수정/삭제 버튼). 목록에서 얇은 구분선으로 나뉨
// 삭제는 실수 방지를 위해 한 번 더 확인합니다.

import { useState } from "react";
import Link from "next/link";
import { formatSize, type Catch } from "@/lib/catches";
import { getSpeciesById } from "@/lib/species";
import { getCatchSeasonWarning } from "@/lib/season";
import { formatKstDate, formatKstTime } from "@/lib/date-utils";
import { formatPlace } from "@/lib/regions";
import { FISHING_TYPE_ICON } from "@/lib/fishing-style";

type Props = {
  item: Catch;
  showDate: boolean; // 날짜별 탭에서는 제목에 날짜가 있으니 시각만 표시
  onDelete: (item: Catch) => Promise<void>; // 실제 삭제는 일지 화면(LogClient)이 처리
};

export default function CatchCard({ item, showDate, onDelete }: Props) {
  const caught = new Date(item.caught_at);
  // 기록 화면과 같은 함수로 "잡은 날짜가 금어기 기간 안이었는지" 확인
  const seasonWarning = getCatchSeasonWarning(getSpeciesById(item.species_id), caught);
  const caughtInClosedSeason = seasonWarning?.inPeriod === true;
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    try {
      await onDelete(item); // 성공하면 목록에서 사라지므로 이 카드도 없어짐
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제하지 못했어요.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  return (
    <article className="flex flex-col gap-2 py-3">
      <div className="flex gap-3">
        {/* 썸네일 */}
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-md bg-sea-50">
          {item.photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element -- Supabase 공개 URL을 그대로 표시
            <img
              src={item.photo_url}
              alt={`${item.species_name} 사진`}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-3xl">🐟</div>
          )}
        </div>

        {/* 정보 */}
        <div className="min-w-0 flex-1 text-sm">
          <div className="flex items-start justify-between gap-2">
            <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-base font-bold">
                {item.species_name}
                {/* 여러 마리면 "갈치 ×15" */}
                {item.count > 1 && <span className="ml-0.5 text-sea-700 tabular-nums"> ×{item.count}</span>}
              </span>
              {/* 최대어 크기: "42cm" / "1.2kg" / 갈치 "4지" / 둘 다 있으면 "42cm · 1.2kg" (여러 마리면 "최대 42cm") */}
              {formatSize(item) && (
                <span className="font-semibold text-sea-700 tabular-nums">
                  {item.count > 1 && <span className="text-xs font-normal text-ink-500">최대 </span>}
                  {formatSize(item)}
                </span>
              )}
              {/* 금어기 중 잡은 기록이면 작은 배지 (빨강: 금어기 / 노랑: 고시에 따라 다름) */}
              {caughtInClosedSeason && seasonWarning && (
                <span
                  title={seasonWarning.message}
                  className={`self-center rounded-sm px-1.5 py-0.5 text-xs font-semibold ${
                    seasonWarning.level === "red"
                      ? "bg-danger-100 text-danger-700"
                      : "bg-caution-100 text-caution-800"
                  }`}
                >
                  ⚠️ {seasonWarning.level === "red" ? "금어기" : "금어기 확인"}
                </span>
              )}
            </p>
            {/* 수정 / 삭제 버튼 */}
            {!confirming && (
              <div className="flex shrink-0 gap-1">
                <Link
                  href={`/log/${item.id}/edit`}
                  className="rounded-md px-2 py-1 text-xs text-ink-600 hover:bg-ink-100"
                >
                  ✏️ 수정
                </Link>
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  className="rounded-md px-2 py-1 text-xs text-danger-600 hover:bg-danger-50"
                >
                  🗑️ 삭제
                </button>
              </div>
            )}
          </div>
          <p className="text-xs text-ink-500 tabular-nums">
            {showDate && `${formatKstDate(caught)} `}
            {formatKstTime(caught)}
            {/* 낚시 방식 아이콘 (🚤 선상 / 🪨 갯바위 / 🧱 방파제 — 예전 기록은 없음) + 포인트 또는 선사 이름 */}
            {(item.fishing_type || formatPlace(item)) && " · "}
            {item.fishing_type && (
              <span title={item.fishing_type} aria-label={item.fishing_type}>
                {FISHING_TYPE_ICON[item.fishing_type]}{" "}
              </span>
            )}
            {formatPlace(item)}
          </p>
          {(item.rig || item.bait || item.rod) && (
            <p className="mt-1 truncate text-xs text-ink-700">
              🎣 {[item.rig, item.bait, item.rod].filter(Boolean).join(" / ")}
            </p>
          )}
          {item.memo && <p className="mt-0.5 line-clamp-2 text-xs text-ink-600">{item.memo}</p>}
        </div>
      </div>

      {/* 삭제 확인 */}
      {confirming && (
        <div className="flex items-center justify-between gap-2 border-l-4 border-danger-500 bg-danger-50 p-2 text-sm text-danger-800">
          <span>이 기록을 삭제할까요? 사진도 함께 지워져요.</span>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={deleting}
              className="rounded-md bg-surface px-3 py-1.5 text-xs font-semibold text-ink-700"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="rounded-md bg-danger-600 px-3 py-1.5 text-xs font-semibold text-white disabled:bg-ink-400"
            >
              {deleting ? "삭제 중…" : "삭제"}
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-danger-700">😥 {error}</p>}
    </article>
  );
}
