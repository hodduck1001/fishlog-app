"use client";
// 카카오맵: 내 위치(빨간 마커) + 추천 포인트(또는 출항지)를 번호 마커로 표시.
// 카카오 지도 JavaScript SDK는 브라우저에서 <script>로 불러옵니다.
// NEXT_PUBLIC_KAKAO_JS_KEY는 공개용 키이고, 카카오가 "등록된 사이트 도메인"에서만 동작하게 막아 줍니다.

import { useEffect, useRef, useState } from "react";
import type { RecommendedSpot, UserLocation } from "@/lib/spots-types";

/** 지도에 올릴 장소 (추천 포인트, 또는 출항지를 이 모양으로 바꿔서) */
export type MapPlace = Pick<RecommendedSpot, "rank" | "lat" | "lng" | "pointName">;

// ── 카카오 SDK에서 쓰는 부분만 타입으로 정의 ──
type KLatLng = object;
type KMap = { setBounds(bounds: KBounds): void; setCenter(p: KLatLng): void; setLevel(n: number): void };
type KBounds = { extend(p: KLatLng): void };
type KakaoMaps = {
  load(callback: () => void): void;
  LatLng: new (lat: number, lng: number) => KLatLng;
  LatLngBounds: new () => KBounds;
  Map: new (el: HTMLElement, options: { center: KLatLng; level: number }) => KMap;
  CustomOverlay: new (options: {
    map: KMap;
    position: KLatLng;
    content: HTMLElement;
    yAnchor?: number;
    zIndex?: number;
  }) => { setMap(map: KMap | null): void };
};
declare global {
  interface Window {
    kakao?: { maps: KakaoMaps };
  }
}

let sdkPromise: Promise<KakaoMaps> | null = null;

/** SDK를 한 번만 불러오기 */
function loadKakaoMaps(): Promise<KakaoMaps> {
  if (sdkPromise) return sdkPromise;
  sdkPromise = new Promise((resolve, reject) => {
    const key = process.env.NEXT_PUBLIC_KAKAO_JS_KEY;
    if (!key) return reject(new Error("NEXT_PUBLIC_KAKAO_JS_KEY가 없어요"));
    const script = document.createElement("script");
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${key}&autoload=false`;
    script.async = true;
    script.onload = () => {
      if (!window.kakao?.maps) return reject(new Error("카카오맵을 불러오지 못했어요"));
      window.kakao.maps.load(() => resolve(window.kakao!.maps));
    };
    script.onerror = () => reject(new Error("카카오맵 스크립트를 불러오지 못했어요"));
    document.head.appendChild(script);
  });
  sdkPromise.catch(() => {
    sdkPromise = null; // 실패하면 다음에 다시 시도할 수 있게
  });
  return sdkPromise;
}

/** 지도 위에 올릴 마커 모양 (HTML 요소) */
function makeMarker(text: string, color: string, title: string): HTMLElement {
  const el = document.createElement("div");
  el.title = title;
  el.textContent = text;
  el.style.cssText = `min-width:28px;height:28px;padding:0 6px;border-radius:14px;background:${color};
    color:#fff;font:700 13px/28px "Pretendard Variable",Pretendard,sans-serif;font-variant-numeric:tabular-nums;text-align:center;border:2px solid #fff;
    box-shadow:0 1px 4px rgba(0,0,0,.4);white-space:nowrap;`;
  return el;
}

export default function KakaoMap({
  me,
  spots,
  label = "추천 포인트",
}: {
  me: UserLocation | null;
  spots: MapPlace[];
  label?: string; // 범례에 쓰는 이름
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const overlays: { setMap(map: KMap | null): void }[] = [];

    loadKakaoMaps()
      .then((maps) => {
        if (cancelled || !containerRef.current) return;
        const first = spots[0] ?? me;
        const map = new maps.Map(containerRef.current, {
          center: new maps.LatLng(first?.lat ?? 36.5, first?.lng ?? 127.8),
          level: 10,
        });
        const bounds = new maps.LatLngBounds();

        spots.forEach((s) => {
          const pos = new maps.LatLng(s.lat, s.lng);
          bounds.extend(pos);
          overlays.push(
            new maps.CustomOverlay({
              map,
              position: pos,
              content: makeMarker(String(s.rank), "#128185", s.pointName),
              yAnchor: 0.5,
              zIndex: 3,
            }),
          );
        });
        if (me) {
          const pos = new maps.LatLng(me.lat, me.lng);
          bounds.extend(pos);
          overlays.push(
            new maps.CustomOverlay({
              map,
              position: pos,
              content: makeMarker(me.source === "gps" ? "내 위치" : me.label, "#3d4c5b", me.label),
              yAnchor: 0.5,
              zIndex: 4,
            }),
          );
        }
        if (spots.length + (me ? 1 : 0) > 1) map.setBounds(bounds);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "지도를 불러오지 못했어요");
        // 개발자용 안내는 화면 대신 콘솔에 (지도 키에 이 사이트 도메인이 등록돼 있어야 함)
        console.warn("카카오 지도를 불러오지 못했어요. Kakao Developers 콘솔에 이 사이트 도메인이 등록돼 있는지 확인하세요.", err);
      });

    return () => {
      cancelled = true;
      overlays.forEach((o) => o.setMap(null));
    };
  }, [me, spots]);

  if (error) {
    return (
      <div className="rounded-md border border-ink-200 p-4 text-center text-sm text-ink-600">
        🗺️ 지도를 불러오지 못했어요.
        <span className="mt-1 block text-xs text-ink-500">추천 목록은 아래에서 그대로 볼 수 있어요. 잠시 뒤 새로고침해 보세요.</span>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-md border border-ink-200">
      <div ref={containerRef} className="h-72 w-full bg-ink-100" />
      <p className="border-t border-ink-200 bg-surface px-3 py-2 text-xs text-ink-500">
        <span className="font-semibold text-ink-700">●</span> {me?.label ?? "내 위치"} ·{" "}
        <span className="font-semibold text-sea-600">①②③</span> {label}
      </p>
    </div>
  );
}
