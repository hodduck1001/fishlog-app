// 선택된 어종의 정보 카드.
// 금어기·금지체장 같은 법적 정보는 AI가 아니라 species.json + 코드 계산 결과만 보여줍니다.

import { SPECIES_META, splitRodOptions, type Species } from "@/lib/species";
import { getSeasonStatus } from "@/lib/season";
import SpecialNoteBox from "@/components/special-note-box";

type Props = {
  species: Species;
  today: string; // "MM-DD"
};

export default function SpeciesCard({ species, today }: Props) {
  const season = getSeasonStatus(species.closed_season, today);
  const minSize = species.min_size;

  return (
    <article className="flex flex-col gap-4 border-t border-ink-200 pt-4">
      {/* ── 이름 ── */}
      <header>
        <h2 className="text-xl font-bold">{species.name_ko}</h2>
        {species.aliases.length > 0 && (
          <p className="text-sm text-ink-600">
            다른 이름: {species.aliases.join(", ")}
          </p>
        )}
        <p className="text-xs italic text-ink-500">
          {species.scientific_name}
        </p>
      </header>

      {/* ── 별도 법적 주의사항 (special_note가 있는 어종만) ── */}
      <SpecialNoteBox note={species.special_note} />

      {/* ── 금어기 (코드로 계산) ── */}
      <div className="flex flex-col gap-2">
        {season.inPeriod && (
          <div className="border-l-4 border-danger-500 bg-danger-50 p-3 text-sm text-danger-800">
            <p className="font-bold">🚫 지금은 금어기예요! 잡으면 안 돼요.</p>
            <p className="mt-1">금어기: {season.periodText}</p>
          </div>
        )}
        {season.needsCheck && (
          <div className="border-l-4 border-caution-500 bg-caution-50 p-3 text-sm text-caution-900">
            <p className="font-bold">⚠️ 지역·고시에 따라 다름, 확인 필요</p>
            {season.periodText && !season.inPeriod && (
              <p className="mt-1">기본 금어기: {season.periodText}</p>
            )}
          </div>
        )}
        {/* 금어기가 아닐 때는 박스 없이 한 줄 (박스는 경고에만) */}
        {!season.inPeriod && !season.needsCheck && !season.noRule && (
          <p className="text-sm font-semibold text-sea-800">
            ✅ 오늘은 금어기가 아니에요{" "}
            <span className="font-normal text-ink-600">(금어기: {season.periodText})</span>
          </p>
        )}
        {season.noRule && (
          <p className="text-sm font-semibold text-ink-700">✅ 법정 금어기가 없는 어종이에요</p>
        )}
        {season.regionNote && (
          <p className="text-xs text-ink-500">※ {season.regionNote}</p>
        )}
      </div>

      {/* ── 포획금지체장 · 생태 · 시즌 · 서식지 (구분선으로 나눈 목록) ── */}
      <dl className="flex flex-col divide-y divide-ink-200 border-y border-ink-200 text-sm">
        <InfoRow label="📏 금지체장">
          {minSize ? (
            <>
              <span className="font-semibold text-caution-800">
                {minSize.measure} {minSize.value}
                {minSize.unit} 이하는 방류
              </span>
              {minSize.note && (
                <span className="block text-xs text-ink-500">
                  ※ {minSize.note}
                </span>
              )}
            </>
          ) : (
            "법정 금지체장 없음"
          )}
        </InfoRow>

        <InfoRow label="🌊 생태">{species.eco}</InfoRow>
        <InfoRow label="📅 시즌">{species.season}</InfoRow>
        <InfoRow label="📍 서식지">{species.habitat}</InfoRow>
      </dl>

      {/* ── 추천 채비 ── */}
      <section className="text-sm">
        <h3 className="text-base font-bold text-ink-900">🎣 추천 채비</h3>
        <dl className="mt-2 flex flex-col gap-1.5">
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
        <p className="mt-1">
          법령은 바뀔 수 있으니 출조 전 최신 고시를 꼭 확인하세요.
        </p>
      </footer>

      {/* ── AI 초안 고지 (README "AI 생성 정보 고지"와 같은 내용) ── */}
      <p className="text-xs text-ink-500">생태·채비 정보는 AI가 작성한 초안을 검수한 참고 정보예요.</p>
    </article>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="py-3">
      <dt className="font-semibold text-ink-700">{label}</dt>
      <dd className="mt-0.5 text-ink-800">{children}</dd>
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
