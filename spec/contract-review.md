# 화면과 계약의 차이 · 2026-12-04

## 먼저 할 일

프론트는 날짜를 눌렀을 때 그날의 착용 기록을 모두 표시한다. 현재 [프론트 목업](https://github.com/My-Fit-Core/My-Fit-Core-Front/blob/a652d4d630210f2fafa6436df5c9ba05abeeadde/src/mocks/calendar.ts)은 날짜를 키로 써서 두 번째 기록이 첫 기록을 덮어쓴다.

| 화면 시험 | 조작 | 통과 기준 |
|---|---|---|
| 추천 채택 | 같은 날 코디 A, B, A를 차례로 채택한다. 요청마다 새 멱등 키를 쓴다. | 기록은 두 건이다. 세 번째 응답의 기록 ID는 첫 번째와 같다. |
| 날짜 선택 | 월 달력은 `GET /ootd/calendar`로 읽는다. 날짜를 누르면 `GET /ootd?from=날짜&to=날짜`로 목록을 읽는다. | 월 달력에 해당 날짜의 기록 수가 2로 표시된다. 날짜를 누르면 두 기록을 각각 열 수 있다. |
| 직접 작성한 기록 수정 | 같은 날 기록 두 건을 직접 작성한다. 한 건의 메모를 `PATCH /ootd/{ootdId}`로 바꾼다. | 선택한 기록의 메모와 버전만 바뀐다. 추천 채택으로 만든 기록은 수정 요청 시 `409 OUTFIT_CONFLICT`를 반환한다. |

로컬 내장 PostgreSQL에서 추천 채택 순서와 직접 작성한 기록의 수정 범위를 확인했다. SQL 시험 파일 16개가 통과했다. 프론트 화면과 배포 API를 연결한 시험은 남아 있다. [캘린더 SQL 시험](../backend/supabase/tests/ootd_multi_account.sql) · [추천 기록 수정 제한 시험](../backend/supabase/tests/outfits_ootd.sql) · [API 오류 매핑](../backend/lib/supabase-user.js)

| 대상 | 확인한 차이 | 다음 작업과 완료 기준 |
|---|---|---|
| 캘린더 CAL-01~05 | 백엔드는 같은 날 여러 착용 기록을 저장한다. 이 PR에서 추천 채택 명세를 고쳤다. | 프론트는 위 표의 세 가지 화면 시험을 수행한다. [프론트 PR #45](https://github.com/My-Fit-Core/My-Fit-Core-Front/pull/45) |
| 탈퇴 MYP-03 | 서버는 파일 경로를 대기열에 넣고 Supabase 사용자 삭제를 요청한다. 파일 삭제 워커와 카카오 연결 해제 호출은 미구현이다. 사용자 소유 파일이 남으면 Auth 삭제가 실패할 수 있다. | 백엔드는 카카오 연결 해제와 파일 정리 순서를 설계한다. 사진을 올린 시험 계정으로 앱 연결, 파일, 회원 데이터, Auth 사용자를 각각 확인한다. 202는 처리 대기를 뜻한다. [탈퇴 구현](../backend/lib/account.js) · [카카오 탈퇴 절차](https://developers.kakao.com/docs/ko/kakaologin/common) · [Supabase 사용자 삭제](https://supabase.com/docs/guides/auth/managing-user-data#deleting-users) |
| 분석 CLO-09·10 | 개발판 작업 조회는 검출 0건과 일반 분석 실패를 같은 오류 코드로 표시한다. 프론트 목업에는 두 화면이 있다. | AI·백엔드는 사용자에게 공개할 결과 코드를 합의한다. 프론트는 검출 0건에서 재촬영을 안내한다. 일반 실패에서는 서버의 재시도 가능 여부를 따른다. [개발판 시험](https://github.com/My-Fit-Core/My-fit-core-BE/blob/d42ad4d192a24ff16fc4eb33c27bb30081b9aef4/backend/test/analysis-overlap.test.mjs) · [시험 환경 PR #22](https://github.com/My-Fit-Core/My-fit-core-BE/pull/22) |

## 다음 검토

1. 개발 계약 스냅샷과 검색용 HTML에는 이전 하루 한 건 설명이 남아 있다. 개발 브랜치에 설명을 반영한 뒤 같은 SHA에서 팀 명세 자료를 다시 생성한다. [개발 계약](contracts/openapi.yaml)
2. 옷장 담당자는 화면 명세의 대분류 6종과 개발 계약의 7종을 대조한다. 원피스를 등록하고 필터로 다시 찾는 흐름을 확인한다. [개발 PR #2](https://github.com/My-Fit-Core/My-fit-core-BE/pull/2)
3. 추천 담당자는 원피스 한 벌을 단독 조합으로 허용할지 결정한다. 결정 후 AI 점수 함수와 백엔드 대체 규칙에 같은 사례를 적용한다. [추천 검토 PR #21](https://github.com/My-Fit-Core/My-fit-core-BE/pull/21)
