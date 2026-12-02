# 시스템 구조와 파트별 호출 순서

기준은 개발 커밋 `d42ad4d`다. 제품 프론트는 사용자 API에 접근한다. 백엔드는 사용자 권한과 작업 상태를 확인한다. AI 서버는 서버 간 계약으로 결과를 전달한다. 그림의 화살표는 요청 또는 결과의 방향이다.

## 1. 전체 시스템과 권한

```mermaid
flowchart LR
  UI["제품 React / Flutter 시험 앱"] -->|카카오 로그인| AUTH["Supabase Auth"]
  AUTH --> K["카카오"]
  UI -->|사용자 토큰| BE["백엔드 API"]
  BE -->|본인 데이터 조회| DB[("PostgreSQL · RLS")]
  BE -->|서명 URL 발급| S[("비공개 파일 저장소")]
  UI -->|서명 URL로 사진 전송| S
  BE -->|날씨 조회| WX["날씨 제공 서비스"]
  BE -->|분석 요청 또는 작업 할당| AI["AI 서버 / 시험용 작업자"]
  AI -->|서명한 결과| BE
```

프론트에는 시험 프로젝트의 공개 설정만 전달한다. 백엔드가 서명 키를 보관한다. 원격 DB 반영과 배포 검증은 별도 단계다.

## 2. 백엔드·AI · 사진 검수와 저장

```mermaid
sequenceDiagram
  actor U as 사용자
  participant F as 프론트
  participant B as 백엔드
  participant S as 비공개 저장소
  participant A as AI 또는 시험용 작업자
  U->>F: 사진 선택
  F->>B: 배치 생성
  B-->>F: 배치 ID와 서명 URL
  F->>S: 원본 파일 업로드
  F->>B: 업로드 완료 후 작업 생성
  alt AI v1 설정 완료
    B->>A: 분석 요청
  else 작업자 방식
    A->>B: 대기 작업 처리 (작업 할당 경로)
  end
  A-->>B: 서명한 분석 결과
  F->>B: 작업 상태 조회
  alt 성공 또는 부분 성공
    B-->>F: 검수 가능한 작업 상태
    F->>B: 배치의 초안 목록 조회
    B-->>F: 초안과 버전
    U->>F: 저장할 옷 선택
    F->>B: 최신 버전으로 확정
  else PR 12 겹침 반려
    B-->>F: GARMENTS_OVERLAP과 표시할 영역 목록
    F-->>U: 옷을 분리해 새 사진 촬영
    F->>B: 새 사진으로 새 배치 생성
  end
```

작업자 방식에서는 작업자가 DB의 작업 할당 RPC를 사용한다. 위 그림의 백엔드는 API와 이 RPC를 포함한다. 실제 GPU 시험 전에는 고정 결과를 사용한다.

## 3. 피드와 따라입기

```mermaid
sequenceDiagram
  participant F as 프론트
  participant B as 백엔드
  participant D as DB
  participant A as 매칭 작업자
  F->>B: 게시물에서 따라입기 요청
  B->>D: 공개 여부와 옷장 소유권 확인
  D-->>B: 작업 ID와 후보 기록
  B-->>F: 작업 ID
  A->>D: 작업 할당
  A-->>B: 매칭 결과
  F->>B: 결과 조회
  alt 후보 있음
    F->>B: 사용자가 선택한 코디 보관
  else 후보 없음
    F-->>F: 옷 등록 또는 게시물 복귀
  end
```

후보가 있는지와 코디를 보관할지는 별도 조건이다. 보관한 코디에는 따라입기 출처를 연결한다.

## 4. 날씨와 코디 추천

```mermaid
flowchart TD
  R["사용자가 추구미 선택"] --> W["현재 위치 또는 선택 지역의 날씨 조회"]
  W -->|사용 가능한 관측값| C{"AI 추천 조건 충족?"}
  W -->|사용 가능한 값 없음| E["날씨 오류와 다시 시도 표시"]
  C -->|예| A["AI 서버에 추천 요청"]
  C -->|아니오| B["백엔드 규칙으로 추천"]
  A -->|계약상 대체 조건| B
  A -->|응답 정상| O["후보와 사유 표시"]
  B --> O
  O -->|사용자 선택| V["보관 또는 착장 기록"]
```

PR #8에서는 로컬 AI 앱과 백엔드 핸들러를 연결했다. 이 시험은 메모리 DB 대역을 사용했다. 배포 환경의 모델 품질은 별도로 평가한다.

## 5. 프론트 · 카카오 로그인과 화면 복귀

```mermaid
sequenceDiagram
  actor U as 사용자
  participant F as 프론트
  participant S as Supabase Auth
  participant K as 카카오
  participant B as 백엔드
  U->>F: 카카오 로그인 선택
  F->>S: 로그인 시작
  S->>K: 인증 요청
  K-->>S: 사용자 동의 결과
  S-->>F: 앱 복귀
  F->>B: 사용자 토큰으로 GET /me
  alt onboarding_completed가 true
    F-->>U: 홈
  else onboarding_completed가 false
    F-->>U: 온보딩
  else 조회 오류
    F-->>U: 오류와 다시 시도
  end
```

[전체·기능별 화면 흐름](../../backend/docs/design/USER_FLOWS.md) · [DB 관계도](ERD.md) · [서버 계약](../../backend/docs/API_DESIGN.md) · [이전 구조 검토](old/ARCHITECTURE_2026-12-02_개정전.md)
