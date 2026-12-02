# MAFICO API 명세

[팀 명세](README.md) · [도면 19개](../deliverables/visuals/share/README.md) · [앱에서 흐름 보기](https://mafico-demo.vercel.app/) · [OpenAPI 원본](../backend/docs/openapi.yaml)

앱 담당자는 화면의 기능을 선택한 뒤 필요한 요청을 찾는다. 표에서 경로를 누르면 OpenAPI의 해당 작업으로 이동한다. 작업별 오류와 필수 필드는 원본에서 확인한다. 이 판은 백엔드 PR #12의 로컬 계약을 기준으로 한다.

| 화면에서 할 일 | API 표 | 화면에서 할 일 | API 표 |
|---|---|---|---|
| 로그인 후 내 프로필 읽기 | [계정과 취향](#계정과-취향) | 옷 사진을 올리고 검수하기 | [사진 등록과 옷장](#사진-등록과-옷장) |
| 오늘 입을 옷 추천받기 | [날씨와 추천](#날씨와-추천) | 착장 기록과 코디 저장하기 | [착장 기록과 보관함](#착장-기록과-보관함) |
| 게시물 저장·따라입기 | [피드와 따라입기](#피드와-따라입기) | 프로필·코디 사진 올리기 | [사진 업로드](#사진-업로드) |

[![사진 선택과 분석 결과 검수, 확정 후 옷장에 저장하는 흐름](garment-flow.svg)](../deliverables/visuals/share/PNG/08_AI_분석_처리_순서.png)

### 첫 연결

1. 사용자가 카카오 로그인을 완료하면 앱이 세션의 사용자 토큰을 받는다.
2. 앱이 `GET /api/v1/me`를 호출한다. `onboarding_completed`가 `true`이면 홈을 연다. `false`이면 온보딩을 연다.
3. 사진 등록에서는 응답에 있는 서명 URL로 파일을 전송한다. 업로드 완료를 알린 뒤 분석 작업을 만든다. 검수한 초안을 확정하면 옷장에서 조회할 수 있다. [등록 호출 순서](../deliverables/visuals/share/PNG/08_AI_분석_처리_순서.png)

**인증.** 표의 ‘사용자’는 `Authorization: Bearer <access_token>`을 뜻한다. [서버 간 콜백](#서버-간-콜백)은 AI와 작업자가 사용한다. 작업자 서명은 `X-Worker-Signature`, AI 서명은 `X-AI-Signature` 헤더를 사용한다. 서명 키는 서버에 보관한다.

**재전송.** 표에 `Idempotency-Key`가 있으면 같은 요청을 다시 보낼 때 같은 키와 본문을 사용한다. 겹침 반려(`GARMENTS_OVERLAP`)가 발생하면 새 사진으로 새 배치를 만든다. [프론트 연동과 예외 처리](frontend-integration.md)

<!-- openapi-index -->

## 계정과 취향

| 메서드와 경로 | 인증 | 요청 | 성공 응답 |
|---|---|---|---|
| **GET** [`/api/v1/me`](../backend/docs/openapi.yaml#L66)<br>내 프로필 조회 | 사용자 | 없음 | 200 `Profile` |
| **PATCH** [`/api/v1/me`](../backend/docs/openapi.yaml#L119)<br>프로필 변경 | 사용자 | 본문 `ProfilePatch` | 200 `Profile` |
| **DELETE** [`/api/v1/me`](../backend/docs/openapi.yaml#L182)<br>회원 탈퇴 요청 | 사용자 | 헤더 `Idempotency-Key` 필수 | 202 `DeleteAccepted` |
| **GET** [`/api/v1/aesthetics`](../backend/docs/openapi.yaml#L236)<br>활성 추구미 카탈로그 | 공개 | 없음 | 200 `AestheticList` |
| **GET** [`/api/v1/tpo-presets`](../backend/docs/openapi.yaml#L292)<br>TPO 목록 조회 · 사용 중단 예정 | 공개 | 없음 | 200 `TpoList` |
| **PUT** [`/api/v1/me/aesthetics`](../backend/docs/openapi.yaml#L349)<br>추구미 메인 1 + 보조 0~2 교체 | 사용자 | 본문 `PreferencesInput` | 200 `Preferences` |
| **PUT** [`/api/v1/me/onboarding`](../backend/docs/openapi.yaml#L2520)<br>선택 분기와 튜토리얼 상태 | 사용자 | 본문 `OnboardingState` | 200 `OnboardingState` |
| **GET** [`/api/v1/me/notification-settings`](../backend/docs/openapi.yaml#L4146)<br>알림 설정 조회 | 사용자 | 없음 | 200 `NotificationSettings` |
| **PUT** [`/api/v1/me/notification-settings`](../backend/docs/openapi.yaml#L4191)<br>알림 설정 변경 | 사용자 | 본문 `NotificationSettingsPut` | 200 `NotificationSettings` |

## 사진 등록과 옷장

| 메서드와 경로 | 인증 | 요청 | 성공 응답 |
|---|---|---|---|
| **POST** [`/api/v1/garment-batches`](../backend/docs/openapi.yaml#L414)<br>배치 생성과 업로드 주소 발급 | 사용자 | 본문 `BatchCreate`<br>헤더 `Idempotency-Key` 필수 | 201 `BatchCreated` |
| **GET** [`/api/v1/garment-batches/{batchId}`](../backend/docs/openapi.yaml#L487)<br>배치 상태 조회 | 사용자 | 없음 | 200 `Batch` |
| **POST** [`/api/v1/garment-batches/{batchId}/upload-url`](../backend/docs/openapi.yaml#L547)<br>업로드 주소 재발급 | 사용자 | 없음 | 200 `SignedUpload` |
| **POST** [`/api/v1/garment-batches/{batchId}/complete-upload`](../backend/docs/openapi.yaml#L607)<br>실제 객체 검증 후 업로드 완료 | 사용자 | 헤더 `Idempotency-Key` 필수 | 200 `Batch` |
| **POST** [`/api/v1/garment-batches/{batchId}/analysis-jobs`](../backend/docs/openapi.yaml#L673)<br>분석 작업 생성 | 사용자 | 헤더 `Idempotency-Key` 필수 | 202 `AnalysisJob` |
| **GET** [`/api/v1/analysis-jobs/{jobId}`](../backend/docs/openapi.yaml#L739)<br>분석 상태 폴링 | 사용자 | 없음 | 200 `AnalysisJob` |
| **POST** [`/api/v1/analysis-jobs/{jobId}/retry`](../backend/docs/openapi.yaml#L799)<br>실패한 작업 재시도 | 사용자 | 헤더 `Idempotency-Key` 필수 | 202 `AnalysisJob` |
| **GET** [`/api/v1/garment-batches/{batchId}/drafts`](../backend/docs/openapi.yaml#L865)<br>검토 결과 조회 | 사용자 | 없음 | 200 `DraftList` |
| **PATCH** [`/api/v1/garment-drafts/{draftId}`](../backend/docs/openapi.yaml#L925)<br>예측 원본을 보존하고 draft 수정 | 사용자 | 본문 `DraftPatch` | 200 `GarmentDraft` |
| **POST** [`/api/v1/garment-batches/{batchId}/confirm`](../backend/docs/openapi.yaml#L994)<br>선택한 초안을 옷장에 저장 | 사용자 | 본문 `ConfirmBatch`<br>헤더 `Idempotency-Key` 필수 | 201 `ConfirmResult` |
| **GET** [`/api/v1/garments`](../backend/docs/openapi.yaml#L1067)<br>내 옷장 페이지 | 사용자 | 쿼리 `cursor`<br>쿼리 `limit`<br>쿼리 `category`<br>쿼리 `subcategory` | 200 `GarmentPage` |
| **GET** [`/api/v1/garments/{garmentId}`](../backend/docs/openapi.yaml#L1145)<br>의류 상세 | 사용자 | 없음 | 200 `Garment` |
| **PATCH** [`/api/v1/garments/{garmentId}`](../backend/docs/openapi.yaml#L1203)<br>의류 속성 수정 | 사용자 | 본문 `GarmentPatch` | 200 `Garment` |
| **DELETE** [`/api/v1/garments/{garmentId}`](../backend/docs/openapi.yaml#L1271)<br>의류 숨김 및 자산 정리 예약 | 사용자 | 헤더 `Idempotency-Key` 필수 | 202 `DeleteAccepted` |
| **GET** [`/api/v1/closet/statistics`](../backend/docs/openapi.yaml#L2473)<br>실제 착용 기준 통계 | 사용자 | 없음 | 200 `ClosetStats` |

## 날씨와 추천

| 메서드와 경로 | 인증 | 요청 | 성공 응답 |
|---|---|---|---|
| **GET** [`/api/v1/weather/current`](../backend/docs/openapi.yaml#L1334)<br>단기 예보 중 현재 시간대 날씨 | 사용자 | 쿼리 `lat`<br>쿼리 `lon`<br>쿼리 `region_code` | 200 `WeatherSnapshot` |
| **POST** [`/api/v1/recommendations`](../backend/docs/openapi.yaml#L1420)<br>추천 세트 생성 | 사용자 | 본문 `RecommendationRequest`<br>헤더 `Idempotency-Key` 필수 | 201 `RecommendationSet` |
| **GET** [`/api/v1/recommendations/{recommendationId}`](../backend/docs/openapi.yaml#L1490)<br>추천 세트 조회 | 사용자 | 없음 | 200 `RecommendationSet` |
| **POST** [`/api/v1/recommendations/{recommendationId}/accept`](../backend/docs/openapi.yaml#L1549)<br>세트 내 한 outfit을 OOTD로 확정 | 사용자 | 본문 `AcceptRecommendation`<br>헤더 `Idempotency-Key` 필수 | 201 `Ootd` |

## 착장 기록과 보관함

| 메서드와 경로 | 인증 | 요청 | 성공 응답 |
|---|---|---|---|
| **GET** [`/api/v1/ootd`](../backend/docs/openapi.yaml#L1622)<br>내 캘린더 페이지 | 사용자 | 쿼리 `from` 필수<br>쿼리 `to` 필수<br>쿼리 `cursor`<br>쿼리 `limit` | 200 `OotdPage` |
| **POST** [`/api/v1/ootd`](../backend/docs/openapi.yaml#L1701)<br>착용 기록 추가(수동·보관 코디·추천 코디) | 사용자 | 본문 `OotdCreate`<br>헤더 `Idempotency-Key` 필수 | 201 `Ootd` |
| **GET** [`/api/v1/ootd/calendar`](../backend/docs/openapi.yaml#L1771)<br>월별 OOTD 캘린더(날짜별 대표 사진 + 건수) | 사용자 | 쿼리 `from` 필수<br>쿼리 `to` 필수 | 200 `OotdCalendar` |
| **PATCH** [`/api/v1/ootd/{ootdId}`](../backend/docs/openapi.yaml#L1840)<br>착용 만족도와 메모 수정 | 사용자 | 본문 `OotdPatch` | 200 `Ootd` |
| **DELETE** [`/api/v1/ootd/{ootdId}`](../backend/docs/openapi.yaml#L1908)<br>착용 기록 삭제 | 사용자 | 헤더 `Idempotency-Key` 필수 | 204 본문 없음 |
| **GET** [`/api/v1/ootd/{ootdId}`](../backend/docs/openapi.yaml#L1954)<br>착용 기록 상세 | 사용자 | 없음 | 200 `Ootd` |
| **GET** [`/api/v1/saved-outfits`](../backend/docs/openapi.yaml#L2188)<br>날짜 없는 코디 보관함 | 사용자 | 쿼리 `cursor`<br>쿼리 `limit` | 200 `SavedOutfitPage` |
| **POST** [`/api/v1/saved-outfits`](../backend/docs/openapi.yaml#L2240)<br>코디 조합 보관 | 사용자 | 본문 `SavedOutfitCreate`<br>헤더 `Idempotency-Key` 필수 | 201 `SavedOutfit` |
| **GET** [`/api/v1/saved-outfits/{savedOutfitId}`](../backend/docs/openapi.yaml#L2302)<br>보관 코디 조회 | 사용자 | 없음 | 200 `SavedOutfit` |
| **PATCH** [`/api/v1/saved-outfits/{savedOutfitId}`](../backend/docs/openapi.yaml#L2357)<br>보관 코디 수정 | 사용자 | 본문 `SavedOutfitPatch` | 200 `SavedOutfit` |
| **DELETE** [`/api/v1/saved-outfits/{savedOutfitId}`](../backend/docs/openapi.yaml#L2422)<br>보관 코디 삭제 | 사용자 | 없음 | 204 본문 없음 |
| **GET** [`/api/v1/outfit-folders`](../backend/docs/openapi.yaml#L3502)<br>내 폴더 목록 | 사용자 | 없음 | 200 `OutfitFolderList` |
| **POST** [`/api/v1/outfit-folders`](../backend/docs/openapi.yaml#L3547)<br>폴더 생성 | 사용자 | 본문 `FolderCreate`<br>헤더 `Idempotency-Key` 필수 | 201 `OutfitFolder` |
| **GET** [`/api/v1/outfit-folders/{folderId}`](../backend/docs/openapi.yaml#L3608)<br>폴더 조회 | 사용자 | 없음 | 200 `OutfitFolder` |
| **PATCH** [`/api/v1/outfit-folders/{folderId}`](../backend/docs/openapi.yaml#L3663)<br>폴더 수정 | 사용자 | 본문 `FolderPatch` | 200 `OutfitFolder` |
| **DELETE** [`/api/v1/outfit-folders/{folderId}`](../backend/docs/openapi.yaml#L3729)<br>폴더 삭제 | 사용자 | 없음 | 204 본문 없음 |
| **GET** [`/api/v1/outfit-folders/{folderId}/entries`](../backend/docs/openapi.yaml#L3779)<br>폴더 항목 조회 | 사용자 | 쿼리 `cursor`<br>쿼리 `limit` | 200 `FolderEntryPage` |
| **POST** [`/api/v1/outfit-folders/{folderId}/entries`](../backend/docs/openapi.yaml#L3847)<br>폴더에 항목 추가 | 사용자 | 본문 `FolderEntryCreate` | 200 `FolderEntry`<br>201 `FolderEntry` |
| **DELETE** [`/api/v1/outfit-folders/{folderId}/entries/{entryId}`](../backend/docs/openapi.yaml#L3925)<br>폴더에서 항목 제거 | 사용자 | 없음 | 204 본문 없음 |

## 피드와 따라입기

| 메서드와 경로 | 인증 | 요청 | 성공 응답 |
|---|---|---|---|
| **GET** [`/api/v1/feed`](../backend/docs/openapi.yaml#L2585)<br>공개 피드 탐색 | 사용자 | 쿼리 `cursor`<br>쿼리 `limit`<br>쿼리 `aesthetic_id`<br>쿼리 `weather_tag` | 200 `FeedPage` |
| **POST** [`/api/v1/feed`](../backend/docs/openapi.yaml#L2664)<br>공유 게시물 작성 | 사용자 | 본문 `FeedPostCreate`<br>헤더 `Idempotency-Key` 필수 | 201 `FeedPost` |
| **GET** [`/api/v1/feed/{postId}`](../backend/docs/openapi.yaml#L2725)<br>공유 게시물 상세 | 사용자 | 없음 | 200 `FeedPost` |
| **PATCH** [`/api/v1/feed/{postId}`](../backend/docs/openapi.yaml#L2781)<br>작성자 게시물 수정·공개전환 | 사용자 | 본문 `FeedPostPatch` | 200 `FeedPost` |
| **DELETE** [`/api/v1/feed/{postId}`](../backend/docs/openapi.yaml#L2847)<br>게시물 철회 | 사용자 | 없음 | 202 `DeleteAccepted` |
| **POST** [`/api/v1/feed/{postId}/media`](../backend/docs/openapi.yaml#L2905)<br>공유 전용 이미지 업로드 URL | 사용자 | 본문 `FeedMediaCreate`<br>헤더 `Idempotency-Key` 필수 | 201 `FeedMediaUpload` |
| **POST** [`/api/v1/feed/{postId}/media/{mediaId}/complete-upload`](../backend/docs/openapi.yaml#L2976)<br>공유 이미지 검증 | 사용자 | 헤더 `Idempotency-Key` 필수 | 200 `FeedPost` |
| **PUT** [`/api/v1/feed/{postId}/like`](../backend/docs/openapi.yaml#L3046)<br>좋아요 추가 | 사용자 | 없음 | 204 본문 없음 |
| **DELETE** [`/api/v1/feed/{postId}/like`](../backend/docs/openapi.yaml#L3095)<br>좋아요 취소 | 사용자 | 없음 | 204 본문 없음 |
| **GET** [`/api/v1/me/likes`](../backend/docs/openapi.yaml#L3146)<br>좋아요 목록 조회 | 사용자 | 쿼리 `cursor`<br>쿼리 `limit` | 200 `LikedPostPage` |
| **GET** [`/api/v1/me/posts`](../backend/docs/openapi.yaml#L3208)<br>내 게시물 | 사용자 | 쿼리 `cursor`<br>쿼리 `limit` | 200 `FeedPage` |
| **POST** [`/api/v1/mimic-jobs`](../backend/docs/openapi.yaml#L3262)<br>내 옷으로 따라입기 요청 | 사용자 | 본문 `MimicCreate`<br>헤더 `Idempotency-Key` 필수 | 202 `MimicResult` |
| **GET** [`/api/v1/mimic-jobs/{jobId}`](../backend/docs/openapi.yaml#L3324)<br>매칭 결과 조회 | 사용자 | 없음 | 200 `MimicResult` |
| **PUT** [`/api/v1/feed/{postId}/save`](../backend/docs/openapi.yaml#L3984)<br>게시물 저장 | 사용자 | 없음 | 204 본문 없음 |
| **DELETE** [`/api/v1/feed/{postId}/save`](../backend/docs/openapi.yaml#L4033)<br>게시물 저장 해제 | 사용자 | 없음 | 204 본문 없음 |
| **GET** [`/api/v1/me/saved-posts`](../backend/docs/openapi.yaml#L4084)<br>저장한 게시물 조회 | 사용자 | 쿼리 `cursor`<br>쿼리 `limit` | 200 `SavedPostPage` |

## 사진 업로드

| 메서드와 경로 | 인증 | 요청 | 성공 응답 |
|---|---|---|---|
| **POST** [`/api/v1/media-uploads`](../backend/docs/openapi.yaml#L3382)<br>프로필 이미지·OOTD 사진 업로드 URL | 사용자 | 본문 `MediaUploadCreate`<br>헤더 `Idempotency-Key` 필수 | 201 `MediaUploadCreated` |
| **POST** [`/api/v1/media-uploads/{uploadId}/complete-upload`](../backend/docs/openapi.yaml#L3444)<br>업로드 검증 | 사용자 | 없음 | 200 `MediaUploadVerified` |

## 서버 간 콜백

| 메서드와 경로 | 인증 | 요청 | 성공 응답 |
|---|---|---|---|
| **POST** [`/api/internal/analysis-jobs/{jobId}/result`](../backend/docs/openapi.yaml#L2011)<br>기존 작업자의 분석 결과 수신 | 작업자 서명 | 본문 `AnalysisCallback`<br>헤더 `X-Worker-Timestamp` 필수 | 200 `CallbackAccepted` |
| **POST** [`/api/internal/ai/analysis-result`](../backend/docs/openapi.yaml#L2101)<br>AI 서버 v1 분석 결과 수신 | AI 서명 | 본문 `AnalysisCallbackV1`<br>헤더 `X-AI-Timestamp` 필수 | 200 `AnalysisCallbackV1Accepted` |
