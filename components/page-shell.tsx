// 화면 공통 틀: 하늘색 배경 위에 제목, 그 아래 흰 내용 면 한 장.
// (내용마다 카드를 여러 개 띄우는 대신 면 하나 — PRODUCT.md "둥근 카드+그림자 남발 금지")
// /identify, /spots, /log, /log/new, /log/[id]/edit 가 같이 씁니다. 홈은 Sheet만 씀.

import Link from "next/link";

type Props = {
  title: string;
  description?: string;
  back?: { href: string; label: string };
  action?: React.ReactNode; // 제목 오른쪽 (예: /log의 "+ 기록하기")
  children: React.ReactNode;
};

export default function PageShell({
  title,
  description,
  back = { href: "/", label: "홈으로" },
  action,
  children,
}: Props) {
  return (
    <main className="mx-auto w-full max-w-md pt-4 pb-10 text-ink-900">
      <header className="px-4 pb-4">
        <Link
          href={back.href}
          className="-ml-1 inline-flex min-h-10 items-center px-1 text-sm font-semibold text-sea-700"
        >
          ← {back.label}
        </Link>
        <div className="mt-1 flex items-center justify-between gap-3">
          <h1 className="text-2xl font-bold">{title}</h1>
          {action}
        </div>
        {description && <p className="mt-1 text-sm text-ink-600">{description}</p>}
      </header>
      <Sheet>{children}</Sheet>
    </main>
  );
}

/** 흰 내용 면 (그림자 없이 연한 테두리만) */
export function Sheet({ children }: { children: React.ReactNode }) {
  return <div className="mx-3 rounded-lg border border-ink-200 bg-surface px-4 py-5 sm:mx-0">{children}</div>;
}
