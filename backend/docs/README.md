# 백엔드 문서

현재 문서 진입점은 [팀 명세](../../spec/README.md)다. [개정 계획](../worklogs/2026-12-02_팀명세_개정_PLAN.md)에서 개발 커밋과 운영 검증 범위를 확인한다.

이 폴더가 백엔드 계약과 설계의 정본입니다.

- `openapi.yaml`: 제품 HTTP API 계약
- `API_DESIGN.md`: API 설계와 미결 항목
- `DB_DESIGN.md`: 데이터·RLS·Storage 설계
- `ERD.md`: Mermaid ERD
- `AI_ARCHITECTURE.md`: 분석·추천·따라입기 연동 구조
- `INFRASTRUCTURE.md`: 학교 AWS·학과 서버 활용, AI 서빙 위치, 무료 한도 대비
- `product/`, `design/`: 백엔드 구현의 근거가 된 제품·유저플로우 자료
- `swagger-ui/`: 팀 공유용 API 탐색 화면
- `swagger-ui/api-reference.html`: OpenAPI 정본에서 생성한 오프라인 전달용 HTML 명세서 (`swagger-ui`에서 `npm run build:reference`로 갱신)
- `research/`: 도입 후보 기술 검토

실제 구현 여부는 OpenAPI의 `x-implementation-status`와 상위 `README.md`를 함께 확인합니다.
