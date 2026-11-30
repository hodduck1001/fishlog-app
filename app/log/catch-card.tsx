"use client";
// 조과 기록 1건 = 장부의 한 줄. 목록에서 얇은 구분선으로 나뉨
//  왼쪽: 큰 사진(누르면 원본 크기로 열림)  오른쪽: 어종 이름 → 마릿수·크기(크고 굵게) → 시각·장소 → 채비 → 메모 → 수정/삭제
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
  showDate: boolean; // 날짜별 탭에서는 머리줄에 날짜가 있으니 시각만 표시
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
      await onDelete(item); // 성공하면 목록에서 사라지므로 이 줄도 없어짐
    } catch (err) {
      setError(err instanceof Error ? err.message : "삭제하지 못했어요.");
      setDeleting(false);
      setConfirming(false);
    }
  }

  // 최대어 크기: "42cm" / "1.2kg" / 갈치 "4지" / 둘 다 있으면 "42cm · 1.2kg" (여러 마리면 "최대 42cm")
  const size = formatSize(item);
  const place = formatPlace(item);

  return (
    <article className="flex flex-col gap-3 py-4">
      <div className="flex gap-3">
        {/* 사진 (크게, 누르면 원본) */}
        {item.photo_url ? (
          <a
            href={item.photo_url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${item.species_name} 사진 크게 보기`}
            className="h-30 w-30 shrink-0 overflow-hidden rounded-md bg-sea-50"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- Supabase 공개 URL을 그대로 표시 */}
            <img
              src={item.photo_url}
              alt={`${item.species_name} 사진`}
              loading="lazy"
              className="h-full w-full object-cover"
            />
          </a>
        ) : (
          <div className="flex h-30 w-30 shrink-0 items-center justify-center rounded-md bg-sea-50 text-4xl">🐟</div>
        )}

        {/* 정보 */}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-start justify-between gap-2">
            <h4 className="text-lg leading-snug font-bold">{item.species_name}</h4>
            {/* 금어기 중 잡은 기록 (빨강: 금어기 / 노랑: 고시에 따라 다름) */}
            {caughtInClosedSeason && seasonWarning && (
              <span
                title={seasonWarning.message}
                className={`shrink-0 rounded-sm px-2 py-1 text-xs font-bold ${
                  seasonWarning.level === "red"
                    ? "bg-danger-100 text-danger-800"
                    : "bg-caution-100 text-caution-900"
                }`}
              >
                {seasonWarning.level === "red" ? "🚫 금어기" : "⚠️ 금어기 확인"}
              </span>
            )}
          </div>
          {/* 마릿수 · 크기 (장부의 숫자 칸) */}
          <p className="text-base font-bold text-sea-800 tabular-nums">
            {item.count}마리
            {size && (
              <>
                {" · "}
                {item.count > 1 && <span className="text-sm font-semibold">최대 </span>}
                {size}
              </>
            )}
          </p>
          <p className="text-xs text-ink-500 tabular-nums">
            {showDate && `${formatKstDate(caught)} `}
            {formatKstTime(caught)}
            {/* 낚시 방식 아이콘 (🚤 선상 / 🪨 갯바위 / 🧱 방파제 — 예전 기록은 없음) + 포인트 또는 선사 이름 */}
            {(item.fishing_type || place) && " · "}
            {item.fishing_type && (
              <span title={item.fishing_type} aria-label={item.fishing_type}>
                {FISHING_TYPE_ICON[item.fishing_type]}{" "}
              </span>
            )}
            {place}
          </p>
          {(item.rig || item.bait || item.rod) && (
            <p className="truncate text-xs text-ink-700">
              🎣 {[item.rig, item.bait, item.rod].filter(Boolean).join(" / ")}
            </p>
          )}
          {item.memo && <p className="line-clamp-2 text-xs text-ink-600">{item.memo}</p>}

          {/* 수정 / 삭제 */}
          {!confirming && (
            <div className="-ml-2 flex gap-1">
              <Link
                href={`/log/${item.id}/edit`}
                className="inline-flex min-h-9 items-center rounded-md px-2 text-sm text-ink-600 hover:bg-ink-100"
              >
                수정
              </Link>
              <button
                type="button"
                onClick={() => setConfirming(true)}
                className="inline-flex min-h-9 items-center rounded-md px-2 text-sm text-danger-700 hover:bg-danger-50"
              >
                삭제
              </button>
            </div>
          )}
        </div>
      </div>

      {/* 삭제 확인 */}
      {confirming && (
        <div className="flex items-center justify-between gap-2 border-l-4 border-danger-500 bg-danger-50 px-3 py-2 text-sm text-danger-800">
          <span>이 기록을 삭제할까요? 사진도 함께 지워져요.</span>
          <div className="flex shrink-0 gap-1">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={deleting}
              className="min-h-9 rounded-md bg-surface px-3 text-sm font-semibold text-ink-700"
            >
              취소
            </button>
            <button
              type="button"
              onClick={handleDelete}
              disabled={deleting}
              className="min-h-9 rounded-md bg-danger-600 px-3 text-sm font-semibold text-white disabled:bg-ink-400"
            >
              {deleting ? "삭제 중…" : "삭제"}
            </button>
          </div>
        </div>
      )}
      {error && <p className="text-sm text-danger-700">{error}</p>}
    </article>
  );
}
