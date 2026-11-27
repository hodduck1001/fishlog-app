// 홈 화면 ( / )
import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-sky-50 text-slate-900">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-6 px-4 py-16 text-center">
        <div className="text-6xl">🐟</div>
        <div>
          <h1 className="text-3xl font-bold">피쉬로그</h1>
          <p className="mt-2 text-slate-600">
            사진 한 장으로 어종을 알아보고,
            <br />
            금어기·금지체장까지 바로 확인하세요.
          </p>
        </div>
        <div className="flex w-full flex-col gap-3">
          <Link
            href="/identify"
            className="flex h-14 w-full items-center justify-center rounded-xl bg-sky-600 text-lg font-bold text-white shadow active:bg-sky-700"
          >
            📷 어종 판별하기
          </Link>
          <Link
            href="/spots"
            className="flex h-14 w-full items-center justify-center rounded-xl border-2 border-sky-600 bg-white text-lg font-bold text-sky-700 shadow active:bg-sky-50"
          >
            📍 포인트 추천
          </Link>
          <Link
            href="/log"
            className="flex h-14 w-full items-center justify-center rounded-xl border-2 border-sky-600 bg-white text-lg font-bold text-sky-700 shadow active:bg-sky-50"
          >
            📒 낚시 일지
          </Link>
        </div>
      </main>
    </div>
  );
}
