"use client";
// 수정할 기록을 Supabase에서 불러와서, 기존 값이 채워진 입력 폼(CatchForm)을 보여줍니다.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { fetchCatchById, type Catch } from "@/lib/catches";
import CatchForm from "../../catch-form";

type LoadState =
  | { status: "loading" }
  | { status: "notfound" }
  | { status: "error"; message: string }
  | { status: "done"; item: Catch; loadId: number };

export default function EditCatch({ id }: { id: string }) {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  const loadCount = useRef(0);

  // 화면이 보일 때마다 최신 기록을 불러옴
  useEffect(() => {
    let cancelled = false;
    const loadId = ++loadCount.current;
    fetchCatchById(id)
      .then((item) => {
        if (cancelled) return;
        setState(item ? { status: "done", item, loadId } : { status: "notfound" });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setState({
            status: "error",
            message: err instanceof Error ? err.message : "기록을 불러오지 못했어요.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (state.status === "loading") {
    return <p className="mt-10 text-center text-slate-500">불러오는 중…</p>;
  }
  if (state.status === "notfound") {
    return (
      <div className="mt-6 rounded-xl bg-white p-4 text-sm text-slate-700 shadow-sm">
        기록을 찾을 수 없어요. 이미 삭제됐을 수 있어요.{" "}
        <Link href="/log" className="text-sky-700 underline">
          일지로 돌아가기
        </Link>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
        😥 {state.message}
      </div>
    );
  }

  // 새로 불러올 때마다 key가 바뀌어 폼이 최신 값으로 다시 만들어짐
  return <CatchForm key={state.loadId} initial={state.item} />;
}
