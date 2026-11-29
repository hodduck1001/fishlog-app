// 물때 설명 (카드의 ⓘ 팝업과 AI 공략법 프롬프트가 같이 씀)
// 바다낚시지수 API의 물때(tdlvHrCn) 값은 "대조기" / "중조기" / "소조기" 세 가지 (2026-11-27 실제 응답으로 확인)
//
// 화면·툴팁·AI 문장 표기 (2026-11-29 요청): 괄호 앞이 낚시인이 쓰는 말
//   대조기 → "사리(대조기)"   소조기 → "조금(소조기)"   중조기 → "중간 물때"
// API 값("대조기")은 그대로 받아 두고, 보여 줄 때만 tideLabel()로 바꿈

export type TideKind = "대조기" | "중조기" | "소조기";

/** 물때 세 종류의 표기 (화면·툴팁·AI 공용) */
export const TIDE_LABEL: Record<TideKind, string> = {
  대조기: "사리(대조기)",
  소조기: "조금(소조기)",
  중조기: "중간 물때",
};

export const TIDE_INFO: { kind: TideKind; title: string; text: string }[] = [
  {
    kind: "대조기",
    title: TIDE_LABEL.대조기,
    text: "물살이 가장 빠른 시기. 갯바위 감성돔·농어에 좋지만 선상 바닥낚시는 채비가 흘러 어려울 수 있어요.",
  },
  {
    kind: "소조기",
    title: TIDE_LABEL.소조기,
    text: "물살이 약한 시기. 주꾸미·갑오징어·우럭 선상 바닥낚시에 유리해요.",
  },
  {
    kind: "중조기",
    title: TIDE_LABEL.중조기,
    text: "물살이 점점 세지거나 약해지는 중이에요.",
  },
];

/**
 * 음력 물때 이름(lib/mulddae.ts) 표기: "조금" → "조금(소조기)", 나머지("7물", "무시")는 그대로
 * (화면에서 쓰므로 음력 계산 라이브러리를 끌어오지 않게 이 파일에 둠)
 */
export function mulddaeLabel(name: string): string {
  return name === "조금" ? TIDE_LABEL.소조기 : name;
}

/** API 물때 값 → 화면 표기 ("대조기" → "사리(대조기)"). 세 종류가 아니면 받은 글자 그대로 */
export function tideLabel(tide: string | null): string | null {
  const kind = getTideKind(tide);
  return kind ? TIDE_LABEL[kind] : tide;
}

/** API 물때 값 → 세 종류 중 하나 ("사리", "조금" 같은 말로 와도 알아봄) */
export function getTideKind(tide: string | null): TideKind | null {
  if (!tide) return null;
  if (tide.includes("대조") || tide.includes("사리")) return "대조기";
  if (tide.includes("소조") || tide.includes("조금")) return "소조기";
  if (tide.includes("중조")) return "중조기";
  return null;
}

/** AI에게 줄 물때 뜻 (물살 세기) */
export function tideMeaning(tide: string | null): string | null {
  const kind = getTideKind(tide);
  return TIDE_INFO.find((t) => t.kind === kind)?.text ?? null;
}
