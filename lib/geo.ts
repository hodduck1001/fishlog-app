// 위치 계산 도우미.

export type LatLng = { lat: number; lng: number };

/**
 * 두 좌표 사이의 직선거리(km) — haversine 공식.
 * 지구를 반지름 6371km인 공으로 보고, 위도·경도 차이로 구면 위의 최단거리를 계산합니다.
 * (실제 도로 거리가 아니라 "직선거리"라는 점을 화면에도 표시합니다)
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
