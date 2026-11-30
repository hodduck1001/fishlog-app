// 선택된 어종의 정보.
// 위에서부터: 어종 이름(가장 크게) → 법적 상태 한 줄 배너(금어기 빨강 / 확인 필요 황토 / 문제없음 청록)
//            → 금지체장 → action 자리(판별 화면의 "일지에 기록하기") → 생태·시즌·서식지 → 추천 채비 → 출처·AI 초안 고지
// 금어기·금지체장 같은 법적 정보는 AI가 아니라 species.json + 코드 계산 결과만 보여줍니다.

import { SPECIES_META, splitRodOptions, type Species } from "@/lib/species";
import { getSeasonStatus } from "@/lib/season";
import SpecialNoteBox from "@/components/special-note-box";

type Props = {
  species: Species;
  today: string; // "MM-DD"
  action?: React.ReactNode; // 법적 상태 바로 아래에 둘 주요 버튼
};

/** 법적 상태 배너 색: 연한 바탕 + 왼쪽 굵은 선 */
const BANNER = {
  red: "border-danger-500 bg-danger-50 text-danger-800",
  yellow: "border-caution-500 bg-caution-50 text-caution-900",
  ok: "border-sea-500 bg-sea-50 text-sea-900",
};

export default function SpeciesCard({ species, today, action }: Props) {
  const season = getSeasonStatus(species.closed_season, today);
  const minSize = species.min_size;

  return (
    <article className="flex flex-col gap-4 border-t border-ink-200 pt-5">
      {/* ── 이름 (화면의 주인공) ── */}
      <header>
        <h2 className="text-3xl font-bold">{species.name_ko}</h2>
        {species.aliases.length > 0 && (
          <p className="mt-1 text-sm text-ink-600">다른 이름: {species.aliases.join(", ")}</p>
        )}
        <p className="text-xs text-ink-500 italic">{species.scientific_name}</p>
      </header>

      {/* ── 법적 상태 한 줄 배너 (코드로 계산) ── */}
      <div className="flex flex-col gap-2">
        {season.inPeriod && (
          <Banner tone="red" title="🚫 지금은 금어기예요 · 잡으면 안 돼요" sub={`금어기 ${season.periodText}`} />
        )}
        {season.needsCheck && (
          <Banner
            tone="yellow"
            title="⚠️ 지역·고시에 따라 달라요 · 확인 필요"
            sub={season.periodText && !season.inPeriod ? `기본 금어기 ${season.periodText}` : undefined}
          />
        )}
        {!season.inPeriod && !season.needsCheck && !season.noRule && (
          <Banner tone="ok" title="✅ 오늘은 금어기가 아니에요" sub={`금어기 ${season.periodText}`} />
        )}
        {season.noRule && <Banner tone="ok" title="✅ 법정 금어기가 없는 어종이에요" />}
        {season.regionNote && <p className="text-xs text-ink-500">※ {season.regionNote}</p>}

        {/* 포획금지체장 (방류 기준) */}
        {minSize ? (
          <p className="text-sm font-semibold text-caution-800">
            📏 {minSize.measure} {minSize.value}
            {minSize.unit} 이하는 방류
            {minSize.note && <span className="block text-xs font-normal text-ink-500">※ {minSize.note}</span>}
          </p>
        ) : (
          <p className="text-sm text-ink-600">📏 법정 금지체장 없음</p>
        )}
      </div>

      {/* ── 별도 법적 주의사항 (special_note가 있는 어종만) ── */}
      <SpecialNoteBox note={species.special_note} />

      {action}

      {/* ── 생태 · 시즌 · 서식지 (구분선으로 나눈 목록) ── */}
      <dl className="flex flex-col divide-y divide-ink-200 border-y border-ink-200 text-sm">
        <InfoRow label="🌊 생태">{species.eco}</InfoRow>
        <InfoRow label="📅 시즌">{species.season}</InfoRow>
        <InfoRow label="📍 서식지">{species.habitat}</InfoRow>
      </dl>

      {/* ── 추천 채비 ── */}
      <section className="text-sm">
        <h3 className="text-base font-bold text-ink-900">🎣 추천 채비</h3>
        <dl className="mt-2 flex flex-col gap-2">
          <RigItem label="채비">{species.rig.method}</RigItem>
          {/* 추천 낚시대 (species.json rig.rod, " / "로 나눈 여러 개는 한 줄씩) */}
          {species.rig.rod && (
            <RigItem label="낚시대">
              {splitRodOptions(species.rig.rod).map((r) => (
                <span key={r} className="block">
                  {r}
                </span>
              ))}
            </RigItem>
          )}
          <RigItem label="미끼">{species.rig.bait}</RigItem>
          <RigItem label="바늘">{species.rig.hook}</RigItem>
          <RigItem label="팁">{species.rig.tip}</RigItem>
        </dl>
      </section>

      {/* ── 법령 출처 ── */}
      <footer className="border-t border-ink-200 pt-3 text-xs text-ink-500">
        <p>
          금어기·금지체장 출처:{" "}
          <a
            href={SPECIES_META.legal_source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sea-700 underline"
          >
            수산자원관리법 시행령 (국가법령정보센터)
          </a>
        </p>
        <p>확인일: {SPECIES_META.checked_at}</p>
        <p className="mt-1">법령은 바뀔 수 있으니 출조 전 최신 고시를 꼭 확인하세요.</p>
        {/* AI 초안 고지 (README "AI 생성 정보 고지"와 같은 내용) */}
        <p className="mt-1">생태·채비 정보는 AI가 작성한 초안을 검수한 참고 정보예요.</p>
      </footer>
    </article>
  );
}

function Banner({ tone, title, sub }: { tone: keyof typeof BANNER; title: string; sub?: string }) {
  return (
    <div role={tone === "ok" ? undefined : "alert"} className={`border-l-4 px-4 py-3 ${BANNER[tone]}`}>
      <p className="text-base font-bold">{title}</p>
      {sub && <p className="mt-1 text-sm tabular-nums">{sub}</p>}
    </div>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-3">
      <dt className="font-semibold text-ink-700">{label}</dt>
      <dd className="mt-1 text-ink-800">{children}</dd>
    </div>
  );
}

function RigItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-12 shrink-0 font-semibold text-ink-600">{label}</dt>
      <dd className="text-ink-800">{children}</dd>
    </div>
  );
}
