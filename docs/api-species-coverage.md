# 바다낚시지수 API 어종 지원 현황

> 확인일: 2026-11-27 · 확인한 사람: Claude Code (피쉬로그 개발 중 실제 API 호출)
> 매칭표 갱신: 2026-11-29 (species.json 18종 → 34종, 벵에돔 연결), 2026-11-30 (34종 → 50종, 열기(불볼락) 연결)
> 코드에서 쓰는 매칭표: [`lib/api-species-map.ts`](../lib/api-species-map.ts)

## 1. 확인 방법

국립해양조사원 바다낚시지수 API(`GetFcstFishingApiServicev2`)를 아래 조건으로 **전체 페이지** 조회했습니다.

| 항목 | 값 |
|---|---|
| gubun | `갯바위`, `선상` 각각 |
| reqDate | `20261127` (오늘) |
| numOfRows | 300 (최대값) |
| 페이지 | 끝까지 (각 7페이지) |

| gubun | 전체 줄 수 | 페이지 | 예보 지점 | 예보 날짜 |
|---|---|---|---|---|
| 갯바위 | 1,990 | 7 | 49곳 | 11/27 ~ 12/3 (7일) |
| 선상 | 1,990 | 7 | 49곳 | 11/27 ~ 12/3 (7일) |

참고
- `reqDate`를 오늘로 넣어도 **오늘부터 7일치**가 모두 옵니다.
- 갯바위와 선상 응답은 어종·지점·줄 수가 **완전히 같았습니다**.

## 2. 응답에 나온 어종명 (중복 제거)

| API 어종명 | 줄 수 | 예보 지점 수 | 비고 |
|---|---|---|---|
| 감성돔 | 260 | 26 | |
| 우럭 | 260 | 26 | |
| 농어 | 200 | 20 | |
| 돌돔 | 190 | 19 | |
| 벵에돔 | 180 | 18 | |
| 참돔 | 170 | 17 | |
| 볼락 | 140 | 14 | |
| 열기 | 100 | 10 | 불볼락. 볼락과 다른 종 |
| 기타어종 | 340 | 34 | 특정 어종이 아닌 지수 |
| `-` | 150 | 15 | 예보 없음 |

특정 어종은 **8가지**입니다 (감성돔·우럭·농어·돌돔·벵에돔·참돔·볼락·열기). 줄 수와 지점 수는 갯바위·선상이 똑같습니다.

## 3. API 어종명 ↔ species.json 매칭표

| API 어종명 | species.json id | 앱 어종 이름 | 연결 |
|---|---|---|---|
| 감성돔 | `black-seabream` | 감성돔 | ✅ |
| 참돔 | `red-seabream` | 참돔 | ✅ |
| 돌돔 | `rock-bream` | 돌돔 | ✅ |
| 농어 | `seabass` | 농어 | ✅ |
| 우럭 | `rockfish` | 조피볼락(우럭) | ✅ |
| 볼락 | `black-rockfish` | 볼락 | ✅ |
| 벵에돔 | `largescale-blackfish` | 벵에돔 | ✅ (2026-11-29 34종 개편 때 연결) |
| 열기 | `goldeye-rockfish` | 불볼락(열기) | ✅ (2026-11-30 50종 확장 때 연결. 볼락 `black-rockfish`와는 다른 종) |
| 기타어종 | — | — | 사용 안 함 (어종 구분이 없는 지수) |
| `-` | — | — | 사용 안 함 (예보 없음) |

## 4. species.json 50종 지원 여부

### 낚시지수 지원 (8종)

| species id | 어종 | API 이름 | 앱 처리 |
|---|---|---|---|
| `rockfish` | 조피볼락(우럭) | 우럭 | 낚시지수 + 이동 시간으로 포인트 추천 |
| `black-seabream` | 감성돔 | 감성돔 | 〃 |
| `red-seabream` | 참돔 | 참돔 | 〃 |
| `rock-bream` | 돌돔 | 돌돔 | 〃 |
| `seabass` | 농어 | 농어 | 〃 |
| `black-rockfish` | 볼락 | 볼락 | 〃 |
| `largescale-blackfish` | 벵에돔 | 벵에돔 | 〃 |
| `goldeye-rockfish` | 불볼락(열기) | 열기 | 〃 (2026-11-30 추가) |

### 낚시지수 미지원: 바다 어종 (41종)

화면에서는 회색 배지 "낚시지수 미제공 어종: 시즌·물때 기반 추천"을 보여 줍니다. 추천은 다음 순서로 합니다 (2026-11-27 조석예보 추가 후):

1. 장소 후보를 고르고, 이동 조건(거리·시간)으로 거릅니다.
   - 선상 요청(또는 방식 상관없음): `harbors.json`에서 이 어종을 출조하는 출항지
   - 갯바위·방파제 요청 (2026-11-29 추가): 바다낚시지수 "갯바위" 예보 지점 위치를 연안 후보로 씁니다.
     이름이 "목포북항서측(53km)"처럼 항구에서 10km 이상 떨어진 먼바다 지점 10곳은 뺍니다.
     후보가 없으면 "이 조건으로 추천할 연안 포인트 데이터가 없어요"라고 안내하고, 선상 출항지로 바꾸지 않습니다.
   - species.json 채비에 요청한 방식(선상 / 갯바위·방파제)이 아예 없는 어종은 추천하지 않고 그대로 안내합니다 (예: 참조기 갯바위, 돌돔 선상).
2. 7일 중 금어기가 아니고 제철인 날짜만 남깁니다.
3. 국립해양조사원 조석예보로 날짜마다 물때 점수를 매깁니다. 점수 규칙은 `lib/tide-score.ts`에 있습니다.
4. 상위 3곳을 "출항지(또는 연안 후보) + 추천 날짜"로 보여 줍니다.

| species id | 어종 | 출조 출항지 수 (harbors.json) |
|---|---|---|
| `flatfish` | 넙치(광어) | 4 |
| `greenling` | 쥐노래미 | 2 |
| `mackerel` | 고등어 | 3 |
| `hairtail` | 갈치 | 7 |
| `yellowtail` | 방어 | 5 |
| `horse-mackerel` | 전갱이 | 2 |
| `webfoot-octopus` | 주꾸미 | 5 |
| `cuttlefish` | 갑오징어 | 5 |
| `common-octopus` | 참문어 | 6 |
| `spanish-mackerel` | 삼치 | 2 |
| `silver-croaker` | 보구치 | 2 |
| `marbled-flounder` | 문치가자미 | 4 |
| `brown-sole` | 참가자미 | 2 |
| `brown-croaker` | 민어 | 3 |
| `conger-eel` | 붕장어 | 4 |
| `yellow-croaker` | 참조기 | 2 |
| `filefish` | 말쥐치 | 3 |
| `common-squid` | 살오징어 | 2 |
| `bigfin-reef-squid` | 무늬오징어 | 4 |
| `scorpionfish` | 쏨뱅이 | 5 |
| `mullet` | 숭어 | 4 |
| `halfbeak` | 학꽁치 | 3 |
| `amberjack` | 부시리 | 3 |
| `gizzard-shad` | 전어 | 3 |
| `pacific-cod` | 대구 | 3 |
| `fat-greenling` | 노래미 | 4 |
| `giant-octopus` | 대문어 | 2 |
| `long-arm-octopus` | 낙지 | 3 |
| `swordtip-squid` | 창오징어(한치) | 3 |
| `sailfin-sandfish` | 도루묵 | 2 |
| `pacific-herring` | 청어 | 3 |
| `pointhead-flounder` | 용가자미 | 2 |
| `atka-mackerel` | 임연수어 | 2 |
| `red-tilefish` | 옥돔 | 2 |
| `daggertooth-pike-conger` | 갯장어 | 3 |
| `surfperch` | 망상어 | 5 |
| `yellowfin-goby` | 문절망둑(망둥어) | 4 |
| `japanese-whiting` | 보리멸 | 4 |
| `longfin-blackfish` | 긴꼬리벵에돔 | 2 |
| `greater-amberjack` | 잿방어 | 2 |
| `flathead` | 양태 | 4 |

(표의 대문어~양태 15종은 2026-11-30 species.json 50종 확장 때 추가. 출항지 수는 같은 날 harbors.json에 넣은 값)

### 민물 어종 (1종)

| species id | 어종 | 앱 처리 |
|---|---|---|
| `largemouth-bass` | 큰입배스 | "포인트 추천은 바다낚시만 지원해요" 안내 (위치를 묻기 전에 바로) |

## 5. 다시 확인할 때

- API에 새 어종명이 생기면 `lib/api-species-map.ts`의 `API_FISH_TO_SPECIES_ID`에 한 줄 추가합니다.
- 표에 없는 어종명은 추천에 쓰지 않습니다.
- 매칭표에 추가한 어종은 자동으로 다음에 반영됩니다:
  - "낚시지수 지원 어종" 안내 문구 (/spots 입력창 아래)
  - 낚시지수 기반 추천
