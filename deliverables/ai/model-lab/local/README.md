# 4060 로컬 시험실 설치와 속도 측정

기존 4060 PC에서 이 안내를 사용하세요. 이 업데이트는 설치한 AI 모델, 기준 사진, Python 환경을 그대로 사용합니다. 팀원은 브라우저만 사용합니다.

## 1. PC 담당자가 시험실을 엽니다

1. [업데이트 ZIP](https://raw.githubusercontent.com/My-Fit-Core/My-fit-core-BE/feat/rtx4060-team-kit/deliverables/ai/MAFICO-4060-Local-Update.zip)을 받으세요. 기존 `03-start-vercel.cmd`가 있는 폴더에 압축을 푸세요.
2. [Node.js LTS](https://nodejs.org/en/download)와 [cloudflared](https://developers.cloudflare.com/tunnel/downloads/)를 설치하세요. Node.js는 22.13 이상을 사용하세요. Windows에서 아래 두 명령을 사용할 수 있습니다. 설치 후 새 창을 여세요.

   ```powershell
   winget install -e --id OpenJS.NodeJS.LTS
   winget install -e --id Cloudflare.cloudflared
   ```

3. 실행 중인 시험을 마치세요. 기존 4060 연결 창에서 Ctrl+C를 누르세요. `05-start-local.cmd`를 실행하세요.
4. [PC 시험실](http://127.0.0.1:18766/)을 여세요. **연결됨**과 모델 버전을 확인하세요. 사진 한 장으로 결과 이미지를 확인하세요.
5. `06-open-tunnel.cmd`를 실행하세요. 두 창을 열어 두세요. 출력된 `https://…trycloudflare.com` 주소를 배포 담당자에게 보내세요. 팀원은 VPN 설치나 키 입력 없이 이 주소로 접속할 수 있습니다. 공유기 포트 설정은 필요 없습니다.

임시 터널을 다시 열면 공개 주소가 바뀝니다. 배포 담당자가 새 주소를 연결해야 합니다. 브라우저의 기록 조회 권한도 주소마다 다릅니다. 시험을 여러 날 계속할 때는 같은 도메인을 사용하는 터널을 등록하세요. [Cloudflare 임시 터널 안내](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/)

## 2. 팀원은 기존 주소를 사용합니다

팀원은 [기존 모델 테스트](https://mafico-demo.vercel.app/?view=model)를 엽니다. 전환 후 모델 시험 화면, 사진 접수, 분석 결과는 4060 PC에서 제공합니다. 주소를 아는 사람은 시험을 접수할 수 있습니다. 결과는 접수한 브라우저에서 확인합니다. 이전 Vercel 기록은 이전 저장소에 있습니다.

```mermaid
flowchart LR
  U[팀원 브라우저] -->|기존 주소| V[Vercel 데모]
  V -->|모델 시험 화면 위치 안내| U
  U <-->|화면 · 사진 · 결과| T[HTTPS 터널]
  T <--> L[4060 로컬 API]
  L <--> D[(PC의 SQLite)]
  L <--> W[기존 GPU 워커]
```

워커가 대기 중이면 새 작업이 들어올 때 서버가 워커를 깨웁니다. 앞 작업이 있으면 순서대로 실행합니다. 로컬 화면은 실행 중에 0.5초 간격으로 결과를 확인합니다. 원본, 결과, 시간은 `ai-tester/data/local-lab/lab.sqlite`에 저장합니다. PC가 꺼지거나 절전 모드로 들어가면 접수와 분석이 중단됩니다.

**배포 담당자**는 현재 운영 중인 통합 데모의 배포 폴더를 사용하세요. 공개 주소를 받은 뒤 아래 명령으로 연결 상태와 A·B·A+B 등록을 검사하세요. 명령은 배포 폴더의 모델 화면 경로에 임시 리디렉션을 설정합니다.

```powershell
python local-lab/local/set_route.py "<현재 통합 데모 배포 폴더>" "https://<4060 공개 호스트>"
```

기존 `mafico-demo` 프로젝트에 미리보기로 배포하세요. 모델 시험과 Swagger 화면을 확인하세요. 운영 배포 후 새 브라우저에서 기존 주소의 **모델 테스트**를 열고 사진 한 장을 분석하세요. 복구하려면 직전 운영 배포로 되돌리고 4060에서 두 창을 닫은 뒤 `03-start-vercel.cmd`를 실행하세요. 기존 경로에서 사진을 받으려면 Vercel Blob도 복구되어야 합니다.

## 3. 같은 사진을 20회 측정합니다

측정 담당자는 같은 브라우저와 같은 네트워크를 사용하세요. 팀원의 다른 작업이 끝난 뒤 측정하세요. 팀원이 체감하는 시간을 재려면 4060 밖의 PC에서 기존 팀 주소로 실행하세요. 업데이트 ZIP을 이 PC에도 풀 수 있습니다.

```powershell
py -m venv .bench
.\.bench\Scripts\python -m pip install playwright
.\.bench\Scripts\python local-lab/local/benchmark.py --out results-local
```

Windows용 Edge를 사용합니다. ZIP에 포함한 노랑 패딩 사진과 모델 커밋 `bb39d5eb12394d5194ec85ecad774cf8a3ffa33e`를 사용합니다. 지정한 버전이 4060에 등록되어 있어야 합니다. 다른 버전을 사용하려면 두 경로에 같은 `--sha`를 지정하세요.

- 사진 한 장을 접수할 때 A, B, A+B를 순서대로 실행합니다. 예열 1회를 제외하고 20회 측정합니다. 각 구성에 측정값 20개가 생깁니다. B와 A+B의 체감 시간에는 앞선 구성의 대기가 들어갑니다.
- `conditions.json`은 사진 해시, 모델 커밋, 실행 경로와 브라우저 버전을 기록합니다. `runs.csv`는 작업별 체감 시간, 대기 시간, 접수·조회 왕복 시간(ms), 워커 처리·로딩·분석 시간(초)을 기록합니다. 워커가 제공하지 않은 수치는 빈칸으로 둡니다.
- `summary.csv`는 구성별 중앙값과 95백분위수를 기록합니다. 실패하면 원자료에 오류를 남기고 중단합니다. 다시 측정할 때 새 출력 폴더를 사용하세요.
- Vercel Blob 복구 후 기존 워커를 연결하세요. 같은 브라우저에서 이전 배포의 모델 화면 URL을 사용하세요. 명령 끝에 `--route vercel --url "<이전 배포의 모델 화면 주소>" --out results-vercel`을 지정하세요. 양쪽의 모델 버전, 예열 상태, 사진 해시가 같을 때 속도를 비교하세요. 앞선 1회 기록은 참고값입니다.

## 4. 학교 서버를 확인합니다

가천대 컴퓨터공학과의 2024년 자료에는 Rocky Linux, RTX A5000 24GB, 팀별 웹 포트 한 개가 나옵니다. 웹 서버에서 Python 분석을 호출하는 구성도 나옵니다. 이번 학기 할당은 학과에 확인해야 합니다. [학과 서버 가이드 2~3쪽](https://www.gachon.ac.kr/bbs/cs/929/110149/download.do#page=2)

담당자에게 다음 세 가지를 확인하세요.

1. 우리 팀 계정에서 CUDA를 사용할 수 있습니까? GPU 메모리 한도와 사용 시간은 얼마입니까?
2. 팀 포트에 외부 HTTPS를 연결할 수 있습니까? 로그아웃 뒤에도 모델 프로세스를 실행할 수 있습니까?
3. 시험 사진과 모델 가중치를 저장할 수 있습니까? 저장 용량, 보관 기간, 모델 다운로드 조건은 무엇입니까?

사용 승인을 받으면 팀 포트 하나에 화면과 API를 연결하세요. 서버 안에서 GPU 워커를 실행하세요. 학교 환경은 Linux이므로 Windows용 실행 파일 대신 Linux 실행 환경을 준비해야 합니다. 같은 사진을 20회 측정하면 4060과 비교할 수 있습니다.
