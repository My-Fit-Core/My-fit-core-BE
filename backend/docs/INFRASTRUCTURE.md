# 서비스 환경과 인프라 계획

## 2026-12-02 검증 기준

제품 API, 인증, 비공개 저장소, 분석 작업자의 버전을 환경별로 확인한다. 팀의 웹·APK 목업 배포와 제품 백엔드 검증은 별도 결과로 기록한다. 실제 GPU 서빙 환경은 결정 대기다. 원격 DB 적용은 dry-run 결과를 보고한 뒤 승인을 받는다. [모바일 시험](https://github.com/My-Fit-Core/My-fit-core-BE/issues/6) · [원격 DB](https://github.com/My-Fit-Core/My-fit-core-BE/issues/5)

11월 23일에는 원격 마이그레이션 22개를 확인했다. 12월 2일에는 DB 연결 실패로 예행 점검을 마치지 못했다. 운영 담당자는 대상 프로젝트와 연결 설정을 확인한다. 연결을 복구하면 현재 적용 이력을 대조한다. [원격 점검 기록](../worklogs/2026-11-17_R8_R9_점검.md)

11월 24일 보호된 Preview에서 공개 조회, 비인증 요청 거부, 웹 CORS 응답을 확인했다. 사용자 로그인 이후의 사진 업로드와 옷장 재조회는 별도 시험 대상이다. 12월 개발 계약이 배포된 커밋은 확인 대기다. [Preview 점검 기록](../worklogs/2026-11-17_연동정합성_플로우검증_PLAN.md)

## 이전 인프라 후보

2026-10-25 정리한 **방향안**이다. 학교 AWS 계정·학과 서버 배정과 학과 서버 서빙 허용 여부가 아직 확정되지 않았다. 배정 결과가 나오면 이 문서를 갱신한다. 신청서 답변 원문은 [수요조사 기록](../worklogs/2026-10-25_AWS_학과서버_수요조사.md)에 있다.

## 1. 학교 제공 자원과 제한

| 자원 | 허용 | 금지 |
|---|---|---|
| AWS 계정 | EC2 `.micro`, 프리티어 범위 DB, S3 | GPU·고급 인스턴스, VPC·Load Balancer·NAT Gateway, **AI 기능** |
| 학과 서버 | AI 학습, AI 추론(모델 테스트), 간단한 실험 | 웹 서버, DB, Docker, **배포** |

학과 서버의 "추론"은 모델 테스트를 뜻하므로 **실제 사용자 요청을 처리하는 서빙은 불가하다고 보고 계획한다.** 허용 여부는 신청서 질문란으로 문의했다.

## 2. 역할 분담

| 역할 | 지금 | 나중에 |
|---|---|---|
| API | Vercel | 필요할 때만 EC2(t3.micro)로 |
| DB·로그인 | Supabase | DB만 RDS로 옮기는 것은 선택. 로그인(Supabase Auth)은 유지 |
| 이미지 | Supabase Storage | 용량이 차면 **S3로 1순위 이전** |
| AI 학습·평가 | 학과 서버 | — |
| AI 서비스 추론 | 서버 서빙(3절 순서로 위치 결정) | — |
| 푸시 알림(FCM) | MVP 제외(키만 보관) | 추가 시 Vercel 함수 + 예약 작업. 별도 서버 불필요 |
| 피드·좋아요·따라입기 | API로 구현됨 | 실시간 기능이 필요하면 Supabase Realtime |

AI 서버와 인프라(Vercel·Supabase)는 이미 분리돼 있다.

## 3. AI 서비스 추론 위치

AI worker는 Supabase에서 작업을 가져가고(`claim_*` RPC) 결과를 HMAC 서명 callback으로 돌려준다. 바깥으로 나가는 통신만 하므로 **인바운드 포트가 필요 없다.** 서버 서빙이 기본이며, 둘 곳은 아래 순서로 정한다.

1. **무료 외부 호스팅(기본안).** Hugging Face Spaces 등. CPU만 제공되고 오래 쓰지 않으면 잠든다.
2. **학과 서버.** 질문란 답변으로 허용되면 GPU가 있어 최선이다.
3. **시연 때 팀원 노트북에서 worker 실행.** 발표용 보험.
4. **휴대폰 실행(TFLite·CoreML).** 위가 모두 막혔을 때만 검토한다. 모델 교체마다 앱 업데이트가 필요하고 무거운 모델은 어렵다.

학과 서버는 작업 예약 방식(SLURM 등), 실행 시간 제한, 외부 인터넷 차단 때문에 상시 서빙이 안 될 수 있다. 외부 인터넷이 막히면 학습 준비(pip 설치, 데이터·모델 다운로드)에도 영향이 있다.

## 4. AWS 사용 원칙

신청 내용: EC2 t3.micro 1대(Ubuntu 22.04 LTS), RDS PostgreSQL(프리티어), S3. 실제로 쓸 가능성은 **S3 > EC2 > RDS** 순이다.

- **EC2는 API 서버 역할만 맡긴다.** 이미지 변환, 빌드(`npm install`·Docker build), DB, AI는 올리지 않는다. RAM 1GB라 빌드가 메모리 부족으로 멈출 수 있다.
- CPU 크레딧 모드를 **`standard`로 바꾼다.** t3 기본값 `unlimited`는 크레딧 초과분에 요금이 붙는다.
- swap 1~2GB를 잡는다.
- 포트는 SSH(22, 팀원 IP 제한), HTTP(80, 인증서 발급·https 이동), HTTPS(443)만 연다. 앱 포트(3000·8080)는 nginx 뒤에 두고, DB 포트는 EC2 보안그룹에서만 허용한다.
- RDS로 옮겨도 테이블·함수(RPC)는 그대로 쓸 수 있지만 `auth` 스키마, `auth.uid()` 기반 RLS, Storage는 없으므로 따로 대체해야 한다.
- 이미지는 앱이 presigned URL로 S3에 직접 올려 EC2를 거치지 않게 한다.
- 학교 계정은 학기용일 수 있다. 학기 뒤에도 운영하려면 계정 회수 시 한 번 더 이전해야 한다.

## 5. 무료 한도 대비

백엔드는 ISCREAM의 Vercel Hobby를 사용한다. 배포 루트는 `backend/`다. `vercel.json`은 Node 함수 `deploy/dispatch.js`와 정적 홈을 빌드한다. 함수는 기존 `api/` 경로를 찾아 요청을 전달한다. AI callback은 원본 바이트로 서명을 검증한다. 2026-11-24 로컬 Preview 빌드에서 함수 1개와 API 작업 66개의 경로를 확인했다. `builds`를 지정했으므로 빌더 설정은 이 파일에서 관리한다. [Vercel 런타임 한도](https://vercel.com/docs/functions/runtimes)

이미지 앱이라 Vercel 트래픽보다 **Supabase Storage(약 1GB)·전송량·비활동 일시정지**가 먼저 문제가 된다. 한도 수치는 바뀌므로 [Supabase 요금](https://supabase.com/pricing)·[Vercel Hobby](https://vercel.com/docs/plans/hobby)에서 확인한다.

- 앱에서 업로드 전에 압축한다(긴 변 1080px, WebP).
- 피드 목록에는 썸네일을 쓴다.
- 발표 전에 프로젝트 일시정지 여부를 확인한다. [일시 중지 안내](https://supabase.com/docs/guides/platform/free-project-pausing)

## 6. 서빙 위치를 정한 뒤 확인할 것

1. 서버에서 Supabase 주소로 HTTPS 요청이 나가는지
2. 앱에서 사진을 올리면 worker가 작업을 가져가는지
3. callback이 성공하고 앱에 결과가 뜨는지
4. 업로드부터 결과 표시까지 걸리는 시간(CPU 서빙이면 특히)
5. worker를 끈 상태에서 앱이 시간 초과(`WORKER_TIMEOUT`·`CALLBACK_TIMEOUT`)와 재시도를 제대로 안내하는지
6. 몇 시간 켜둔 뒤에도 worker가 살아 있는지(수면·강제 종료)

AI 팀은 학습 후 모델 크기와 CPU 추론 속도를 측정해 1번(무료 CPU 호스팅) 가능 여부의 근거로 삼는다.
