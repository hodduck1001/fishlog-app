"use client";
// "카메라로 찍기 / 앨범에서 고르기" 버튼 한 쌍. 사진을 고르면 onSelect(파일)을 불러 줍니다.
// /identify, /log/new 에서 같이 사용합니다.

type Props = {
  onSelect: (file: File) => void;
  disabled?: boolean;
};

export default function PhotoPicker({ onSelect, disabled }: Props) {
  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // 같은 사진을 다시 골라도 동작하도록 초기화
    if (file) onSelect(file);
  }

  return (
    <div className="grid grid-cols-2 gap-2">
      {/* capture="environment" → 휴대폰에서 후면 카메라가 바로 열림 */}
      <label className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-sea-500 bg-sea-100 font-semibold text-sea-900 active:bg-sea-200 has-[:disabled]:opacity-50">
        📷 카메라로 찍기
        <input
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleChange}
          disabled={disabled}
        />
      </label>
      <label className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-sea-500 bg-surface font-semibold text-sea-800 active:bg-sea-50 has-[:disabled]:opacity-50">
        🖼️ 앨범에서 고르기
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleChange}
          disabled={disabled}
        />
      </label>
    </div>
  );
}
