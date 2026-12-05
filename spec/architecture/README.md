# MAFICO 서비스 구조

![제품 앱·인증·API·저장소·AI와 공개 데모의 연결 구조](system.png)

[어두운 배경 PNG](system-dark.png) · [오프라인 HTML 다운로드](system.html?raw=1)

| 범위 | 팀원이 확인할 내용 |
|---|---|
| 제품 앱 | React가 Supabase Auth로 카카오 로그인을 시작한다. 앱은 Supabase 사용자 토큰을 API에 보낸다. |
| 제품 백엔드 | Node.js API가 사용자 토큰을 확인한다. 프로필은 PostgreSQL에 저장한다. 사진은 앱이 서명 URL로 Supabase Storage에 올린다. 추천에는 날씨와 추구미를 사용한다. |
| AI | 로컬 시험용 워커가 서명한 분석 결과를 백엔드에 보낸다. 실제 GPU와 제품 앱을 함께 연결하는 시험은 남아 있다. |
| 공개 데모 | Vercel에서 Flutter 웹, Android APK, Swagger 문서를 제공한다. 데모의 추천 함수와 제품 추천 API는 별도 경로다. |

## 블로그 복수 저장 검증

2026년 12월 4일에 PR #27의 제품 `/api/v1/me` 핸들러와 로컬 PGlite DB를 연결했다. Auth와 PostgREST 전송은 시험 어댑터로 대체했다. DB에는 PR의 migration을 적용하고 `authenticated` 역할로 저장·조회했다.

| PATCH 입력 | 별도 GET 결과 |
|---|---|
| 블로그 B, A 저장 | `blogs`는 B, A 순서다. 이전 앱용 `blog`는 B다. |
| 인스타그램만 변경 | 블로그 B, A가 유지된다. |
| 이전 앱이 `blog`로 첫 주소 변경 | 첫 주소만 바뀐다. A는 유지된다. |
| A 하나만 전송 | A만 남는다. |
| 빈 배열 전송 | `blogs`는 빈 배열이고 `blog`는 null이다. |
| HTTP 주소 전송 | API가 422를 반환한다. 저장한 목록은 유지된다. |
| 이모지를 포함한 HTTPS 주소 전송 | 300자는 저장·재조회에 성공한다. 301자는 422를 반환한다. |

기존 API는 일부 유니코드 문자를 두 글자로 셌다. PR #27에서 API의 글자 수 계산을 DB와 맞췄다. Node 시험 197개와 SQL 시험 파일 23개를 통과했다. 원격 DB 적용과 제품 React의 실계정 시험은 남아 있다. [기능 PR #27](https://github.com/My-Fit-Core/My-fit-core-BE/pull/27)

도구는 [stack-diagram](https://github.com/caru-ini/stack-diagram/tree/1b37594)을 사용했다. HTML에 글꼴과 로고를 포함했다. [사용권](LICENSES.txt)
