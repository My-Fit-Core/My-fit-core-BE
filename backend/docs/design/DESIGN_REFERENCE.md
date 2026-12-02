# MAFICO 디자인 시스템 정리

디자인팀 Figma의 디자인 시스템을 텍스트로 옮긴 정본이다. 화면 흐름은 [USER_FLOWS](USER_FLOWS.md), 화면 ID와 노드는 [SCREENS](SCREENS.md)가 정본이다. 데모 앱 코드는 이 문서의 값을 `demo-app/lib/config/design.dart`(`FitTokens`)와 `demo-app/lib/widgets/editorial.dart`에 둔다.

- 기준 시각: 2026-11-23. Figma는 디자인팀 소유이므로 읽기만 한다. 고칠 점은 피드백으로 전달한다.
- 구판(2026-10-11, Figma 열람 전 임시안): [old/DESIGN_REFERENCE_2026-10-11.md](old/DESIGN_REFERENCE_2026-10-11.md)

## 1. Figma 페이지

파일 `XhhPLJSwkdCMAJgzqFLELf`

| 페이지 | 노드 | 쓰임 | 마지막 확인 |
|---|---|---|---|
| 디자인 시스템 | 2:4 | 색·글자·아이콘·컴포넌트. 이 문서의 근거 | 2026-11-23 |
| 와이어프레임 ~11/18 | 2:5 | 화면 흐름·화면 ID 근거 | 2026-11-23, 11/9 이후 변경 없음 |
| 디자인 ~11/5 | 2:6 | 화면 모양 근거 | 2026-11-23, 11/11 이후 변경 없음 |
| 디콘기용 | 960:3810 | 발표용 정리. 기존 화면 복사본과 아이폰 목업만 있음. 구현 근거로 쓰지 않는다 | 2026-11-23 |
| 레퍼런스 · 인터랙티브 프로토타입 | 0:1 · 193:11486 | 참고 | — |

화면과 디자인 시스템이 다르면 **화면을 따른다**. 차이는 9절에 적고 디자인팀 확인을 받는다.

## 2. 색 (Colors 52:270)

기본 4색에 10단계가 있다. 단계는 같은 색의 투명도다(`Gray/30` = Gray 30%). 코드는 `FitTokens.grayA(0.3)`처럼 쓴다.

| 이름 | 값 | 주 용도 | 코드 |
|---|---|---|---|
| Gray/100 | #BCBCBC | 회색 버튼, 칩 테두리(30%), 입력칸 테두리(90%) | `gray`, `grayA()` |
| Green/100 | #CEF3CC | 주 버튼, 선택 표시 | `green`, `greenA()` |
| Purple/100 | #E9D1F9 | 진행 점, 강조 | `purple`, `purpleA()` |
| Pink/100 | #F6DBEE | 하단 탭 테두리, 선택 빛, 아이콘 바탕 | `pink`, `pinkA()` |

화면에서 쓰는 보조 색: 글자 #1C1C1F(`ink`), 버튼 글자 #353333(`inkSoft`), 보조 글자 #66666E(`muted`), 작은 칩 글자 #757373, 옷 이미지 바탕 #F6F7F8(`imageBg`).

## 3. 글자 (Typography 52:271)

Figma 글꼴은 A2Z다. 웹에서 쓸 수 없어 **Noto Sans KR로 대신한다**(정식 글꼴 확인 대기). 자간은 모두 5%, 줄 높이는 100%다.

| 이름 | 크기 | 굵기(A2Z) | 코드 |
|---|---|---|---|
| Display | 50 | 7 Bold | `display` |
| Heading 1 | 35 | 6 SemiBold | `heading1` |
| Heading 2 | 28 | 5 Medium | `heading2` |
| Subheading 1 | 20 | 4 Regular | `subheading1` |
| Subheading 2 | 20 | 3 Light | `subheading2` |
| Body 1 | 16 | 2 ExtraLight(250) | `body1` |
| Body 2 | 14 | 2 ExtraLight(250) | `body2` |
| Caption | 12 | 1 Thin(250) | `caption` |

A2Z 굵기 250은 Noto Sans KR w300으로 옮긴다. 영문 제목은 Playfair Display.

## 4. 크기·간격

| 항목 | 값 | 코드 |
|---|---|---|
| 화면 폭 | 375 기준(데모 캡처 390) | — |
| 좌우 여백 | 20 | `gutter` |
| 버튼 반경 | 1 | `radiusButton` |
| 입력칸 반경 | 5 | `radiusField` |
| 옷 카드 반경 | 14, 이미지 12 | `radiusTile`, `radiusImage` |
| 칩 반경 | 완전 둥근 모양 | `radiusChip` |
| 하단 탭 | 335×45 | `navHeight` |

## 5. 컴포넌트

| Figma | 노드 | 모양 | 코드 |
|---|---|---|---|
| Button(연두) | 329:1499 | 4상태. 누를 수 있음(Abled·LongButtonSelected): 연두 위 흰색 70%, 안쪽 빛 4px, 글자 검정. 누를 수 없음(Disabled·LongButton): 흰색 90%, 연두 테두리, 글자 #353333. 긴 버튼 335×43, 짧은 버튼 62×23 | `DsButton` (`compact`) |
| Button(회색) | 329:1549 | 같은 4상태, 회색. 안쪽 빛 회색 30%, 글자 검정 | `DsButton(gray: true)` |
| 하단 탭 가운데 CORE | 329:1561 | 25×24 원형, 분홍 글자 | `FitNavigation` |
| Option 1 · 2 | 351:1510 · 351:1518 | 온보딩 질문 큰 글자(20). 선택 시 연두 빛 | 온보딩(ONB-03) |
| Option 3 | 504:12139 | Default/Active: 20 글자, 선택 시 분홍 빛. Tag/TagSelected: 높이 28, 테두리 회색 30%, 16 글자, 선택 시 검정 바탕 | `TagChip` |
| Option 4 | 646:4153 | Default/Active: 12 글자, 선택 시 회색 빛(피드 필터). Chip/TagSelected: 높이 20, 12 글자 #757373, 선택 시 검정 바탕 | `TagChip(small: true)` |
| TypeBar | 500:1817 | 입력칸 335×48, 테두리 회색 90%, 반경 5 | `FitTokens.input()`, 테마 |
| ClosetCard | 329:1557 | 160×165. 9절 참고 | `WardrobeTile`(화면 기준) |
| AI 코디 | 641:3471 | 91×140 추천 카드, 선택 상태 | 홈 추천 |
| Weather Bar | 649:6207 | 190×60 그라데이션, 아이콘·기온·문구 | `WeatherBar` |
| Rating | 654:4189 | 별 5개, star · star_half · star_filled | 캘린더 기록 |
| Navigation Bar | 334:23367 | 335×45, 분홍 테두리, 선택 탭 검정 원 | `FitNavigation` |
| ConfirmationDialog | 535:10607 | 아이콘 원, 제목, 설명, 취소(회색)·확인 | `showFitConfirm` |

## 6. 아이콘 (Icons 82:346)

`demo-app/assets/design/icons/*.svg`에 Figma 원본을 둔다. 이름은 Figma 이름을 소문자·밑줄로 바꾼 것이다(`Icons / checked box` → `checked_box.svg`). 2026-11-23 기준 checkbox·checked_box·star_half까지 모두 받았다. 날씨 아이콘은 7종 날씨 태그에 맞춰 쓰고, 습함·흐림은 전용 아이콘이 없어 가까운 것을 쓴다.

## 7. 그림

- 로고: 최종 화면의 MFC 이미지(`logo_mfc.png`). 정식 채택은 확인 대기.
- 마스코트: 디자인 원본 그림만 쓴다. 로그인(`login_hero.png`), 빈 옷장(`empty_closet.png`), 분석 중·실패·오류(`mascot_*.png`).
- **옷 사진 자리에는 Figma의 임시 옷 그림을 넣지 않는다.** 사용자가 올린 사진만 보여 주고, 없으면 옷걸이 아이콘으로 비워 둔다.

## 8. 추가 표시 규칙(데모 검토용)

와이어프레임에 없는 화면·상태는 보라 띠(`ScreenBand` added) 또는 `AddedTag`로 표시한다. 디자인 페이지에만 있는 화면은 파란 띠로 표시한다. 배포용 빌드에서는 `MAFICO_REVIEW_BAND=false`로 끈다.

## 9. 디자인팀 확인 대기

| 항목 | 내용 |
|---|---|
| 글꼴 | A2Z 대신 Noto Sans KR 사용 |
| 로고 | MFC 이미지 정식 채택 여부 |
| ClosetCard | 디자인 시스템은 검정 테두리·반경 3, 옷장 화면(CLO-01)은 반경 14 카드. 화면을 따름 |
| 확인 다이얼로그 | 화면마다 버튼 색 순서가 다름(USER_FLOWS 1절) |
| 소분류 한글 이름 | 대분류 7종(원피스 추가)과 소분류 목록은 백엔드 PR #2 계약을 따른다. 화면 표시용 한글 이름(티셔츠·슬랙스·미니 원피스 등)은 프론트가 정한 임시값이다(`demo-app/lib/config/labels.dart`) |
| 소분류 시트 | 디자인 CLO-13은 액세서리 소분류만 있다. 7종 모두 같은 모양으로 소분류 목록을 연다 |
| 짧은 버튼 높이 | 디자인 시스템 23. 손가락으로 누르기에 작아 화면별 확인 필요 |
