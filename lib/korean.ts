// 한국어 조사 붙이기: 마지막 글자에 받침이 있으면 "은/을", 없으면 "는/를"
// 예) withTopic("넙치") → "넙치는", withObject("조피볼락") → "조피볼락을"

function hasFinalConsonant(word: string): boolean {
  const last = word.charCodeAt(word.length - 1);
  const isHangul = last >= 0xac00 && last <= 0xd7a3;
  return isHangul && (last - 0xac00) % 28 !== 0;
}

/** 은/는 */
export function withTopic(word: string): string {
  return word + (hasFinalConsonant(word) ? "은" : "는");
}

/** 을/를 */
export function withObject(word: string): string {
  return word + (hasFinalConsonant(word) ? "을" : "를");
}
