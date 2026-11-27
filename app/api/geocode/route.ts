// GET /api/geocode?query=태안
// 지역·장소 이름을 카카오 "키워드로 장소 검색" API로 좌표(위도·경도)로 바꿉니다.
// 위치 권한을 거부했을 때 직접 입력한 지역, 또는 "태안 근처"처럼 문장 속 지명에 사용.
// 카카오 REST API 키는 서버에서만 사용합니다.
//
// ⚠️ 2026-11-27 버그 수정: "제주도"를 키워드 검색하면 카카오의 '섬' 장소(제주시 오등동 산 182,
//    한라산 자락)가 나옴 → 그 좌표에는 도로가 없어서 차 길찾기가 전부 실패했음.
//    그래서 "제주도·강릉·태안"처럼 지역 이름이거나 섬·산이 나오면,
//    주소 검색으로 그 시·군(또는 읍·면)의 중심(시청·군청 부근) 좌표를 대신 씀.

const KAKAO_URL = "https://dapi.kakao.com/v2/local/search/keyword.json";
const ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json";

type KakaoPlace = {
  place_name: string;
  address_name: string;
  category_name: string; // "여행 > 관광,명소 > 섬"
  x: string; // 경도
  y: string; // 위도
};

/**
 * 검색 결과 좌표 대신 지역 중심을 쓸지, 쓴다면 어느 지역인지.
 *  - 입력이 지역 이름("강릉", "제주도", "부산 기장")이면 → 시·군 ("강원특별자치도 강릉시")
 *  - 결과가 섬·산처럼 넓은 자연 지형이면 → 읍·면 ("충남 태안군 안면읍")
 *  - 그 밖의 장소("대천항", "속초해수욕장")는 그 좌표 그대로 → null
 */
function regionToCenter(query: string, place: KakaoPlace): string | null {
  const tokens = place.address_name.split(" ");
  const word = (query.trim().split(/\s+/).pop() ?? "").replace(
    /(특별자치도|특별자치시|광역시|특별시|도|시|군|구)$/,
    "",
  );
  if (word && tokens.slice(0, 2).some((t) => t.startsWith(word))) {
    return tokens.slice(0, 2).join(" ");
  }
  if (/> (섬|산)$/.test(place.category_name)) return tokens.slice(0, 3).join(" ");
  return null;
}

/** 주소(지역) 검색으로 그 지역의 중심 좌표 */
async function findRegionCenter(region: string, apiKey: string): Promise<{ lat: number; lng: number } | null> {
  try {
    const res = await fetch(`${ADDRESS_URL}?${new URLSearchParams({ query: region })}`, {
      headers: { Authorization: `KakaoAK ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    const doc = ((await res.json()) as { documents?: { x: string; y: string }[] }).documents?.[0];
    return doc ? { lat: Number(doc.y), lng: Number(doc.x) } : null;
  } catch {
    return null;
  }
}

export async function GET(request: Request) {
  const apiKey = process.env.KAKAO_REST_API_KEY;
  if (!apiKey) {
    return Response.json({ error: "서버에 카카오 API 키가 설정되지 않았어요." }, { status: 500 });
  }

  const query = new URL(request.url).searchParams.get("query")?.trim() ?? "";
  if (!query || query.length > 50) {
    return Response.json({ error: "지역 이름을 입력해 주세요." }, { status: 400 });
  }

  let res: Response;
  try {
    res = await fetch(`${KAKAO_URL}?${new URLSearchParams({ query, size: "1" })}`, {
      headers: { Authorization: `KakaoAK ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    console.error("[geocode] 카카오 연결 실패:", error);
    return Response.json({ error: "지역 검색 서버에 연결하지 못했어요." }, { status: 502 });
  }
  if (!res.ok) {
    console.error("[geocode] 카카오 오류:", res.status, await res.text());
    return Response.json({ error: "지역을 검색하지 못했어요." }, { status: 502 });
  }

  const data: { documents?: KakaoPlace[] } = await res.json();
  const place = data.documents?.[0];
  if (!place) {
    return Response.json(
      { error: `"${query}" 위치를 찾지 못했어요. 시·군 이름으로 다시 입력해 주세요. (예: 태안, 여수)` },
      { status: 404 },
    );
  }

  // 키워드 검색은 "태안" → "천리포수목원"처럼 그 지역의 대표 장소를 돌려줌.
  // 지역 이름이면 시·군 중심 좌표로 바꾸고, 화면 이름은 "태안 (충남 태안군)"처럼 표시
  const centerRegion = regionToCenter(query, place);
  const center = centerRegion ? await findRegionCenter(centerRegion, apiKey) : null;
  const region = place.address_name.split(" ").slice(0, 2).join(" ");
  return Response.json({
    lat: center?.lat ?? Number(place.y),
    lng: center?.lng ?? Number(place.x),
    label: region ? `${query} (${region})` : query,
  });
}
