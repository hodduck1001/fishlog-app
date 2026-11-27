// 브라우저에서 사진을 "긴 변 1024px JPEG"로 줄이는 함수.
// 휴대폰 원본 사진은 수 MB라 그대로 보내면 느리고 비싸서, 업로드 전에 줄여서 보냅니다.

const MAX_SIDE = 1024;
const JPEG_QUALITY = 0.85;

export type ResizedImage = {
  /** 미리보기용 (img 태그의 src에 바로 넣을 수 있는 "data:image/jpeg;base64,..." 문자열) */
  dataUrl: string;
  /** 서버로 보낼 순수 base64 (앞의 "data:...;base64," 부분을 뗀 것) */
  base64: string;
  /** 사진 저장소(Supabase Storage)에 올릴 파일 데이터 */
  blob: Blob;
};

export async function resizeImage(file: File): Promise<ResizedImage> {
  // 1) 파일을 <img>로 읽기
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);

    // 2) 긴 변이 1024px이 되도록 비율 계산 (원래 더 작으면 그대로)
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const width = Math.round(img.width * scale);
    const height = Math.round(img.height * scale);

    // 3) canvas에 줄여서 그리기
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas를 사용할 수 없어요");
    ctx.drawImage(img, 0, 0, width, height);

    // 4) JPEG로 변환 (+ base64·Blob 만들기)
    const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
    return fromDataUrl(dataUrl);
  } finally {
    URL.revokeObjectURL(objectUrl); // 메모리 정리
  }
}

/**
 * 이미 줄여 둔 JPEG data URL → ResizedImage (base64·Blob 다시 만들기)
 * /identify에서 넘겨받은 사진을 /log/new에서 다시 올리지 않고 그대로 쓰기 위함
 */
export function fromDataUrl(dataUrl: string): ResizedImage {
  const base64 = dataUrl.split(",")[1] ?? "";
  // base64 글자 → 실제 바이트 → Blob(파일)로 변환
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  const blob = new Blob([bytes], { type: "image/jpeg" });
  return { dataUrl, base64, blob };
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("이미지를 읽을 수 없어요"));
    img.src = src;
  });
}
