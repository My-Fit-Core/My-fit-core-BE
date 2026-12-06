# 웹 옷장 검토 도면

[기능 명세](../web-closet.md) · [웹 초안](../web-closet.html)

## 사용자 흐름

범례에서 둥근 노드는 시작과 끝이다. 사각형은 화면이다. 마름모는 사용자 선택이다.

```mermaid
flowchart TD
  S([오른쪽 패널에서 선택 시작]) --> A[왼쪽 쇼핑 페이지에서 사진 선택] --> B[화면 · 등록 후보]
  B --> C{사용자 선택}
  C -->|사진 정리| D[화면 · 원본과 정리 사진 비교]
  D -->|취소 · 직전 사진 유지| B
  D -->|적용 · 정리 사진 사용| B
  C -->|원본으로 복원| B
  C -->|옷장에 저장| E[/데이터 · 현재 대표 사진/]
  E -->|성공| F([내 옷장에서 확인])
  E -->|실패 · 후보 유지| B
  classDef screen fill:#e5ecf9,stroke:#3a6fd0,color:#172e4b
  classDef data fill:#e3f1ef,stroke:#1f8a85,color:#163b37
  classDef decision fill:#f7efdf,stroke:#b9831a,color:#503b12
  class B,D screen
  class C decision
  class E data
```

## 대표 사진 상태

화살표는 대표 사진을 바꾸거나 저장하는 동작이다. ‘적용’과 ‘복원’은 후보에만 영향을 준다.

```mermaid
stateDiagram-v2
  state "후보 · 원본" as Original
  state "후보 · 정리 사진" as Clean
  state "옷장 · 원본" as SavedOriginal
  state "옷장 · 정리 사진" as SavedClean
  [*] --> Original
  Original --> Original: 결과 취소
  Original --> Clean: 정리 사진 적용
  Clean --> Clean: 결과 취소
  Clean --> Original: 원본으로 복원
  Original --> SavedOriginal: 옷장에 저장
  Clean --> SavedClean: 옷장에 저장
```

## 실제 확장 구성

실선은 시험판의 호출이다. 점선은 후속 생성 요청이다.

```mermaid
flowchart LR
  Page[쇼핑몰 상품 페이지] -->|사용자 클릭| Picker[콘텐츠 스크립트]
  Picker -->|이미지 사본 또는 보이는 범위| SW[확장 서비스 워커]
  SW -->|후보 기록| Store[/Chrome 로컬 저장소/]
  SW -->|선택 알림| Panel[오른쪽 패널]
  Panel -->|후보 원본과 작업 ID| AI[의류 분할 웹 워커]
  Weights[고정 버전 모델 저장소] -->|첫 실행 모델 파일| AI
  AI -->|영역별 사진과 분류 및 색| Panel
  Panel -->|적용 후 저장| Store
  Panel -. 재구성 요청 .-> Gateway[후속 · 인증된 API]
  Gateway -. 비동기 작업 .-> Gen[후속 · 이미지 편집 모델]
  Gen -. 작업 결과 .-> Gateway
  Gateway -. 상태와 결과 조회 .-> Panel
```

## 의류 추출 순서

```mermaid
sequenceDiagram
  actor U as 사용자
  participant P as 패널
  participant W as 분할 워커
  participant S as 로컬 저장소
  U->>P: 후보 선택 후 의상 추출
  P->>W: 원본 사본과 작업 ID
  W->>W: 512px 정규화, 분할, 마스크 적용
  alt 의류 검출
    W-->>P: 대상별 투명 사진, 분류, 대표 색
    U->>P: 대상 선택 후 적용
    P->>S: 후보에 결과 기록
  else 처리 실패 또는 검출 없음
    W-->>P: 결과 없음 또는 오류
    P-->>U: 재시도 또는 원본 저장
  end
  U->>P: 저장 위치 선택 후 담기
  P->>S: 원본과 대표 사진 기록
  P->>S: 저장한 후보 제거
```

## 서버 단독컷 생성과 적용(제안)

0.3.0 개발판은 기기 내 분할 후 사용자가 고른 의류를 로컬 시험 서버에 보낸다. 속성 분석은 JSON을 반환한다. 단독컷 생성은 이미지를 반환한다. 아래의 계정 인증과 작업 ID 조회는 팀 배포용 후속 설계다. [개발판 실행 방법](../../demo-app/closet-gemini/README.md)

서버 AI 도입 후의 호출 순서다. 패널은 사용자에게 결과를 보여 준다. 대표 사진은 사용자가 적용할 때 바꾼다.

```mermaid
sequenceDiagram
  actor U as 사용자
  participant P as 확장 패널
  participant S as MAFICO 서버
  participant A as 이미지 생성 서비스
  U->>P: 후보에서 대상 한 벌 선택
  P-->>U: 첫 전송 전 처리 방식 안내
  alt 서버 전송 선택
    U->>P: 단독컷 생성 요청
    P->>S: 인증 정보, 요청 키, 선택 사진과 영역, 옷 이름
    S-->>P: 작업 ID 반환
    S->>A: 새 작업이면 생성 요청
    A-->>S: 결과 또는 실패
    P->>S: 작업 ID로 상태 조회
    S-->>P: 소유자 확인 후 상태와 결과 반환
    alt 후보와 원본이 같고 생성 성공
      P-->>U: 원본과 결과 비교
      U->>P: 결과 적용 후 옷장에 저장
    else 실패 또는 후보 변경
      P-->>U: 직전 대표 사진 유지
    end
  else 기기에서 계속
    U->>P: 원본이나 기기 내 추출 결과 저장
  end
```
