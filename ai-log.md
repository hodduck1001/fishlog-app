## 2026-11-22
- Claude(채팅): 기획, 기술스택 선정, 개발환경 설정 안내
- Claude Code: 기능 1 "AI 어종 판별" 구현 — /identify 페이지(사진 촬영·업로드, 브라우저에서 1024px JPEG 축소, 미리보기, 분석 로딩)와 홈의 "어종 판별하기" 버튼
- Claude Code: /api/identify 서버 라우트 — Claude(claude-sonnet-5-5)가 species.json 15종 안에서만 후보 최대 3개를 JSON으로 답하게 함, API 키는 서버에만 보관
- Claude Code: 결과 화면 — 확신도 0.6 미만이면 후보 선택, 어종 카드(생태·시즌·채비), 금어기는 코드로 오늘 날짜와 비교해 빨강/노랑 표시, 금지체장·법령 출처·AI 오류 가능 배지
