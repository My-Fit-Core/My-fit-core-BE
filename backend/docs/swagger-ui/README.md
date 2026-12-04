# MAFICO Backend API Docs

프론트 검토용 Swagger UI는 팀 OpenAPI를 읽는다. 세 PR의 예시와 배포 전 확인 사항은 [프론트 인계표](../../../spec/frontend-handoff.md)를 참조한다.

Swagger UI에서 기능을 선택하면 요청과 응답을 확인할 수 있습니다. 작업할 계약을 먼저 선택하세요.

| 목적 | 로컬 주소 | 명세 파일 |
|---|---|---|
| 팀 개발 계약을 읽는다 | `http://127.0.0.1:4174/contracts/swagger.html` | [팀 OpenAPI](../../../spec/contracts/openapi.yaml) |
| 현재 브랜치의 백엔드 계약을 확인한다 | `http://127.0.0.1:4173` | [백엔드 OpenAPI](../openapi.yaml) |

## 팀 개발 계약 열기

저장소 루트에서 다음 명령을 실행하세요.

```powershell
python -m http.server 4174 --bind 127.0.0.1 --directory spec
```

표의 첫 주소를 여세요. 이 화면은 읽기 전용입니다. 인터넷 연결이 끊기면 같은 화면의 **검색용 API 표**를 여세요.

## 정본과 동기화

- 정본: `backend/docs/openapi.yaml`
- Swagger 사본: `backend/docs/swagger-ui/openapi.yaml`

API 계약을 바꾼 뒤 이 디렉터리에서 동기화합니다.

```powershell
cd backend/docs/swagger-ui
npm run sync
npm run sync:check
```

## 현재 브랜치의 백엔드 계약 열기

```powershell
cd backend/docs/swagger-ui
npm start
```

브라우저에서 `http://127.0.0.1:4173`을 엽니다. Swagger UI CSS와 JavaScript는 고정된 jsDelivr 버전을 사용하므로 처음 열 때 인터넷 연결이 필요합니다.

## 주의

- 상대 API 주소를 사용하므로 문서와 백엔드가 다른 도메인이면 CORS와 API server URL을 먼저 맞춰야 합니다.
- 인증 API에는 Supabase access token이 필요하지만 화면 공유·녹화 중 실제 토큰을 입력하지 않습니다.
- 쓰기 API의 `Try it out`은 개발·스테이징 환경에서만 사용합니다.
- 이 폴더에는 API key, server secret, 사용자 JWT와 개인정보를 저장하지 않습니다.
