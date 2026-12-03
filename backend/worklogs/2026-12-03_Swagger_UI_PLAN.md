# 팀 명세에서 Swagger UI 열기

| 단계 | 할 일 | 확인 기준 |
|---|---|---|
| 연결 | 팀 명세에서 개발 계약을 연다. 기존 백엔드 화면은 현재 브랜치의 계약을 연다. | 12월 3일 기준으로 개발 계약에는 작업 67개가 있다. main 계약에는 53개가 있다. |
| 로컬 시험 | 모바일 너비에서 기능을 검색하고 응답을 연다. | 개발 계약에서 응답을 읽을 수 있다. 읽기 전용 화면에는 요청 실행 버튼이 없다. |
| 공유 | 검토 후 PR을 병합한다. 데모 담당자가 해당 커밋으로 Preview를 만든다. | Preview의 `/spec/contracts/swagger.html`에서 개발 계약을 연다. 확인 후 팀 주소에 배포한다. |

기존 화면과 같은 버전의 Swagger UI를 사용한다. `url`은 팀 OpenAPI 파일을 가리킨다. `supportedSubmitMethods`에 빈 배열을 지정해 요청 실행을 끈다. [공식 설치 안내](https://swagger.io/docs/open-source-tools/swagger-ui/usage/installation/) · [설정 항목](https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/)

**12월 3일 로컬 결과.** Edge에서 화면 너비를 390px로 설정했다. 두 화면에서 작업 수, 검색, 응답 표시를 확인했다. 개발 계약 화면에서 요청 실행 버튼이 없는지 확인했다. 백엔드 OpenAPI 사본 검사도 통과했다. Preview와 실기기 시험은 남았다.
