# MAFICO 백엔드 인계

![호출 주체, Node.js 핸들러, 연결 서비스를 기능별로 표시한 백엔드 도면](backend.png)

[확대용 PNG](backend.png) · [어두운 배경 PNG](backend-dark.png) · [오프라인 HTML](backend.html?raw=1) · [API 명세](../API.md)

| 연결 지점 | 호출자가 할 일 | 백엔드가 할 일 |
|---|---|---|
| 인증 | 프론트는 카카오 로그인 후 Supabase가 발급한 사용자 토큰을 Bearer 헤더에 넣는다. | 보호 API에서 Supabase Auth로 사용자 ID를 확인한다. |
| 프로필 | 프론트는 `PATCH /api/v1/me`로 변경할 필드만 보낸다. 새로 화면을 열면 `GET /api/v1/me`로 읽는다. | 사용자 권한으로 DB 함수를 호출하고 프로필을 다시 읽는다. [복수 블로그 저장 시험](README.md#블로그-복수-저장-검증) |
| 사진 | 프론트는 배치를 만든다. 서명 URL로 파일을 직접 올린 뒤 업로드 완료 API를 호출한다. | Storage 객체를 확인하고 배치 상태를 갱신한다. |
| 분석 결과 | 기존 워커는 `/api/internal/analysis-jobs/{jobId}/result`에 서명한 결과를 보낸다. AI v1 계약은 `/api/internal/ai/analysis-result`를 사용한다. | 각 경로의 서명과 작업 상태를 확인한다. 서버 전용 DB 함수로 결과를 반영한다. |
| 추천 | 프론트는 `POST /api/v1/recommendations`를 호출한다. | 날씨와 옷장, 추구미를 읽는다. AI 추천 경로와 백엔드 규칙 엔진 경로를 관리한다. |

도면은 12월 4일 개발 계약을 기준으로 작성했다. 복수 블로그는 로컬 API와 DB에서 확인했다. 실제 GPU 연결과 제품 환경의 실계정 시험은 남아 있다.
