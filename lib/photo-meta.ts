// 사진 파일 속 EXIF(촬영 정보)에서 "찍은 날짜"와 "GPS 위치"를 꺼내는 함수.
// ⚠️ 1024px로 줄인 사진에는 EXIF가 남지 않으므로, 반드시 "원본 파일"로 불러야 합니다.

export type PhotoMeta = {
  takenAt: Date | null; // 촬영 날짜·시각 (없으면 null)
  gps: { lat: number; lng: number } | null; // 위치 (없으면 null)
};

export async function readPhotoMeta(file: File): Promise<PhotoMeta> {
  try {
    // exifr 라이브러리는 필요할 때만 불러옴 (처음 화면 로딩을 가볍게)
    const exifr = (await import("exifr")).default;

    const [tags, gps] = await Promise.all([
      exifr.parse(file, ["DateTimeOriginal", "CreateDate"]).catch(() => null),
      exifr.gps(file).catch(() => null),
    ]);

    const date: unknown = tags?.DateTimeOriginal ?? tags?.CreateDate;
    const takenAt =
      date instanceof Date && !Number.isNaN(date.getTime()) ? date : null;

    const hasGps =
      gps != null &&
      Number.isFinite(gps.latitude) &&
      Number.isFinite(gps.longitude) &&
      !(gps.latitude === 0 && gps.longitude === 0); // (0,0)은 잘못된 값인 경우가 많음

    return {
      takenAt,
      gps: hasGps ? { lat: gps.latitude, lng: gps.longitude } : null,
    };
  } catch {
    // EXIF가 아예 없거나 읽을 수 없는 사진 → 직접 입력하도록 null 반환
    return { takenAt: null, gps: null };
  }
}
