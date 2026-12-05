# 프론트 연동 인계표 · 12월 4일

[백엔드 구조도와 호출 지점](architecture/backend.md)

이 문서는 세 PR을 함께 적용할 때 사용할 계약이다. 시험 서버의 커밋과 DB 이관 이력을 먼저 확인한다. [기능별 API](API.md) · [Swagger UI](contracts/swagger.html) · [검색용 API 표](contracts/api-reference.html)

| 화면 | 프론트 동작 | 통과 기준 |
|---|---|---|
| 카카오 로그인 | Supabase SDK로 로그인한다. 복귀 후 세션의 `access_token`을 Bearer 헤더에 담아 `GET /api/v1/me`를 호출한다. | 새 Auth 계정이 생기면 DB 트리거가 프로필을 만든다. `onboarding_completed=false`이면 온보딩을 연다. true이면 홈을 연다. 404이면 오류를 표시한다. [연결 예시](kakao-login.md) |
| 옷 검수·저장 | 이름을 생략하고 `hat / beanie`를 선택한다. 초안을 수정한 뒤 새 버전으로 확정한다. | 모자 필터로 비니를 찾는다. 이름이 null이면 소분류 표시명을 쓴다. 소분류도 null이면 모자로 표시하고 사용자가 세부 종류를 고르게 한다. [분류표와 요청 예시](product-taxonomy.md) |
| SNS 링크 관리 | `PATCH /api/v1/me`에 `{"sns_links":{"blogs":["https://a.example","https://b.example"]}}`를 보낸다. | `GET /api/v1/me`의 `sns_links.blogs`에 두 주소가 같은 순서로 나온다. 두 번째 주소만 보내면 첫 주소가 삭제된다. |

## 입력과 호환 규칙

- 의류 분류는 대분류 8종·소분류 36종이다. 추구미는 7종이다. AI 분석이 모자까지만 판정하면 세부 종류를 비워 둔다. 기존 `accessory / hat` 기록도 같은 방식으로 옮긴다.
- 블로그 목록은 HTTPS 주소를 받는다. 주소 하나의 최대 길이는 300자다. `blogs` 생략은 유지, 빈 배열은 전체 삭제다. 기존 앱의 `blog` 문자열은 첫 주소만 수정한다. `blog: null`은 블로그 전체를 지운다. `blog`와 `blogs`를 함께 보내면 422다. 인스타그램과 유튜브는 각각 주소 하나를 받는다.

## ADD-11 통계 리포트

현재 통계는 누적 착용 횟수를 제공한다. ADD-11의 최근 30일 순위는 구현 전 제안이다. 0회 의류를 양쪽 순위 후보에 포함한다. 새 옵션은 서버 적용 후 사용한다. [화면·집계·시험 기준](https://github.com/My-Fit-Core/My-fit-core-BE/issues/31)

## 기준과 남은 검증

| PR | 기준 커밋 | 확인한 범위 |
|---|---|---|
| [#25 로그인](https://github.com/My-Fit-Core/My-fit-core-BE/pull/25) | `3547674` | 계정·프로필 로컬 시험과 Swagger 동기화. React 실계정 로그인부터 프로필 조회까지는 배포 환경에서 확인한다. |
| [#26 의류 분류](https://github.com/My-Fit-Core/My-fit-core-BE/pull/26) | `5f2edf4` | 로컬 검수·확정·모자 필터, 기존 기록 이관, 프론트 분류표와 표시명. 실기기에서 상세 화면을 확인한다. |
| [#27 SNS 링크](https://github.com/My-Fit-Core/My-fit-core-BE/pull/27) | `f2c8f1a` | [로컬 API와 DB의 저장·재조회 시험](architecture/README.md)에서 순서 유지, 수정, 삭제, 300자 제한을 확인했다. React는 복수 입력 목업을 사용한다. Flutter 시연 화면은 [#28](https://github.com/My-Fit-Core/My-fit-core-BE/issues/28)에서 추적한다. |

팀 OpenAPI는 개발 기준 `d42ad4d`에 위 세 변경을 합친 검토본이다. Swagger UI는 이 파일을 읽는다. 공개 데모는 별도 릴리스로 갱신한다.

## 계약을 바꿀 때

1. 변경한 요청·응답, 생략·null 처리, 이전 앱 호환 규칙을 소유 PR에 적는다. DB 변경이 있으면 이관 순서와 기존 데이터 시험을 적는다.
2. API 구현, DB, AI 변환, 프론트 입력·표시를 대조한다. 성공·실패·재조회 사례를 시험한다.
3. 개발 OpenAPI와 Swagger 사본을 동기화한다. 팀 OpenAPI, Swagger UI, 검색용 HTML, API 표의 작업 링크를 같은 판으로 갱신한다.
4. 팀 첫 페이지, 개발자용 HTML, AI 입력용 Markdown을 갱신한다. 변경한 사용자 흐름·호출 순서·ERD의 Mermaid 원본과 SVG·PNG·ZIP을 함께 갱신한다.
5. 검토본과 공개 데모의 버전을 구분한다. 배포 후 같은 시나리오를 다시 확인하고 PR에 결과를 기록한다.
