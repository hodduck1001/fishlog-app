// species.json의 special_note(수산자원관리법 외 별도 법적 주의사항)를 보여주는 주황색 박스.
// 값이 없으면 아무것도 그리지 않습니다. 어종 정보 카드(/identify)와 기록 화면(/log/new)에서 함께 사용.

export default function SpecialNoteBox({ note }: { note?: string | null }) {
  if (!note) return null;
  return (
    <div className="rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm text-orange-900">
      <p className="font-bold">⚠️ 주의</p>
      <p className="mt-1">{note}</p>
    </div>
  );
}
