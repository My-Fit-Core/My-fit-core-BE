# 요구사항과 화면별 시험 기준

2026-12-02 개발 기준이다. 백엔드 커밋은 `d42ad4d`다. 이 표의 마지막 열은 인수 조건이다. 실제 시험 결과는 [모바일 시험 이슈](https://github.com/My-Fit-Core/My-fit-core-BE/issues/6)에 기록한다.

[제품 요구사항](../../backend/docs/product/PRD.md) · [화면 목록](../../backend/docs/design/SCREENS.md) · [API 명세](../../backend/docs/openapi.yaml) · [전체·기능별 도면](index.html)

```mermaid
flowchart TD
  A["카카오 로그인"] --> B["최초 로그인: 온보딩"]
  A -->|기존 사용자| H["홈"]
  B --> H
  H --> W["날씨와 추천"]
  W --> C["착장 캘린더"]
  W --> S["코디 보관함"]
  R["옷장: 사진 등록·검수"] -->|보유 의류| W
  C -->|사용자가 공유| F["소셜피드"]
  F -->|따라입기 결과 저장| S
  H -->|메뉴| M["마이페이지"]
```

| 기능 ID | 화면 ID | 사용자 행동 | API 작업 ID | 인수 조건 |
|---|---|---|---|---|
| Login-001 | ONB-01, ONB-02 | 카카오로 로그인한다. | `getMe` | 인증 후 본인 프로필을 읽는다. 실패하거나 취소하면 로그인 화면으로 돌아간다. |
| OnBoarding-001 | ONB-03 | 추구미를 직접 선택할지 결정한다. | `saveOnboardingState` | 선택한 경로가 열린다. |
| OnBoarding-002 | ONB-04, ONB-05 | 활성 목록에서 주 추구미와 보조 추구미를 고른다. | `listAesthetics`, `replaceAestheticPreferences` | 주 추구미 한 개를 저장한다. 보조 추구미는 최대 두 개다. |
| OnBoarding-003 | ONB-06, ONB-07 | 사진으로 추구미를 진단한다. | 화면 처리 | 진단 이미지와 산식은 결정 대기다. 실제 API 모드에서는 직접 선택으로 이동한다. |
| OnBoarding-004 | ADD-17 | 옷 등록 방법을 확인한다. | `saveOnboardingState` | 안내를 마치면 홈으로 이동한다. |
| HOM-001 | HOM-01, ADD-12 | 메뉴에서 마이페이지를 연다. | `getMe` | 내 프로필을 표시한다. |
| HOM-002 | HOM-01, ADD-03, ADD-05 | 현재 위치 또는 선택한 시·도의 날씨를 조회한다. | `getCurrentWeather` | 위치 거절 시 지역을 선택한다. 조회 실패 시 다시 시도한다. |
| HOM-003 | HOM-01 | 추천에 사용할 추구미를 고른다. | `listAesthetics`, `getMe` | 계정의 선호와 선택값을 구분한다. |
| HOM-004 | HOM-01, ADD-02, ADD-16 | 옷장과 날씨를 기준으로 코디를 추천한다. | `createRecommendation`, `getRecommendation` | 후보가 부족하면 반환된 수와 사유를 표시한다. 목표 수는 세 개다. |
| HOM-005 | HOM-02 | 추천을 보관하거나 오늘 입은 옷으로 기록한다. | `createSavedOutfit`, `acceptRecommendation` | 사용자가 선택한 동작만 저장한다. |
| SYS-001 | SYS-01, SYS-02 | 옷장·캘린더·홈·스타일믹스·소셜피드를 이동한다. | 화면 처리 | 하단 탭은 다섯 개다. 마이페이지는 별도 메뉴로 연다. |
| CLO-001 | CLO-01, CLO-02, CLO-03, CLO-04, CLO-05 | 대분류와 소분류로 옷장을 조회한다. | `listGarments` | 옷장이 비면 첫 등록을 안내한다. 필터 결과가 비면 필터를 바꿀 수 있다. |
| CLO-002 | SYS-03, CLO-06, CLO-07, ADD-08 | 촬영하거나 앨범에서 사진을 고른다. | `createGarmentBatch`, `getGarmentBatch`, `refreshUploadUrl`, `completeGarmentUpload` | 파일을 비공개 저장소에 올린다. 업로드 재시도 시 같은 배치를 사용한다. |
| CLO-003 | ADD-01, CLO-08, CLO-09, CLO-10 | 동의를 받은 뒤 분석 작업을 생성한다. | `createAnalysisJob`, `getAnalysisJob`, `retryAnalysisJob` | 작업 지연 시 같은 작업을 조회한다. 겹침 반려 시 새 사진으로 새 배치를 만든다. |
| CLO-004 | CLO-11, CLO-12, CLO-13, CLO-14, CLO-15, CLO-16 | 초안을 검수하고 선택한 옷만 확정한다. | `listGarmentDrafts`, `updateGarmentDraft`, `confirmGarmentBatch` | 분류·이름·비고를 수정한다. 선택 항목이 없으면 저장할 수 없다. |
| CLO-005 | CLO-17, CLO-18 | 옷의 원본과 분리 이미지를 확인한다. | `getGarment`, `updateGarment`, `deleteGarment` | 최신 버전으로 수정한다. 다른 계정은 개인 옷을 조회할 수 없다. |
| STC-001 | STY-05, ADD-13 | 보유 의류로 코디를 만들고 보관한다. | `createSavedOutfit`, `addFolderEntry` | 선택한 의류와 폴더를 다시 조회한다. |
| STC-002 | CAL-01, CAL-03 | 월별 기록과 빈 날짜를 확인한다. | `getOotdCalendar`, `listOotdEntries` | 날짜별 건수와 대표 기록을 표시한다. |
| STC-003 | CAL-04, ADD-14 | 입은 옷을 골라 착장을 기록한다. | `createMediaUpload`, `completeMediaUpload`, `createManualOotd` | 연결 옷은 필수다. 선택한 사진은 검증 후 연결한다. |
| STC-004 | CAL-02, CAL-05, ADD-07 | 기록을 조회·수정·삭제하거나 피드 작성으로 이동한다. | `getOotd`, `updateOotdEntry`, `deleteOotdEntry`, `createFeedPost` | 게시를 취소하면 기록 상세로 돌아간다. 게시를 선택하면 사진 공개 절차를 거친다. |
| STC-005 | STY-01, STY-02, STY-03, STY-04, ADD-06 | 폴더에 코디와 게시물을 보관한다. | `listSavedOutfits`, `getSavedOutfit`, `updateSavedOutfit`, `deleteSavedOutfit`, `listOutfitFolders`, `createOutfitFolder`, `getOutfitFolder`, `updateOutfitFolder`, `deleteOutfitFolder`, `listFolderEntries`, `removeFolderEntry` | 폴더에서 제거해도 원본은 남는다. 한 항목을 여러 폴더에 둘 수 있다. |
| STC-006 | ADD-11 | 옷장 활용 통계를 조회한다. | `getClosetStatistics` | 활성 의류와 착용 기록으로 통계를 표시한다. |
| FED-001 | FED-01, FED-04, ADD-09 | 추구미와 날씨 태그로 피드를 조회한다. | `listFeed`, `getFeedPost` | 결과가 없으면 빈 목록을 표시한다. |
| FED-002 | FED-09, FED-10, FED-11, FED-12, ADD-15 | 옷장 의류와 공개용 사진을 연결해 게시한다. | `createFeedPost`, `createFeedMediaUpload`, `completeFeedMedia`, `updateFeedPost` | 비공개 초안을 만든다. 피드 사진 업로드를 확인한 뒤 공개한다. |
| FED-003 | FED-02 | 좋아요를 추가하거나 취소한다. | `likeFeedPost`, `unlikeFeedPost` | 게시물 저장 상태는 유지한다. |
| FED-004 | FED-05, FED-06, FED-08 | 피드 코디를 내 옷으로 따라 입는다. | `createMimicJob`, `getMimicJob`, `createSavedOutfit` | 매칭 결과를 보관하면 따라입기 출처를 함께 저장한다. |
| FED-005 | FED-07 | 매칭 후보가 없으면 등록 경로를 안내한다. | `getMimicJob` | 사용자는 옷을 등록하거나 게시물로 돌아갈 수 있다. |
| FED-006 | FED-03, ADD-18, ADD-19 | 게시물을 저장하거나 저장을 취소한다. | `saveFeedPost`, `unsaveFeedPost`, `listSavedPosts`, `addFolderEntry` | 저장을 취소하면 그 게시물의 폴더 항목도 제거한다. |
| MYP-001 | MYP-01, MYP-04, MYP-05 | 프로필 이름과 사진을 수정한다. | `getMe`, `createMediaUpload`, `completeMediaUpload`, `updateMe` | 업로드를 확인한 사진을 연결한다. |
| MYP-002 | MYP-07 | 주 추구미와 보조 추구미를 수정한다. | `replaceAestheticPreferences` | 다시 조회하면 저장한 선택값이 보인다. |
| MYP-003 | MYP-08, ADD-10 | 좋아요한 게시물을 조회한다. | `listLikedPosts` | 비공개 게시물은 자리 표시를 사용한다. 삭제한 게시물은 목록에서 제거한다. |
| MYP-004 | MYP-02, MYP-03 | 로그아웃하거나 탈퇴를 확인한다. | `requestAccountDeletion` | 탈퇴 요청의 접수 상태를 확인한다. 저장 파일 정리와 카카오 연결 해제의 운영 상태를 별도 확인한다. |
| MYP-005 | MYP-09, ADD-04 | 내 게시물을 조회·수정·삭제한다. | `listMyPosts`, `getFeedPost`, `updateFeedPost`, `deleteFeedPost` | 다른 사용자의 게시물을 수정할 수 없다. |
| MYP-006 | MYP-06 | 외부 SNS 링크를 수정한다. | `updateMe` | 프로필을 다시 열면 저장한 링크가 보인다. |
| MYP-007 | MYP-10 | 알림 사용 여부와 수신 시간을 저장한다. | `getNotificationSettings`, `updateNotificationSettings` | 설정값을 다시 조회한다. 푸시 발송은 별도 검증 대상이다. |

API 명세에는 사용자 요청 65개와 분석 결과를 받는 내부 요청 2개가 있다. `listTpoPresets`는 기존 클라이언트 호환용이다. 실제 GPU 분석, 원격 DB 반영, 배포 환경의 로그인과 등록 완료 여부는 각 환경에서 확인한다.
