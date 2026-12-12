# MAFICO Backend API Docs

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

## 전달용 HTML

`api-reference.html`을 브라우저에서 직접 열거나 파일 하나만 전달합니다. 외부 CDN이나 서버 없이 검색, 영역·메서드 필터, 중첩 스키마 조회, cURL 복사, OpenAPI 다운로드를 사용할 수 있습니다. 기본은 프런트 API이며 전체 범위에서 deprecated·내부 API도 확인할 수 있습니다.

정본 변경 후 `npm run build:reference`로 다시 생성합니다. `reference.template.html`은 화면 템플릿이며 `api-reference.html`은 정본에서 생성한 배포 산출물이므로 직접 편집하지 않습니다. cURL은 자리표시자가 포함된 구조 예시이며 실제 입력을 채워야 합니다.

디자인 참고: [Awwwards Typography](https://www.awwwards.com/websites/typography/), [Figma Developer Docs](https://developers.figma.com/docs/rest-api/). 타이포그래피 중심 구성과 영역별 문서 탐색을 참고해 제작했습니다.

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
