# 제품 프론트 연동 시험 환경

| 프론트 질문 | 2026-12-03 확인 결과 |
|---|---|
| 1. 어느 서버와 명세를 사용하나요? | 로컬 API 주소는 `http://127.0.0.1:3000/api/v1`이다. 개발 커밋 `d42ad4d`에는 PR #2, #8, #12의 변경이 있다. 이 계약 전체는 같은 커밋의 로컬 서버와 DB에서 시험한다. [기준 OpenAPI](https://github.com/My-Fit-Core/My-fit-core-BE/blob/d42ad4d192a24ff16fc4eb33c27bb30081b9aef4/backend/docs/openapi.yaml) |
| 2. 카카오 인증과 DB는 준비됐나요? | 시험 프로젝트에서 `external.kakao=true`를 확인했다. Supabase URL과 Publishable Key는 백엔드 담당자가 팀 전용 채널로 전달한다. 원격 DB에는 22개를 적용했다. 마지막 파일은 `20261123061512_garment_name.sql`이다. 12월 2일자 5개는 미적용이다. [조회 이미지 2장](#supabase-조회-근거) |
| 3. 시험용 워커를 사용해도 되나요? | 로컬 워커에서 정상 `success 3`, 일부 실패 `partial 3`, 실패 `fail`, 겹침 반려 `overlap`을 시험한다. 검출 0건 화면은 프론트 PR #34의 `/closet/add?mock=empty`에서 확인한다. 현재 워커는 0건을 별도 결과로 반환하지 않는다. [워커 실행법](#gpu-없이-사진-등록을-시험하는-방법) |

## 어느 서버를 사용하는가?

| 용도 | API 기본 주소 | 확인 결과 |
|---|---|---|
| 개발 계약 시험 | `http://127.0.0.1:3000/api/v1` | 시험 담당자가 로컬 서버를 실행한 후 사용한다. 로컬 DB에는 위 커밋의 migration을 적용한다. 로컬 API에는 같은 로컬 Supabase가 발급한 사용자 토큰을 보낸다. |
| 기존 Vercel Preview 확인 | `https://backend-p83koap3p-iscream.vercel.app/api/v1` | 배포 ID는 `dpl_FTFhqUBK2rfiGEeM4Tdq2JivHHRD`다. Vercel 상태는 READY다. 보호 세션 없이 `GET /me`를 요청하면 Vercel이 302를 반환한다. |

Vercel이 기록한 기준 커밋은 [`65efb2a1bcfdd6f0216cb0d0c0de4876c8904d76`](https://github.com/My-Fit-Core/My-fit-core-BE/blob/65efb2a1bcfdd6f0216cb0d0c0de4876c8904d76/backend/docs/openapi.yaml)다. 배포 메타데이터는 `gitDirty=1`이다. 배포 당시 미커밋 변경이 있어 이 SHA만으로 배포 코드를 재현할 수 없다. 이 Preview와 일치하는 OpenAPI는 확인하지 못했다. 팀 데모의 [Swagger UI](https://mafico-demo.vercel.app/spec/contracts/swagger.html)는 개발 계약을 읽는 용도다.

## 카카오 인증과 DB는 어디까지 준비됐는가?

| 항목 | 상태와 담당 |
|---|---|
| 카카오 공급자 | 시험 프로젝트의 `GET /auth/v1/settings`가 HTTP 200과 `external.kakao=true`를 반환했다. 제품 React의 로그인 복귀와 인증된 `GET /me`는 아직 함께 시험해야 한다. |
| 프론트 설정값 | 백엔드가 같은 프로젝트의 `VITE_SUPABASE_URL`과 `VITE_SUPABASE_PUBLISHABLE_KEY`를 팀 전용 채널로 전달한다. 프론트는 두 값을 로컬 환경 파일에 설정한다. 서버용 키와 DB 비밀번호는 백엔드에서 보관한다. |
| 원격 DB | 읽기 전용 migration 목록에서 22개를 확인했다. 마지막은 `20261123061512_garment_name.sql`이다. 개발 커밋의 `20261202090001`~`20261202090005` 다섯 개는 원격에 없다. 추구미 7종, 원피스 분류, 추천 엔진 출처, AI 콜백 v1, 겹침 반려가 해당된다. [원격 적용 이슈 #5](https://github.com/My-Fit-Core/My-fit-core-BE/issues/5) |
| 복귀 주소와 CORS | 프론트는 환경별 OAuth 복귀 URL과 웹 origin을 백엔드에 전달한다. 인증 담당자는 복귀 URL을 Supabase에 등록한다. API 담당자는 origin을 CORS에 등록한다. Preview 배포 보호는 별도 접근 조건이다. |

### Supabase 조회 근거

아래 이미지는 2026-12-03 23:52 KST에 시험 프로젝트에서 읽은 CLI·API 응답과 DB 외래 키 조회 결과를 담는다.

**카카오 인증 설정과 회원 연결.** 인증 설정이 HTTP 200과 `external.kakao=true`를 반환했다. 제품 React에서 로그인 후 `GET /me`까지 성공하는지는 별도로 시험해야 한다.

![카카오 공급자 활성화 응답과 회원·프로필·옷장의 외래 키](assets/supabase-2026-12-03/account.png)

**원격 DB 적용 이력.** `Remote` 열에서 원격 적용 버전을 확인한다. 마지막 다섯 줄은 이 열이 비어 있다.

![Supabase CLI 조회 결과. 원격 DB에 22개 적용, 개발판에만 5개 존재](assets/supabase-2026-12-03/migrations.png)

## GPU 없이 사진 등록을 시험하는 방법

1. 백엔드 담당자가 개발 커밋의 로컬 Supabase, Auth, Storage와 DB migration을 준비한다. 개발 서버와 워커에 같은 로컬 설정을 넣는다. `--local`은 루프백 Supabase 주소, 공개 키, 서버 키, 콜백 서명 키를 요구한다. 사진 자르기에는 Python과 Pillow가 필요하다. [환경 변수 이름](https://github.com/My-Fit-Core/My-fit-core-BE/blob/d42ad4d192a24ff16fc4eb33c27bb30081b9aef4/backend/tools/lib/demo-env.mjs)
2. 저장소 루트의 두 터미널에서 다음 명령을 하나씩 실행한다. 예시 프론트 origin은 `http://localhost:5173`이다.

   ```sh
   node backend/tools/dev-server.mjs --local --port 3000 --origin http://localhost:5173
   node backend/tools/fake-ai-worker.mjs --local --watch --api http://127.0.0.1:3000
   ```

3. 백엔드 담당자가 새 작업을 만들기 전에 모드를 설정한다. 예를 들어 부분 성공은 `http://127.0.0.1:3000/__demo/worker-mode?mode=partial%203`을 열어 설정한다. 이 주소는 로컬 시험 서버에서만 사용한다.
4. 프론트는 AI 전송 고지에 동의한 시험 계정으로 사진을 올린다. 배치 생성 → 서명 주소 PUT → 업로드 완료 → 분석 작업 생성 → 작업 조회 순서로 진행한다. 성공한 초안을 확정한 뒤 옷장에서 같은 의류 ID를 다시 조회한다. [요청 순서와 필드](frontend-integration.md)

| 경우 | 모드 값 | 확인할 결과 |
|---|---|---|
| 정상 | `success 3` | 작업이 `succeeded`로 끝난다. 초안 3벌을 검수한다. |
| 일부 실패 | `partial 3` | 작업이 `partial_failed`로 끝난다. 성공한 2벌을 검수한다. |
| 분석 실패 | `fail` | 작업이 `failed`로 끝난다. 앱이 재시도 가능 여부를 읽는다. |
| 겹침 반려 | `overlap` | `GARMENTS_OVERLAP`과 `retryable=false`를 받는다. 새 사진을 선택한다. |
| 검출 0건 | 프론트 PR #34의 `/closet/add?mock=empty` | CLO-09 재촬영 안내를 화면에서 시험한다. 이 커밋의 워커는 최소 1벌을 생성한다. 성공·빈 목록 콜백은 허용하지 않는다. 실패 사유 `NO_GARMENT_DETECTED`도 작업 조회에서 `ANALYSIS_FAILED`가 된다. 실제 API로 0건을 구분하는 계약과 시험 모드는 후속 작업이다. |

[워커 코드](https://github.com/My-Fit-Core/My-fit-core-BE/blob/d42ad4d192a24ff16fc4eb33c27bb30081b9aef4/backend/tools/fake-ai-worker.mjs) · [0건 오류 변환 시험](https://github.com/My-Fit-Core/My-fit-core-BE/blob/d42ad4d192a24ff16fc4eb33c27bb30081b9aef4/backend/test/analysis-overlap.test.mjs) · [React 화면 시험 예시](https://github.com/My-Fit-Core/My-Fit-Core-Front/pull/34)

**공유 서버 인계 조건.** 백엔드가 배포 URL, 재현 가능한 커밋 SHA, 같은 커밋의 OpenAPI, DB 적용 버전을 함께 기록한다. 프론트 origin에서 카카오 로그인 후 `GET /api/v1/me`가 200을 반환하는지 확인한다. 사진 업로드부터 옷장 재조회까지 통과한 시나리오를 기록한다.
