// GET /api/region?lat=36.74&lng=126.29
// 위도·경도를 카카오 "좌표 → 행정구역" API로 보내서 시·도 / 시·군·구로 바꿔 줍니다.
// 응답: { province: "충청남도", city: "태안군", region: "충청남도 태안군" }
//  - 이름은 data/regions.json(기록 화면 드롭다운)에 있는 이름으로 맞춤 ("포항시 남구" → "포항시")
// 카카오 REST API 키(KAKAO_REST_API_KEY)는 서버에서만 쓰고 브라우저로 보내지 않습니다.

import { cityFromKakao, normalizeProvince } from "@/lib/regions";

const KAKAO_URL = "https://dapi.kakao.com/v2/local/geo/coord2regioncode.json";

type KakaoRegionDoc = {
  region_type: "B" | "H"; // B: 법정동, H: 행정동
  address_name: string;
  region_1depth_name: string; // 시·도 (예: 충청남도)
  region_2depth_name: string; // 시·군·구 (예: 태안군)
  region_3depth_name: string; // 읍·면·동
};

export async function GET(request: Request) {
  const apiKey = process.env.KAKAO_REST_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "서버에 카카오 API 키가 설정되지 않았어요." }, { status: 500 });
  }

  // 1) 주소창의 ?lat=...&lng=... 꺼내서 숫자인지 확인
  const { searchParams } = new URL(request.url);
  const lat = Number(searchParams.get("lat"));
  const lng = Number(searchParams.get("lng"));
  const valid =
    searchParams.has("lat") && searchParams.has("lng") &&
    Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  if (!valid) {
    return Response.json({ error: "위치 정보가 올바르지 않아요." }, { status: 400 });
  }

  // 2) 카카오에 물어보기 (카카오는 x = 경도, y = 위도 순서)
  let res: Response;
  try {
    res = await fetch(`${KAKAO_URL}?x=${lng}&y=${lat}`, {
      headers: { Authorization: `KakaoAK ${apiKey}` },
    });
  } catch (error) {
    console.error("[region] 카카오 연결 실패:", error);
    return Response.json({ error: "지역명 서버에 연결하지 못했어요." }, { status: 502 });
  }
  if (!res.ok) {
    console.error("[region] 카카오 오류:", res.status, await res.text());
    return Response.json({ error: "지역명을 가져오지 못했어요." }, { status: 502 });
  }

  // 3) 결과에서 "시·도 + 시·군·구"만 사용 (지역별로 묶어 보기 좋은 단위)
  const data: { documents?: KakaoRegionDoc[] } = await res.json();
  const doc = data.documents?.find((d) => d.region_type === "H") ?? data.documents?.[0];

  // 바다 한가운데 좌표 등은 결과가 비어 있을 수 있음 → 모두 null
  const province = doc ? normalizeProvince(doc.region_1depth_name) : null;
  const city = doc && province ? cityFromKakao(province, doc.region_2depth_name) : null;
  const region = [province, city].filter(Boolean).join(" ");

  return Response.json({ province, city, region: region || null });
}
