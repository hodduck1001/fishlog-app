// 홈 화면 ( / ): 앱 이름 + 소제목, 주요 행동(어종 판별) 하나, 나머지 두 기능은 구분선 줄로
import Link from "next/link";
import { Sheet } from "@/components/page-shell";

const ROWS = [
  { href: "/spots", title: "📍 포인트 추천", desc: "물때와 이동 시간으로 고른 낚시 포인트 3곳" },
  { href: "/log", title: "📒 낚시 일지", desc: "잡은 고기를 사진과 함께 기록하고 통계로 보기" },
];

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-md pt-12 pb-10 text-ink-900">
      <header className="px-4 pb-6">
        <h1 className="text-3xl font-bold">피쉬로그</h1>
        <p className="mt-1 text-sm font-semibold text-sea-700">낚시꾼의 조과 노트</p>
        <p className="mt-4 text-ink-600">사진 한 장으로 어종을 알아보고, 금어기·금지체장까지 바로 확인하세요.</p>
      </header>
      <Sheet>
        <Link
          href="/identify"
          className="flex h-14 w-full items-center justify-center rounded-lg bg-coral-400 text-lg font-bold text-ink-950 active:bg-coral-500"
        >
          📷 어종 판별하기
        </Link>
        <ul className="mt-5 divide-y divide-ink-200 border-t border-ink-200">
          {ROWS.map((r) => (
            <li key={r.href}>
              <Link href={r.href} className="flex items-center justify-between gap-3 py-4 active:bg-ink-50">
                <span>
                  <span className="block text-lg font-bold">{r.title}</span>
                  <span className="mt-1 block text-sm text-ink-600">{r.desc}</span>
                </span>
                <span aria-hidden className="text-2xl text-ink-400">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Sheet>
    </main>
  );
}
