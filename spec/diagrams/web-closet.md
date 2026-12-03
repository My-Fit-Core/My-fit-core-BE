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
