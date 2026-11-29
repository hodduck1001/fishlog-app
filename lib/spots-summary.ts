// "이렇게 이해했어요" 한 줄 요약 만들기 (서버의 /api/spots/parse와
// 화면의 "조건 늘려서 다시 찾기" 버튼이 같이 씀)
// 예: "참돔 · 11/27(금)~11/29(일) · 갯바위 루어 · 강릉 출발 · 이동 1시간 이내"

import { formatDateKeyShort } from "@/lib/date-utils";
import { formatLimit } from "@/lib/travel";
import type { SpotRequest } from "@/lib/spots-types";

export function summarizeRequest(req: Omit<SpotRequest, "summary">, speciesName: string): string {
  const dates =
    req.dates.length === 1
      ? formatDateKeyShort(req.dates[0])
      : `${formatDateKeyShort(req.dates[0])}~${formatDateKeyShort(req.dates[req.dates.length - 1])}`;
  // 낚시 방식 + 낚시법: "갯바위 루어", "선상", 둘 다 상관없으면 "갯바위·방파제·선상"
  const type = req.fishingType === "상관없음" ? "갯바위·방파제·선상" : req.fishingType;
  const style = req.technique === "상관없음" ? type : `${type} ${req.technique}`;
  const time = { any: "", morning: " · 오전", afternoon: " · 오후", night: " · 밤낚시" }[req.timeOfDay];
  const limit = formatLimit({ minutes: req.maxTravelMinutes, km: req.maxDistanceKm });
  // 이동 조건이 있으면 그 지명은 "출발지", 없으면 "근처에서 찾을 곳"
  const where =
    req.locationIntent === "named_place"
      ? `${req.placeName} ${limit ? "출발" : "근처"}`
      : req.locationIntent === "nearby"
        ? "내 주변"
        : "전국";
  return `${speciesName} · ${dates} · ${style}${time} · ${where}${limit ? ` · ${limit}` : ""}`;
}
