# 세션 인계

갱신: 2026-11-17. 아래 이전 기록은 당시 검증 이력이며 최신 배포 상태를 보장하지 않는다.

## 최신 handoff 대조·플로우 검증 재개

- [연동 정합성·플로우 검증 PLAN](2026-11-17_연동정합성_플로우검증_PLAN.md)에 화면 ID별 시나리오, 실행 조건, 재개 순서를 기록했다. 백엔드가 플로우 테스트까지 담당한다.
- 실제 피드 ID→목업 저장 404 가능성, 폴더 entries 페이지 누락, 문서 상태·진단 경로 차이를 프론트에 전달했다. 추가 API 계약 변경 요청은 없다.
- 현재 dev-server/hosted-e2e는 원격 Supabase를 사용한다. 로컬 격리 환경과 HTTP 테스트 실행 대상 분리부터 진행한다. 아직 새 플로우를 실행하지 않았고 목업 해제 가능한 경로도 없다.

## 2026-11-17 R7 완료·R8 점검·R9 적용 대기

- R7 진단 제외 7개 기능의 OpenAPI·migration·구현·로컬 테스트 완료. HTTP 152개·SQL 파일 18개·계약 66/66 통과 당시 기록은 [R7 RESULT](2026-11-17_R7_v05_RESULT.md). 신규 migration 2개와 앞선 OOTD/feed 1개가 있으며 로컬 전체는 21개다. 원격 적용·배포·커밋 없음.
- 팀 공유는 같은 Vercel 계정의 새 프론트 프로젝트 웹 링크, 목업 먼저 → live. 카카오 로그인·계정까지 연결하고 실제 공유는 각자의 카카오 계정을 사용한다. 설정은 사용자, 프론트 OAuth/UI는 프론트 세션 담당이다.
- R8: create_profile은 사용자 ID만 사용하여 이메일 없이 프로필 생성 가능. 기본 폴더도 생성한다. Supabase Kakao의 Allow users without an email 설정이 필요하다. GET /me의 onboarding_completed로 온보딩 여부를 판단한다. readiness는 jwt_supported_oauth_unverified이며 503/ready:false 유지. 실제 OAuth 미검증.
- R8 보완 후 최신 로컬 검증: HTTP 153/153, SQL 테스트 파일 19개, migration 21개, OpenAPI 46경로 통과. R7의 152개/18개 수치는 완료 당시 기록이다.
- DELETE /me는 본인 public 데이터 삭제 → Storage 정리 큐 등록 → Auth 사용자 삭제까지다. Storage 실제 삭제 worker·Kakao unlink는 미구현이다. 데모 계정 3개는 live 공유 전 교체/삭제 선택 및 승인 필요, 이번에는 변경하지 않았다.
- R9 dry-run은 2026-11-17 MAPIKO 대상에서 임시 login role 생성 중 supabase_admin 인증 실패(28P01). MCP migration 이력 조회도 권한 거절. 미적용 목록은 미확정이며 push 승인 단계에 도달하지 않았다. 연결 복구 후 dry-run 목록을 다시 보고하고 사용자 승인 후 한 번에 push한다. 상세: [R8/R9 점검](2026-11-17_R8_R9_점검.md).
- R4 후보는 PC SegFormer 의류 분할 + SAM tiny 경계 보정, 기존 HMAC callback 유지. 담당·채택은 사용자 결정 대기. 진단 이미지·Q1/Q2 UI 등 기존 미결을 확정하지 않는다.

## 2026-11-16 인계

- 두 세션: 프론트 `claude_304c37f2_7874_4e39_9569_9f5e364be558`, 백엔드 `claude_7890fb6d_596e_44c5_86fb_24fc53203870`의 대화·문서를 대조했다.
- 사용자 결정·조율 명세·미결 제안·구현 상태: [프론트 계획](2026-11-13_프론트_최종디자인_PLAN.md). API 초안: [백엔드 계획](2026-11-11_최종디자인대응_PLAN.md), 파일 범위: [분담](2026-11-13_프론트_백엔드_분담.md).
- UI는 로그인·홈·옷장·피드·폴더 일부까지. 임시 옷 그림 제거됨. 나머지 화면은 단계적으로 교체 중. v0.5 신규 API는 목업만 있으며 서버 OpenAPI·migration 반영 전이다.
- 이번 수정: 작성 날씨 `weather_tag` 7종, 저장·좋아요·폴더의 `SavedPostView` 통일, 폴더 비공개 내용·이미지·이동 차단, 게시물 삭제 시 폴더 항목 제거. 목업에서도 구 날씨 요청을 422로 거절한다.
- 실행 순서: 프론트 코드 정리·검증 → 그 코드 기준 API·인프라 대조·수정 → 서버 구현·로컬 검증 → live 연결. UI 우선, 배포 후순위. mock 검증을 실제 서버 연동 검증으로 간주하지 않는다.
- 미결: Q1 저장 목록+선택 폴더, Q2 OOTD 날씨 선택, 로고 정식 채택·일부 ADD 화면 모양·진단 이미지/산식·배포용 AI 처리 방식. 기존 제안으로 진행 중인 항목과 사용자 확정을 구분한다.
- 검증: `flutter test --no-pub` 전체 4개 통과(날씨 계약, 비공개→재공개→삭제, 320/430px 옷장 필터). 기존 레이아웃 테스트는 이전 ChoiceChip 대신 현재 카테고리 시트 동작에 맞췄다. 변경 코드 정적 분석·`git diff --check` 확인. 원격 배포·DB 변경·실제 연결·웹 재빌드는 이번 선행 수정에서 수행하지 않음.

## 이전 검증 이력

## 현재 상태

- 2026-10-11: 작업 저장소를 `My-Fit-Core/My-fit-core-BE`(origin, main)로 옮겨 push했다. 이전 원격은 `mafico-project`로 남겼다.
- 2026-10-11: migration 17개를 원격 Supabase에 push했다. 원격 확인: 추구미 5종 조회, 비로그인 옷장 접근 차단. Vercel은 아직 옛 저장소에 연결돼 최신 백엔드가 배포되지 않았다(사용자가 Git 재연결 필요).
- 데모 앱 세션이 `demo-app/`을 진행한다: [계획](2026-10-11_데모앱_PLAN.md)(데모 세션이 작성).
- 2026-10-10 설계 보드 결정 반영 트랙 A·B·C 완료:
  - A 피드·따라입기: [RESULT](2026-10-10_A_피드따라입기_RESULT.md)
  - B OOTD·계정: [RESULT](2026-10-10_B_OOTD계정_RESULT.md)
  - C 추천·날씨·통계: [RESULT](2026-10-10_C_추천날씨통계_RESULT.md)
- 백엔드: OpenAPI 53 operation 모두 implemented-local, public 테이블 28개(`supabase/migrations` 17개, 새 것은 `202610100001~3`). 구현 범위와 hosted 미검증 항목은 [backend/README](../README.md).
- 문서 반영 완료: API_DESIGN v0.4, DB_DESIGN v0.4, PRD, 루트 README. swagger-ui 사본 동기화와 coverage 검사(valid:true) 완료.
- 이전 기준 현황: [2026-10-09 현황 리포트](../../deliverables/visuals/REPORT_2026-10-09.md)

## 다음 순서

1. PM 답 받기: [PM 협의 안건](2026-10-10_PM_협의안건.md). 답이 다르면 해당 작업 수정, DECISIONS의 (PM 협의) 표시 제거.
2. 데모 앱으로 PM 협의에서 유저플로우 시연(고지 화면, 캘린더, Chip, 지역 선택, 따라입기 등급).
3. PM 답으로 바뀌는 스키마는 새 migration으로 추가해 push. Vercel Git 연결을 새 저장소로.

## 읽는 순서

1. [루트 README](../../README.md)
2. [CLAUDE.md](../../CLAUDE.md)
3. [backend/README](../README.md)
4. [backend/docs](../docs/README.md)

## 테스트

`backend/`에서 `npm ci`, `npm test`, `npm run test:schema`, `npm run coverage:contract`. 로컬 통과는 hosted Supabase·Vercel 검증이 아니다. 비밀값과 원격 DB·배포 변경은 사용자가 직접 수행한다.

## 미결 항목

- PM 협의: [안건](2026-10-10_PM_협의안건.md). 결정 원문: [DECISIONS.md](../records/decisions/DECISIONS.md)
- 단계와 완료 기준: [ROADMAP](../docs/product/ROADMAP.md)
- **배포 전 필수**: 데모 계정 3개(`new@`·`demo@`·`friend@mafico.dev`)가 2026-10-19부터 원격 Supabase에서 임시 개발용 약한 비밀번호를 쓴다(값은 `../_key/demo_accounts.txt`). 계정 관리 기능이 없어 임시로 둔 것이므로 배포 전에 비밀번호를 바꾸거나 계정을 지운다.
