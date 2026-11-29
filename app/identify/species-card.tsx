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
    <article className="flex flex-col gap-4 rounded-xl bg-white p-4 shadow-sm">
      {/* ── 이름 ── */}
      <header>
        <h2 className="text-xl font-bold">{species.name_ko}</h2>
        {species.aliases.length > 0 && (
          <p className="text-sm text-slate-600">
            다른 이름: {species.aliases.join(", ")}
          </p>
        )}
        <p className="text-xs italic text-slate-400">
          {species.scientific_name}
        </p>
      </header>

      {/* ── 별도 법적 주의사항 (special_note가 있는 어종만) ── */}
      <SpecialNoteBox note={species.special_note} />

      {/* ── 금어기 (코드로 계산) ── */}
      <div className="flex flex-col gap-2">
        {season.inPeriod && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">
            <p className="font-bold">🚫 지금은 금어기예요! 잡으면 안 돼요.</p>
            <p className="mt-1">금어기: {season.periodText}</p>
          </div>
        )}
        {season.needsCheck && (
          <div className="rounded-lg border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-900">
            <p className="font-bold">⚠️ 지역·고시에 따라 다름, 확인 필요</p>
            {season.periodText && !season.inPeriod && (
              <p className="mt-1">기본 금어기: {season.periodText}</p>
            )}
          </div>
        )}
        {!season.inPeriod && !season.needsCheck && !season.noRule && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            ✅ 오늘은 금어기가 아니에요 (금어기: {season.periodText})
          </div>
        )}
        {season.noRule && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
            ✅ 법정 금어기가 없는 어종이에요
          </div>
        )}
        {season.regionNote && (
          <p className="text-xs text-slate-500">※ {season.regionNote}</p>
        )}
      </div>

      {/* ── 포획금지체장 ── */}
      <InfoRow label="📏 금지체장">
        {minSize ? (
          <>
            <span className="font-semibold text-red-700">
              {minSize.measure} {minSize.value}
              {minSize.unit} 이하는 방류
            </span>
            {minSize.note && (
              <span className="block text-xs text-slate-500">
                ※ {minSize.note}
              </span>
            )}
          </>
        ) : (
          "법정 금지체장 없음"
        )}
      </InfoRow>

      {/* ── 생태·시즌 ── */}
      <InfoRow label="🌊 생태">{species.eco}</InfoRow>
      <InfoRow label="📅 시즌">{species.season}</InfoRow>
      <InfoRow label="📍 서식지">{species.habitat}</InfoRow>

      {/* ── 추천 채비 ── */}
      <section className="rounded-lg bg-sky-50 p-3 text-sm">
        <h3 className="font-bold text-sky-900">🎣 추천 채비</h3>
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
      <footer className="border-t border-slate-100 pt-3 text-xs text-slate-500">
        <p>
          금어기·금지체장 출처:{" "}
          <a
            href={SPECIES_META.legal_source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-700 underline"
          >
            수산자원관리법 시행령 (국가법령정보센터)
          </a>
        </p>
        <p>확인일: {SPECIES_META.checked_at}</p>
        <p className="mt-1">
          법령은 바뀔 수 있으니 출조 전 최신 고시를 꼭 확인하세요.
        </p>
      </footer>
    </article>
  );
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-sm">
      <p className="font-semibold text-slate-700">{label}</p>
      <p className="mt-0.5 text-slate-800">{children}</p>
    </div>
  );
}

function RigItem({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="w-12 shrink-0 font-semibold text-sky-800">{label}</dt>
      <dd className="text-slate-800">{children}</dd>
    </div>
  );
}
