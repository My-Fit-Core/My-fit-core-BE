# MAFICO 팀 명세

이 문서는 12월 2일 개발 계약을 다룬다. 개발 계약에는 사용자 API 65개와 내부 콜백 2개가 있다. 현재 구현과 비교할 때는 [main의 OpenAPI](../backend/docs/openapi.yaml)를 확인한다.

[기능별 API 명세](API.md) · [도면 19개](diagrams/README.md) · [실행 중인 데모](https://mafico-demo.vercel.app/)

## 먼저 할 일

1. 기획·AI·백엔드는 [코디 추천 검토안](recommendation-review.md)의 네 옷장을 비교한다. 원피스 한 벌을 추천할지 먼저 결정한다.
2. 프론트는 [착장 기록에서 피드를 게시하는 순서](../backend/docs/API_DESIGN.md#착장-기록-또는-갤러리에서-피드를-게시한다)를 검토한다. 어떤 요청에서 사진이 공개되는지 확인한다.

제품 목표를 확인할 때는 PRD부터 읽는다. 기능을 검토할 때는 기능 지도에서 시작한다. 구현 여부는 검증 기록에서 확인한다.

| 검토 대상 | 기준 문서 | 확인할 내용 |
|---|---|---|
| 제품 목표 | [PRD](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/docs/product/PRD.md) | 대상 사용자, 제공할 가치, 기능 범위 |
| 기능 명세 | [기능 지도](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/deliverables/visuals/FEATURE_MAP.md) · [제품 요구사항 검토표](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/worklogs/2026-11-23_%EC%A0%9C%ED%92%88%EC%9A%94%EA%B5%AC%EC%82%AC%ED%95%AD_%EB%AF%B8%EA%B2%B0%EB%B0%8F%EA%B5%AC%ED%98%84%EC%B0%A8%EC%9D%B4.md) | 영역별 기능, 요구사항, 미결 질문 |
| 화면과 흐름 | [사용자 흐름](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/docs/design/USER_FLOWS.md) · [화면 목록](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/docs/design/SCREENS.md) · [제품 디자인](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/docs/design/DESIGN_REFERENCE.md) | 화면 ID, 사용자의 행동, 화면 전환 |
| 시스템과 데이터 | [시스템 구성과 시퀀스](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/deliverables/visuals/ARCHITECTURE.md) · [ERD](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/deliverables/visuals/ERD.md) | 서비스 책임, 호출 순서, 데이터 관계 |
| API와 AI | [Swagger UI](https://mafico-demo.vercel.app/spec/contracts/swagger.html) · [로컬 실행 방법](../backend/docs/swagger-ui/README.md) · [검색용 API 명세](contracts/api-reference.html) · [OpenAPI](contracts/openapi.yaml) · [AI 설계안](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/docs/AI_ARCHITECTURE.md) | 개발 API의 요청과 응답, AI 연동 설계 |
| 제품 프론트 연동 | [프론트 개발자용 HTML](frontend-integration.html) · [개발 AI 입력용 Markdown](frontend-integration.md) | 같은 버전의 API, 환경 설정, 로그인, 사진 등록, 오류 처리와 시험 기준 |
| 결정과 시험 | [결정 기록](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/records/decisions/DECISIONS.md) · [플로우 검증 계획](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/worklogs/2026-11-17_%EC%97%B0%EB%8F%99%EC%A0%95%ED%95%A9%EC%84%B1_%ED%94%8C%EB%A1%9C%EC%9A%B0%EA%B2%80%EC%A6%9D_PLAN.md) | 결정 근거, 시험 환경, 미검증 항목 |

## 전체 흐름과 파트별 도면

[브라우저에서 도면 열기](diagrams/index.html) · [개정 계획과 2차 검토 결과](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/worklogs/2026-12-02_%ED%8C%80%EB%AA%85%EC%84%B8_%EA%B0%9C%EC%A0%95_PLAN.md)

## 옷 등록 흐름 예시

12월 2일 검토 자료에서 [무신사 구매내역 실험 계획](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/spec/2026-12-02-order-import.md)과 [AI 분류·추천 계약 검토표](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/spec/2026-12-02-ai-label-review.md)를 확인할 수 있다.

![사진 선택, 분석 결과 조회, 검수 가능 여부에 따른 검수 또는 재조회 안내, 확정 후 옷장 저장](garment-flow.svg)

이 그림은 사용자 흐름을 요약한다. 실제 AI 모델의 실행 여부는 검증 기록에서 확인한다.

## 작성과 공유

- [팀 Notion의 BE 진입점](https://app.notion.com/p/60a2d7a97843834ab09901491bd44204)에서 날짜별 백엔드 명세를 연다. 기능 동작, 오류 처리, 완료 기준을 짧은 한국어 문장으로 적는다.
- 기능별 API 표에는 메서드, 전체 경로, 인증, 요청 본문, 성공 응답을 적는다. 필드 자료형과 필수 여부는 OpenAPI를 따른다.
- 외부 서비스 표에는 호출 방향, 키 이름, 설정 위치, 담당 역할, 점검 방법을 적는다. 비밀값은 해당 서비스의 설정에 보관한다.
- [명세 디자인 규칙](STYLE.md)에 따라 새 도면을 작성한다. 제품 화면의 색과 글자는 제품 디자인 문서를 따른다.
- 기능 상세에는 기존 요구사항 ID, 화면 ID, 시작 조건, 정상 결과, 예외 결과, 수용 기준, 담당, 근거를 적는다.
- 제품 결정 상태와 구현 검증 상태를 따로 기록한다. 목업 시험, 로컬 시험, 배포 환경 시험을 구분한다.
- 변경한 요구사항의 원본 문서와 영향을 받는 도면을 같은 변경에 포함한다. 상대 링크를 사용한다.
- 브라우저에서는 [HTML 첫 페이지](index.html)를 연다. Git에서는 이 README와 도면을 바로 열 수 있다.

## 이전 AI 제안 검토 (2026-11-27)

- [26일 추구미 제안](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/spec/2026-11-26-ai-review.html)과 [27일 가방·모자·액세서리 제안](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/spec/2026-11-27-ai-review.html)은 팀 검토안이다.
- [검출 레이블 대응표와 재개 순서](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/spec/2026-11-27-detector-review.html#label-review)에서 시작한다. 이 기록은 당시의 비교 계획이다. 현재 분석 계약은 [AI 설계](https://github.com/My-Fit-Core/My-fit-core-BE/blob/0d537cb1166869040b8bb7d4098b4b8291d14da4/backend/docs/AI_ARCHITECTURE.md)에서 확인한다.

## 기준 버전

표와 도면을 갱신할 때는 [검토한 원본과 생성기](https://github.com/My-Fit-Core/My-fit-core-BE/tree/0d537cb1166869040b8bb7d4098b4b8291d14da4)를 확인한다. 같은 버전의 OpenAPI, 생성한 API 표, 도면을 함께 갱신한다.
