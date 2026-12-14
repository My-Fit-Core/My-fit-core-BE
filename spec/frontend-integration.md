# MAFICO 제품 프론트 연동 · 개발 AI 입력문

이 파일 전체를 개발 AI에 입력한다. 작업자는 `My-Fit-Core/My-Fit-Core-Front`의 React 개발자다. 사용자가 지정한 화면을 API에 연결하라. 연결 결과를 시험하라. 먼저 카카오로 로그인하라. 내 프로필을 조회하라. 다음으로 사진 한 장을 옷장에 등록하라. 앱을 다시 열어 같은 옷을 조회하라.

## 근거와 작업 범위

실행 전 [시험 환경 인계표](frontend-test-environment.md)에서 서버 주소, 배포 버전, DB 적용 범위와 시험용 워커 모드를 확인하라.

| 항목 | 작업 지시 |
|---|---|
| 프론트 기준 | [제품 React 커밋 e73f7d7](https://github.com/My-Fit-Core/My-Fit-Core-Front/tree/e73f7d75d2d671ef46e0508c6daecc64d28d35bc)을 기준으로 삼아라. 작업 전에 현재 브랜치의 차이를 확인하라. 기존 화면과 디자인을 유지하라. |
| 계약 기준 | 아래 표는 [백엔드 PR #2 명세 e2a1ae6](https://github.com/My-Fit-Core/My-fit-core-BE/blob/e2a1ae6c596504f27d30d3075f8aacb6eccde420/backend/docs/openapi.yaml)에서 추출했다. 스키마에서 필드의 자료형과 허용값을 확인하라. 필드 생략과 `null` 전송의 처리 규칙을 확인하라. GitHub 링크를 열 수 없으면 같은 커밋의 `backend/docs/openapi.yaml`을 사용하라. |
| 서버 버전 | 2026-12-02 확인 시 PR #2는 검토 중이다. 배포 커밋을 확인하라. 그 버전의 API에 연결하라. 기존 서버는 [main 명세 65efb2a](https://github.com/My-Fit-Core/My-fit-core-BE/blob/65efb2a1bcfdd6f0216cb0d0c0de4876c8904d76/backend/docs/openapi.yaml)와 대조하라. 원피스와 소분류는 PR #2의 코드와 마이그레이션을 갖춘 로컬 환경에서 시험하라. |
| 시험 범위 | 제품 프론트는 사용자 API를 호출한다. 분석 결과는 시험용 작업자가 반환한다. GPU에서 실제 모델을 실행하는 시험은 별도로 진행한다. 공개 Flutter 데모의 목업 결과와 제품 시험 결과를 구분하라. |

## PR #12의 추가 분기

시험 서버에 [개발 계약 d42ad4d](https://github.com/My-Fit-Core/My-fit-core-BE/blob/d42ad4d192a24ff16fc4eb33c27bb30081b9aef4/backend/docs/openapi.yaml)가 있는지 확인하라. 작업 조회 결과에서 `status=failed`, `error.code=GARMENTS_OVERLAP`, `retryable=false`를 확인하라. `overlap_regions`에 영역이 있으면 회전 보정된 사진 위에 표시하라. 사진과 영역에 같은 확대·축소와 잘라내기를 적용하라. 빈 배열이면 재촬영 안내만 표시하라. 같은 작업의 재시도는 409다. 새 사진으로 새 배치를 만들어라.

## 환경과 인증

| 항목 | 지시 |
|---|---|
| 실행 | Node.js 22.12 이상과 npm 10 이상을 사용하라. `npm ci`를 실행하라. 설치가 끝나면 `npm run dev`를 실행하라. 기준 커밋의 로그인은 목업이다. Supabase 인증 클라이언트 연결이 필요하다. |
| 기본 주소 | 환경별 API 주소와 서버 커밋을 백엔드에서 받아라. `VITE_API_BASE_URL`에는 `/api/v1`을 포함하라. PC 예시는 `http://localhost:3000/api/v1`이다. 아래 표는 전체 경로다. 기본 주소 뒤에 붙일 때는 `/api/v1`을 한 번만 사용하라. 실물 휴대폰에는 접근 가능한 HTTPS 주소를 사용하라. |
| 인증 설정 | 제안 변수 `VITE_SUPABASE_URL`과 `VITE_SUPABASE_PUBLISHABLE_KEY`를 읽어라. 같은 시험 프로젝트의 URL과 공개 키를 사용하라. 백엔드 담당자는 프론트 접속 주소(origin)를 CORS 허용 목록에 등록한다. 인증 담당자는 앱 복귀 URL을 Supabase Redirect URLs에 등록한다. 인증 담당자는 카카오 콘솔에 Supabase의 `/auth/v1/callback` 주소를 등록한다. |
| 인증 요청 | 보호 API에 `Authorization: Bearer <사용자 access_token>`을 보내라. 사용자 토큰은 로그인 세션에서 얻어라. 서버 전용 키와 DB 비밀번호는 서버에 보관하라. 설정값이 없으면 필요한 항목과 담당자를 보고하라. |
| 첫 연결 | 토큰 없이 `GET /me`가 401 JSON을 반환하는지 확인하라. 로그인 후 같은 경로가 200을 반환하는지 확인하라. `onboarding_completed`가 `true`이면 홈을 열어라. `false`이면 온보딩 화면을 열어라. 404는 조회 오류다. 사용자가 동의를 취소하면 로그인 화면에서 재시작하게 하라. |

## 기능별 동작

| 기능 | 구현 지시 |
|---|---|
| 온보딩 | `GET /aesthetics`로 목록을 읽어라. 선택한 추구미는 `PUT /me/aesthetics`로 저장하라. 완료 상태는 `PUT /me/onboarding`으로 저장하라. |
| 날씨·추천 | 날씨 요청에는 좌표 쌍 또는 `region_code`를 보내라. 추천은 `POST /recommendations`를 사용하라. 보관 코디는 `POST /saved-outfits`를 사용하라. |
| 옷장·캘린더 | 옷장 페이지 응답의 `next_cursor`를 다음 요청의 `cursor`로 사용하라. 옷 수정에는 최신 `expected_version`을 보내라. 캘린더는 월별 대표 기록, 기간별 목록, 착장 상세 순서로 조회하라. |
| 피드 | 비공개 게시물 초안을 만들어라. 게시물 사진을 업로드하라. 업로드 완료 후 공개하라. 좋아요와 저장 상태를 각각 관리하라. 204 응답은 본문 없이 처리하라. |
| 원피스 시험 | PR #2 로컬 환경에서 원피스 `dress`와 소분류 `mini_dress`, `long_dress`를 시험하라. 목록 밖 소분류를 전송하면 422를 표시하라. |

## 사진 등록

| 순서 | 요청과 판정 기준 |
|---|---|
| 1. 배치 생성 | `POST /garment-batches`에 실제 `content_type`과 바이트 수 `file_size`를 보내라. JPEG·PNG·WebP를 허용한다. 크기는 1~20,971,520바이트다. HEIC는 변환하거나 재선택을 안내하라. 201 응답에서 `batch.id`와 `upload`를 보관하라. |
| 2. 파일 전송 | `upload.url`에 파일 바이트를 보내라. `upload.method`, `upload.headers`, `upload.expires_at`을 사용하라. 서명 URL에는 서버가 지정한 업로드 헤더만 사용하라. 제품 API용 Bearer 헤더를 분리하라. |
| 3. 완료 확인 | 같은 배치의 `complete-upload`를 호출하라. 응답을 잃으면 배치를 조회하라. 이미 올라간 파일은 완료 요청을 재시도하라. 파일이 없고 상태가 `awaiting_upload`이면 같은 배치의 `upload-url`로 새 주소를 받아라. |
| 4. 작업 조회 | `POST /garment-batches/{batchId}/analysis-jobs`로 분석 작업을 생성하라. 202 응답의 `id`를 사용해 작업을 조회하라. `queued`·`running`이면 기다려라. 대기 시간을 제한하라. 제한 시간에 도달하면 같은 작업을 다시 조회하는 버튼을 표시하라. |
| 5. 검수 | 배치의 `drafts`에서 `items[]`를 읽어라. `image`, `current_attributes`, `version`을 사용하라. 수정 요청에 `expected_version`과 `attributes`를 보내라. 부분 성공이면 검수 가능한 옷을 표시하라. 검출 결과가 없으면 재촬영을 안내하라. |
| 6. 저장 | 배치의 `confirm`에 선택한 `draft_ids`와 최신 `draft_versions`를 보내라. 두 필드의 ID 집합을 일치시켜라. 한 번에 옷 1~6개를 확정하라. 제외한 옷은 집합에서 빼라. 201 응답의 `garments[].id`를 보관하라. 앱에 다시 접속하면 같은 ID로 옷 상세를 조회하라. |
| 7. 중복 방지 | 배치 생성, 업로드 완료, 작업 생성, 확정 등 아래 표에서 필수로 표시한 작업마다 새 `Idempotency-Key`를 만들어라. 같은 요청을 재전송할 때는 같은 키와 같은 본문을 사용하라. |

## 오류 처리와 결과 보고

| 조건 | 처리 |
|---|---|
| 401·403 | 401이면 세션을 확인하라. 복구할 수 없으면 로그인을 안내하라. 403 `AI_NOTICE_REQUIRED`이면 고지를 표시하라. 사용자가 동의하면 `PATCH /me`로 `{"ai_notice_accepted":true}`를 보내라. 동의를 저장하면 분석 작업 생성을 재시도하라. |
| 404·409·422 | 404이면 대상과 계정을 확인하라. 409이면 최신 상태나 버전을 읽어라. 422이면 필드와 허용값을 확인하라. |
| 429·5xx·연결 실패 | 서버 오류의 `error.code`, `error.retryable`, `error.request_id`를 읽어라. 429에서 `Retry-After`를 받으면 그 시간만큼 기다려라. 연결 실패에는 응답이 없을 수 있다. |
| 시험 | 첫 로그인, 온보딩 완료 계정, 옷 등록 후 재조회, 다른 계정의 접근 거부, 같은 요청의 중복 방지를 확인하라. 제품 React와 Flutter 데모를 각각 시험하라. Flutter 담당자는 웹과 Android APK에 같은 변경과 빌드 설정을 적용한다. 두 버전을 함께 배포한다. 웹은 Android Chrome과 iOS Safari에서 확인하라. APK 결과는 별도 행에 기록하라. |
| 보고 형식 | **환경·기기 / 프론트·백엔드 커밋 / 화면·요청 / 기대값 / 실제값·HTTP 상태·요청 ID / 통과·실패·미실행** 순서로 적어라. 실제 실행한 범위만 통과로 표시하라. 토큰, 서명 URL, 사용자 사진은 보고서에서 빼라. |

## 프론트 API 색인

65개 요청을 수록했다. 공개 요청과 사용자 토큰이 필요한 요청을 구분했다. 경로의 중괄호에는 실제 ID를 넣어라. 스키마 이름으로 기준 OpenAPI에서 필드를 찾아라. 사용 중단 예정인 `GET /api/v1/tpo-presets`는 기존 호출을 점검할 때만 참조하라.

| 메서드·전체 경로 | 인증 | 본문·쿼리·헤더 | 성공 응답 |
|---|---|---|---|
| `GET /api/v1/me` | 사용자 토큰 | 없음 | 200 `Profile` |
| `PATCH /api/v1/me` | 사용자 토큰 | 본문 `ProfilePatch` | 200 `Profile` |
| `DELETE /api/v1/me` | 사용자 토큰 | 헤더 `Idempotency-Key` (필수) | 202 `DeleteAccepted` |
| `GET /api/v1/aesthetics` | 공개 | 없음 | 200 `AestheticList` |
| `GET /api/v1/tpo-presets` | 공개 | 없음 | 200 `TpoList` |
| `PUT /api/v1/me/aesthetics` | 사용자 토큰 | 본문 `PreferencesInput` | 200 `Preferences` |
| `POST /api/v1/garment-batches` | 사용자 토큰 | 본문 `BatchCreate` · 헤더 `Idempotency-Key` (필수) | 201 `BatchCreated` |
| `GET /api/v1/garment-batches/{batchId}` | 사용자 토큰 | 없음 | 200 `Batch` |
| `POST /api/v1/garment-batches/{batchId}/upload-url` | 사용자 토큰 | 없음 | 200 `SignedUpload` |
| `POST /api/v1/garment-batches/{batchId}/complete-upload` | 사용자 토큰 | 헤더 `Idempotency-Key` (필수) | 200 `Batch` |
| `POST /api/v1/garment-batches/{batchId}/analysis-jobs` | 사용자 토큰 | 헤더 `Idempotency-Key` (필수) | 202 `AnalysisJob` |
| `GET /api/v1/analysis-jobs/{jobId}` | 사용자 토큰 | 없음 | 200 `AnalysisJob` |
| `POST /api/v1/analysis-jobs/{jobId}/retry` | 사용자 토큰 | 헤더 `Idempotency-Key` (필수) | 202 `AnalysisJob` |
| `GET /api/v1/garment-batches/{batchId}/drafts` | 사용자 토큰 | 없음 | 200 `DraftList` |
| `PATCH /api/v1/garment-drafts/{draftId}` | 사용자 토큰 | 본문 `DraftPatch` | 200 `GarmentDraft` |
| `POST /api/v1/garment-batches/{batchId}/confirm` | 사용자 토큰 | 본문 `ConfirmBatch` · 헤더 `Idempotency-Key` (필수) | 201 `ConfirmResult` |
| `GET /api/v1/garments` | 사용자 토큰 | 쿼리 `cursor` · 쿼리 `limit` · 쿼리 `category` · 쿼리 `subcategory` | 200 `GarmentPage` |
| `GET /api/v1/garments/{garmentId}` | 사용자 토큰 | 없음 | 200 `Garment` |
| `PATCH /api/v1/garments/{garmentId}` | 사용자 토큰 | 본문 `GarmentPatch` | 200 `Garment` |
| `DELETE /api/v1/garments/{garmentId}` | 사용자 토큰 | 헤더 `Idempotency-Key` (필수) | 202 `DeleteAccepted` |
| `GET /api/v1/weather/current` | 사용자 토큰 | 쿼리 `lat` · 쿼리 `lon` · 쿼리 `region_code` | 200 `WeatherSnapshot` |
| `POST /api/v1/recommendations` | 사용자 토큰 | 본문 `RecommendationRequest` · 헤더 `Idempotency-Key` (필수) | 201 `RecommendationSet` |
| `GET /api/v1/recommendations/{recommendationId}` | 사용자 토큰 | 없음 | 200 `RecommendationSet` |
| `POST /api/v1/recommendations/{recommendationId}/accept` | 사용자 토큰 | 본문 `AcceptRecommendation` · 헤더 `Idempotency-Key` (필수) | 201 `Ootd` |
| `GET /api/v1/ootd` | 사용자 토큰 | 쿼리 `from` (필수) · 쿼리 `to` (필수) · 쿼리 `cursor` · 쿼리 `limit` | 200 `OotdPage` |
| `POST /api/v1/ootd` | 사용자 토큰 | 본문 `OotdCreate` · 헤더 `Idempotency-Key` (필수) | 201 `Ootd` |
| `GET /api/v1/ootd/calendar` | 사용자 토큰 | 쿼리 `from` (필수) · 쿼리 `to` (필수) | 200 `OotdCalendar` |
| `PATCH /api/v1/ootd/{ootdId}` | 사용자 토큰 | 본문 `OotdPatch` | 200 `Ootd` |
| `DELETE /api/v1/ootd/{ootdId}` | 사용자 토큰 | 헤더 `Idempotency-Key` (필수) | 204 본문 없음 |
| `GET /api/v1/ootd/{ootdId}` | 사용자 토큰 | 없음 | 200 `Ootd` |
| `GET /api/v1/saved-outfits` | 사용자 토큰 | 쿼리 `cursor` · 쿼리 `limit` | 200 `SavedOutfitPage` |
| `POST /api/v1/saved-outfits` | 사용자 토큰 | 본문 `SavedOutfitCreate` · 헤더 `Idempotency-Key` (필수) | 201 `SavedOutfit` |
| `GET /api/v1/saved-outfits/{savedOutfitId}` | 사용자 토큰 | 없음 | 200 `SavedOutfit` |
| `PATCH /api/v1/saved-outfits/{savedOutfitId}` | 사용자 토큰 | 본문 `SavedOutfitPatch` | 200 `SavedOutfit` |
| `DELETE /api/v1/saved-outfits/{savedOutfitId}` | 사용자 토큰 | 없음 | 204 본문 없음 |
| `GET /api/v1/closet/statistics` | 사용자 토큰 | 생략 또는 `report=wear_30d` | 생략하면 누적 `ClosetStats`. 리포트는 `period`와 `top`·`bottom`의 `registered_count`, `most_worn`, `least_worn`을 반환한다. 각 카드의 `wear_count`는 기간 내 횟수다. |
| `PUT /api/v1/me/onboarding` | 사용자 토큰 | 본문 `OnboardingState` | 200 `OnboardingState` |
| `GET /api/v1/feed` | 사용자 토큰 | 쿼리 `cursor` · 쿼리 `limit` · 쿼리 `aesthetic_id` · 쿼리 `weather_tag` | 200 `FeedPage` |
| `POST /api/v1/feed` | 사용자 토큰 | 본문 `FeedPostCreate` · 헤더 `Idempotency-Key` (필수) | 201 `FeedPost` |
| `GET /api/v1/feed/{postId}` | 사용자 토큰 | 없음 | 200 `FeedPost` |
| `PATCH /api/v1/feed/{postId}` | 사용자 토큰 | 본문 `FeedPostPatch` | 200 `FeedPost` |
| `DELETE /api/v1/feed/{postId}` | 사용자 토큰 | 없음 | 202 `DeleteAccepted` |
| `POST /api/v1/feed/{postId}/media` | 사용자 토큰 | 본문 `FeedMediaCreate` · 헤더 `Idempotency-Key` (필수) | 201 `FeedMediaUpload` |
| `POST /api/v1/feed/{postId}/media/{mediaId}/complete-upload` | 사용자 토큰 | 헤더 `Idempotency-Key` (필수) | 200 `FeedPost` |
| `PUT /api/v1/feed/{postId}/like` | 사용자 토큰 | 없음 | 204 본문 없음 |
| `DELETE /api/v1/feed/{postId}/like` | 사용자 토큰 | 없음 | 204 본문 없음 |
| `GET /api/v1/me/likes` | 사용자 토큰 | 쿼리 `cursor` · 쿼리 `limit` | 200 `LikedPostPage` |
| `GET /api/v1/me/posts` | 사용자 토큰 | 쿼리 `cursor` · 쿼리 `limit` | 200 `FeedPage` |
| `POST /api/v1/mimic-jobs` | 사용자 토큰 | 본문 `MimicCreate` · 헤더 `Idempotency-Key` (필수) | 202 `MimicResult` |
| `GET /api/v1/mimic-jobs/{jobId}` | 사용자 토큰 | 없음 | 200 `MimicResult` |
| `POST /api/v1/media-uploads` | 사용자 토큰 | 본문 `MediaUploadCreate` · 헤더 `Idempotency-Key` (필수) | 201 `MediaUploadCreated` |
| `POST /api/v1/media-uploads/{uploadId}/complete-upload` | 사용자 토큰 | 없음 | 200 `MediaUploadVerified` |
| `GET /api/v1/outfit-folders` | 사용자 토큰 | 없음 | 200 `OutfitFolderList` |
| `POST /api/v1/outfit-folders` | 사용자 토큰 | 본문 `FolderCreate` · 헤더 `Idempotency-Key` (필수) | 201 `OutfitFolder` |
| `GET /api/v1/outfit-folders/{folderId}` | 사용자 토큰 | 없음 | 200 `OutfitFolder` |
| `PATCH /api/v1/outfit-folders/{folderId}` | 사용자 토큰 | 본문 `FolderPatch` | 200 `OutfitFolder` |
| `DELETE /api/v1/outfit-folders/{folderId}` | 사용자 토큰 | 없음 | 204 본문 없음 |
| `GET /api/v1/outfit-folders/{folderId}/entries` | 사용자 토큰 | 쿼리 `cursor` · 쿼리 `limit` | 200 `FolderEntryPage` |
| `POST /api/v1/outfit-folders/{folderId}/entries` | 사용자 토큰 | 본문 `FolderEntryCreate` | 201 `FolderEntry` · 200 `FolderEntry` |
| `DELETE /api/v1/outfit-folders/{folderId}/entries/{entryId}` | 사용자 토큰 | 없음 | 204 본문 없음 |
| `PUT /api/v1/feed/{postId}/save` | 사용자 토큰 | 없음 | 204 본문 없음 |
| `DELETE /api/v1/feed/{postId}/save` | 사용자 토큰 | 없음 | 204 본문 없음 |
| `GET /api/v1/me/saved-posts` | 사용자 토큰 | 쿼리 `cursor` · 쿼리 `limit` | 200 `SavedPostPage` |
| `GET /api/v1/me/notification-settings` | 사용자 토큰 | 없음 | 200 `NotificationSettings` |
| `PUT /api/v1/me/notification-settings` | 사용자 토큰 | 본문 `NotificationSettingsPut` | 200 `NotificationSettings` |
