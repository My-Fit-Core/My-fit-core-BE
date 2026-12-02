# MAFICO(마피코) 화면 명세 · 화면 ID

> 기준: 2026-11-13, 디자인팀 Figma [디자인 ~11/5](https://www.figma.com/design/XhhPLJSwkdCMAJgzqFLELf/?node-id=2-6)(2026-11-11 최종본 확인)과 [와이어프레임 ~11/18](https://www.figma.com/design/XhhPLJSwkdCMAJgzqFLELf/?node-id=2-5). 흐름은 [USER_FLOWS](USER_FLOWS.md), 기능 요구는 [PRD](../product/PRD.md), API 계약은 [openapi.yaml](../openapi.yaml)이 정본이다.
> 화면 ID(`HOM-01`처럼 두 자리)는 PRD 기능 ID(`HOM-001`처럼 세 자리)와 다르다. 데모 앱 화면 띠와 리뷰 댓글은 이 화면 ID를 쓴다.
> 노드 번호는 Figma 프레임 ID이며 URL에서는 `:`를 `-`로 바꾼다(`https://www.figma.com/design/XhhPLJSwkdCMAJgzqFLELf/?node-id=641-3301`).

PR #2의 원피스 분류와 PR #12의 겹침 반려는 개발 계약이다. CLO-10에서 작업 조회 결과가 `GARMENTS_OVERLAP`이면 새 사진과 새 배치로 시작한다. 실제 응답이 제공한 영역만 표시한다.

## 읽는 법

| 출처 | 뜻 | 데모 앱 띠 |
|---|---|---|
| WF | 와이어프레임 ~11/18에 있는 화면 | 화면 ID만 |
| DS | 디자인 페이지에만 있는 화면(디자인팀이 디자인 단계에서 추가) | "와이어프레임에 없음 · 디자인팀 화면" |
| ADD | Figma에 없어 프론트가 추가하는 화면 | "추가한 화면 · 와이어프레임에 없음" |

표의 **배포 API 검증 대기**는 해당 화면의 실연동 시험 상태다. 11월 23일에 R7 DB 변경 적용을 확인했다. 원피스와 대분류별 소분류는 12월 2일 개발 계약 기준이다. **진단 이미지 대기**는 이미지 세트와 산식이 필요한 계획 기능이다. [DB 적용 이력](../../worklogs/2026-11-17_R8_R9_점검.md)

## 공통

| ID | 화면·요소 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| SYS-01 | 하단 탭 5개(옷장·캘린더·홈·스타일믹스·소셜피드) | 334:23367 | WF | 탭 이동, 활성 탭 검정 원 | — |
| SYS-02 | 확인 다이얼로그 | 535:10607 | DS | 취소·확인 | — |
| SYS-03 | 등록 방식 바텀시트(촬영하기·불러오기) | 925:16461 | DS | 옷 등록·게시물 업로드에서 공용 | — |

## 진입·온보딩

| ID | 화면 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| ONB-01 | 스플래시 | 400:10244 | WF | 세션 확인 후 분기 | `GET /me` |
| ONB-02 | 로그인 | 400:10266, 상태 403:10251 | WF | 카카오 로그인, 진행 중·실패·취소. 프로필의 onboarding_completed가 false이면 ONB-03, true이면 HOM-01, 조회 오류이면 오류 안내 (2026-11-17 구현 결정, 목업 모드는 가짜 로그인) | Supabase Auth Kakao, `GET /me` |
| ONB-03 | 추구미 여부 진단 | 351:1417 | WF | 안다 / 모른다 | `PUT /me/onboarding` |
| ONB-04 | 1순위 추구미 선택 | 500:1818 | WF | 메인 1개 | `GET /aesthetics` |
| ONB-05 | 2순위 추구미 선택 | 500:1825 | WF | 보조(0~2 확인 대기) → 확인 | `PUT /me/aesthetics` |
| ONB-06 | 사진 진단 · 선택 | 641:3239, 641:3434 | WF | 디자인안은 15장 중 3~5장. 실제 API 모드는 준비 안내 후 ONB-04로 이동 | `GET /aesthetic-diagnosis/images` (v0.5 미구현·이미지 대기) |
| ONB-07 | 사진 진단 · 결과 | 641:3483 | WF | 진단 기능의 목표. 목업에서만 결과 표시 | `POST /aesthetic-diagnosis` (v0.5 미구현·이미지 대기), `PUT /me/aesthetics` |
| ADD-17 | 옷장 등록 안내 | — | ADD | 원샷 촬영 예시 → 홈 | `PUT /me/onboarding` |
| ADD-01 | 외부 AI 전송 고지 | — | ADD | 필수 동의 + 학습 동의(선택) | `PATCH /me` |

## 홈

| ID | 화면 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| HOM-01 | 기본 홈 | 641:3301 | WF | 날씨 바, 추구미 칩, 추천 코디 | `GET /weather/current`, `POST /recommendations` |
| HOM-02 | 홈 · 추천 메뉴 | 649:6251 | WF | 오늘입기 / 나만의 스타일로 추가 스타일링 | `POST /recommendations/{id}/accept` |
| ADD-02 | 추천을 만들 수 없음 | — | ADD | 옷 부족·부족 카테고리 안내 | 추천 응답 `insufficient_wardrobe`, `missing_categories` |
| ADD-03 | 시·도 선택 시트 | — | ADD | 위치 거절 시 17개 중 선택 | `GET /weather/current?region_code=` |
| ADD-05 | 날씨를 불러오지 못함 | — | ADD | 다시 시도 | `GET /weather/current` 오류 |
| ADD-16 | 추천 코디 상세 | — | ADD | 아이템, 추천 이유 | `GET /recommendations/{id}` |

## 디지털 옷장

와이어프레임의 "디지털 옷장 MVP 17개 사용자 흐름도"는 앞 5단계만 확인했다. 그 뒤 단계에 해당할 수 있는 화면은 DS로 두었고, 확인되면 WF로 바꾼다.

| ID | 화면 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| CLO-01 | 옷장 메인 | 607:10857 (변형 873:14650, 873:15697) | WF | 옷 그리드, 개수, 카테고리 선택 | `GET /garments` |
| CLO-02 | 옷장 빈 상태 | 610:11136 | WF | 첫 옷 등록하기 | `GET /garments` |
| CLO-03 | 카테고리 선택 시트 | 873:14801 | WF | 전체와 대분류 7종(PR #2). 대분류를 고르면 소분류 목록을 연다. | — |
| CLO-04 | 필터 적용 | 620:11111 | WF | 선택 카테고리 표시 | `GET /garments?category=` (+`subcategory` 배포 API 검증 대기) |
| CLO-05 | 필터 결과 없음 | 620:11198 | DS | 안내 | — |
| CLO-06 | 옷 등록 방식 시트 | 873:15206 | WF | 촬영하기 / 불러오기 | — |
| CLO-07 | 선택한 사진 확인 | 727:3775 | WF | 사진 확인 → 분석 | `POST /garment-batches`, `…/complete-upload` |
| CLO-08 | AI 의류 분석 중 | 727:3809 | WF | 진행 표시 | `POST …/analysis-jobs`, `GET /analysis-jobs/{id}` |
| CLO-09 | 검출된 의류 0건 | 727:3855 | DS | 다시 고르기 | 분석 결과 |
| CLO-10 | 분석 요청 실패 | 727:3890 | DS | 재시도 가능한 실패면 같은 작업 재시도. 겹침 반려면 영역 표시 후 새 사진 선택. 영역이 비어도 재촬영 안내 | `POST /analysis-jobs/{id}/retry` 또는 새 `POST /garment-batches` |
| CLO-11 | 결과 검수 | 739:12525 | WF | 카테고리 수정, 제외, 저장 | `GET …/drafts` |
| CLO-12 | 카테고리 수정 시트 | 739:12544, 873:15478 | DS | PR #2 대분류 7종 중 선택 | `PATCH /garment-drafts/{id}` |
| CLO-13 | 액세서리 하위 분류(검수) | 739:12620, 747:13028 | DS | 디자인 프레임은 액세서리를 다룬다. 개발 계약은 선택한 대분류의 소분류를 사용한다. | `PATCH /garment-drafts/{id}` |
| CLO-14 | 수정 적용 · 제외 · 저장 대상 1벌 | 739:12563, 739:12582, 747:12960 | DS | 저장 대상 수 갱신 | — |
| CLO-15 | 저장 대상 0벌 | 739:12601 | DS | 저장 불가 안내 | — |
| CLO-16 | 저장 중 · 저장 실패 | 739:12658, 873:16022 | DS | 진행, 다시 저장 | `POST …/confirm` |
| CLO-17 | 의류 상세 | 793:13332, 879:3576 | WF | 누끼·원본, 삭제 | `GET·DELETE /garments/{id}` |
| CLO-18 | 의류 정보 수정 | 794:13358, 795:13409, 795:13553 | DS | 카테고리·메모 | `PATCH /garments/{id}` |
| ADD-08 | 카메라 권한 없음 | — | ADD | 설정으로 이동 | — |

## 캘린더

| ID | 화면 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| CAL-01 | 월 캘린더 | 925:16197 | WF | 날짜별 대표 사진, 달 이동 | `GET /ootd/calendar` |
| CAL-02 | 기록 상세 | 652:2388 | WF | 사진, 날씨, 스타일, 수정 | `GET /ootd?from&to`, `GET /ootd/{id}` |
| CAL-03 | 기록 없음 | 654:3971 | WF | 추가 | — |
| CAL-04 | 기록 작성 | 654:4023 | WF | 사진, 날씨 7종, 별점, 메모, 스타일 | `POST /ootd` (+`weather_tag`·`aesthetic_id` 배포 API 검증 대기), `POST /media-uploads` |
| CAL-05 | 게시 확인 | 654:4107 | WF | 포스트에도 게시할까요? → 게시물 작성에서 확인 | `POST /feed` (`source_ootd_id`) → 피드 사진 업로드·검증 → 공개 전환 |
| ADD-14 | 입은 옷 고르기 | — | ADD | 옷 선택(STY-05 재사용) | `POST /ootd` `garment_ids` 필수 |
| ADD-07 | 기록 삭제 확인 · 같은 날 여러 건 | — | ADD | 삭제, 목록 | `DELETE /ootd/{id}` |
| ADD-11 | 통계 리포트 | — | ADD | 많이 입은 옷, 최다 추구미, 30일 미착용 | `GET /closet/statistics` |

### 캘린더 연결 계약 (2026-11-16 프론트·백엔드 조율)

- OOTD `weather_tag`·`aesthetic_id`는 선택·null 허용. PATCH는 생략 시 유지, null이면 제거. 캘린더의 두 값은 대표 기록 기준이다. 날씨 선택 UI(Q2)의 사용자 확정 여부와 API 필드 계약은 구분한다.
- 대표 기록은 사진 있는 최신 기록, 없으면 최신 기록이다(created_at·id 내림차순). 날짜별 목록은 cursor를 끝까지 읽는다. 캘린더 from/to는 최대 62일, OOTD 목록은 최대 366일·limit 최대 100을 유지한다.
- 피드 생성은 caption·visibility:private 필수. weather_tag 생략 시 OOTD 값 복사, 명시 null은 태그 없음. aesthetic_id 생략 시 OOTD 값을 복사하되 원본에도 없거나 명시 null이면 422로 선택을 요구한다.
- `source_ootd_id`는 사진 자동 공개를 뜻하지 않는다. 작성 화면이 OOTD 사진을 내려받아 피드 전용 업로드·검증 후 공개한다. 이후 기록 수정은 기존 게시물을 바꾸지 않는다.
- 현재 구현: 작성/수정의 태그·추구미 저장, 상세 표시, 피드 작성 선택값 인계, 목업 대표선정·복사와 null 구분. CAL-01~05 원본 디자인 재배치·CAL-05 확인 UI·ADD-14 별도 화면은 아직 완료되지 않았다. Figma 접근 복구 후 원본과 비교한다.

## 스타일믹스 · 내 옷 보관함

| ID | 화면 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| STY-01 | 보관함 폴더 그리드 | 649:5258 | WF | 폴더 열기 | `GET /outfit-folders` (배포 API 검증 대기) |
| STY-02 | 폴더 추가 메뉴 | 649:5428 | WF | + 누름 | — |
| STY-03 | 폴더 추가 | 649:5490 | WF | 폴더 이름 | `POST /outfit-folders` (배포 API 검증 대기) |
| STY-04 | 폴더 내부 | 649:5598, 649:5685 | WF | 코디·저장 게시물, 코디 추가 | `GET /outfit-folders/{id}/entries` (배포 API 검증 대기) |
| STY-05 | 코디에 사용할 옷 선택 | 925:16340 (상태 611:11011, 622:11214, 622:11325, 873:15068) | WF | 카테고리 칩, 여러 개 선택 | `GET /garments` |
| ADD-13 | 코디 저장 마무리 | — | ADD | 이름, 폴더 지정 | `POST /saved-outfits` (+`folder_ids` 배포 API 검증 대기) |
| ADD-06 | 보관 코디 상세 | — | ADD | 수정, 삭제, 오늘 입기 | `GET·PATCH·DELETE /saved-outfits/{id}`, `POST /ootd` |

## 소셜피드

| ID | 화면 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| FED-01 | 피드 기본 | 645:3784 | WF | 날씨 7종·추구미 필터, Masonry | `GET /feed` (+`weather_tag` 배포 API 검증 대기) |
| FED-02 | 카드 좋아요 | 648:4411 | DS | 좋아요 | `PUT·DELETE /feed/{id}/like` |
| FED-03 | 카드 폴더에 저장하기 | 648:4464 | DS | 저장 | `PUT /feed/{id}/save` (배포 API 검증 대기) |
| FED-04 | 게시물 상세 | 646:4199 | WF | 작성자, 좋아요 수, 사용된 아이템, 따라입기 | `GET /feed/{id}` |
| FED-05 | 따라입기 매칭 중 | 646:4245 | WF | 진행 | `POST /mimic-jobs`, `GET /mimic-jobs/{id}` |
| FED-06 | 따라입기 결과 · 매칭됨 | 648:4351 | WF | 보관함 등록 | `POST /saved-outfits` (+`source_mimic_job_id` 배포 API 검증 대기) |
| FED-07 | 따라입기 결과 · 없음 | 647:4297 | WF | 옷 등록하기 | `status: no_match` |
| FED-08 | 보관 완료 | 648:4379 | WF | 보관함 가기 | — |
| FED-09 | 업로드 1 · 방법 | 648:4524 | WF | 촬영·불러오기 | — |
| FED-10 | 업로드 2 · 사진·날씨 | 648:4551 | WF | 날씨 태그 | `POST /feed`, `POST /feed/{id}/media` |
| FED-11 | 업로드 3 · 아이템 선택 | 648:4660 | WF | 옷장에서 1~10개 | `PATCH /feed/{id}` `garment_ids` |
| FED-12 | 업로드 4 · 완료 | 648:4715 | WF | 완료 | `PATCH /feed/{id}` `visibility: public` |
| ADD-15 | 업로드 · 추구미·설명 | — | ADD | 추구미 1개, 설명 | `PATCH /feed/{id}` `aesthetic_id`, `caption` |
| ADD-09 | 피드 결과 없음 · 비어 있음 | — | ADD | 필터 초기화 | `GET /feed` |
| ADD-18 | 저장할 폴더 선택 시트 | — | ADD | 폴더 고르기 | `POST /outfit-folders/{id}/entries` (배포 API 검증 대기) |

## 마이페이지

| ID | 화면 | 노드 | 출처 | 동작 | API |
|---|---|---|---|---|---|
| MYP-01 | 마이페이지 메인 | 418:10290 | WF | 프로필, 추구미, 아카이브, 설정 | `GET /me` |
| MYP-02 | 로그아웃 확인 | 873:13763 | WF | 로그아웃 | Supabase Auth |
| MYP-03 | 회원탈퇴 확인 | 873:13874 | WF | 탈퇴 | `DELETE /me` |
| MYP-04 | 내 프로필 | 443:10324 | WF | 사진, 닉네임, SNS 링크 | `GET /me` (+`sns_links` 배포 API 검증 대기) |
| MYP-05 | 프로필 수정 | 445:10351 | WF | 사진, 닉네임 | `PATCH /me`, `POST /media-uploads` |
| MYP-06 | SNS 링크 관리 | 446:10408 | WF | 인스타그램·블로그·유튜브 | `PATCH /me` `sns_links` (배포 API 검증 대기) |
| MYP-07 | 내 추구미 관리 | 459:10393 | WF | 메인 1 + 보조 최대 2 | `PUT /me/aesthetics` |
| MYP-08 | 좋아요한 코디 | 482:10440, 빈 상태 491:2313 | WF / DS | 그리드 | `GET /me/likes` |
| MYP-09 | 내가 올린 게시물 | 484:10499, 빈 상태 491:2393 | WF / DS | 그리드 | `GET /me/posts` |
| MYP-10 | 알림 설정 | 켜짐 537:10586·873:14042, 꺼짐 537:10626 | WF | 켜기·끄기, 수신 시간 | `GET·PUT /me/notification-settings` (배포 API 검증 대기) |
| ADD-12 | ≡ 메뉴 · 마이페이지 진입 | — | ADD | 마이페이지로 이동 | — |
| ADD-04 | 내 게시물 상세 · 수정 · 비공개 · 삭제 | — | ADD | 수정, 비공개, 삭제 | `GET·PATCH·DELETE /feed/{id}` |
| ADD-10 | 비공개된 게시물 자리 표시 | — | ADD | 좋아요·저장 목록 안 | `GET /me/likes` `status: private` (배포 API 검증 대기) |
| ADD-19 | 저장한 게시물 목록 | — | ADD | 저장한 게시물 그리드 | `GET /me/saved-posts` (배포 API 검증 대기) |

## 결정을 기다리는 화면

ADD-12(마이페이지 진입), ADD-13(코디 저장 마무리), ADD-14(입은 옷 고르기), ADD-15(업로드 추구미·설명), ADD-18(저장 폴더 선택), ADD-19(저장한 게시물 목록), ADD-11(통계)은 디자인팀 확인 질문의 답에 따라 모양이 바뀔 수 있다. 데모에서는 먼저 만들되 띠에 "확인 대기"를 함께 표시한다.
