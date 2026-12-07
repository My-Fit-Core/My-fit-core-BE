# 웹 옷장 Gemini 시험 서버

확장 0.3.0 개발판이 사용자가 선택한 의류 사진을 보낸다. 이 서버는 개발 PC의 루프백 주소에서 실행한다. 확장의 출처와 사용자 세션을 확인한 뒤 Gemini를 호출한다. Gemini 서버와 팀 누끼 서버는 요청 사진을 읽기 전에 로컬 계정 API에서 로그인과 온보딩 완료 상태를 확인한다. [계정 서버 실행 순서](../chrome-closet/README.md#개발판에서-계정-옷장-열기) 서버는 요청 사진이나 결과를 파일로 쓰지 않는다. Google의 데이터 이용·보관 조건은 사용할 계정과 계약에 따라 확인한다.

## 실행

1. Chrome에서 `demo-app/chrome-closet` 폴더를 압축해제된 확장으로 연다. 확장 관리 화면에서 ID를 확인한다.
2. 서버 프로세스에 `CLOSET_EXTENSION_ID`와 `GEMINI_API_KEY`를 설정한다. 키는 확장이나 웹페이지에 넣지 않는다.
3. 저장소 루트에서 `node demo-app/closet-gemini/server.mjs`를 실행한다. 서버 주소는 `http://127.0.0.1:4179`다.
4. 쇼핑몰 사진을 선택한다. 분할 결과에서 대상 한 벌을 고른다. 옷 이름을 확인한다. 사진과 옷 이름 전송에 동의한 뒤 **속성 제안받기** 또는 **단독컷 만들기**를 누른다. 서버는 상품명을 대상 선택의 단서로 제공한다. 이름이 없는 기존 요청도 처리한다.

| 작업 | 모델 설정 | 전송과 결과 |
|---|---|---|
| `POST /outline` | `GEMINI_ATTRIBUTE_MODEL` | 원본 전송 동의 후 수집 사진·옷 이름·클릭 좌표를 전송한다. 좌표 범위는 0 이상 1 미만이다. 모델은 원본에서 보이는 조각과 그 안의 구멍을 0~1000 정수 좌표로 반환한다. 패널은 이 영역의 원본 픽셀로 누끼 후보를 만든다. |
| `POST /attributes` | `GEMINI_ATTRIBUTE_MODEL` (기본 `gemini-2.5-flash`) | 선택한 의류 사진과 옷 이름을 전송한다. 서버는 대분류와 시각적 속성을 JSON 스키마로 요청한다. 목록에 없는 값은 걸러 낸다. 패널은 사용자가 입력한 값을 유지한다. |
| `POST /portrait` | `GEMINI_IMAGE_MODEL` (기본 `gemini-2.5-flash-image`) | 같은 의류의 가려진 부분을 복원한 이미지 한 장을 요청한다. 사용자가 적용하면 대표 사진을 바꾼다. |

프로젝트에서 접근 가능한 모델 ID로 바꿀 수 있다. 속성 모델은 이미지 입력과 구조화 출력을 지원해야 한다. 이미지 편집 모델은 이미지 출력을 지원해야 한다. [이미지 이해](https://ai.google.dev/gemini-api/docs/image-understanding) · [구조화 출력](https://ai.google.dev/gemini-api/docs/structured-output) · [이미지 생성·편집](https://ai.google.dev/gemini-api/docs/image-generation)

`node --test demo-app/closet-gemini/server.test.mjs`는 Google 호출을 대체한 응답으로 전송 형식과 오류 처리를 확인한다. 팀 배포 전에는 중복 과금 방지, 작업 재조회, 보관 기간과 비용 한도를 확정한다. [웹 옷장 기능 명세](../../spec/web-closet.md)
## 팀 모델로 누끼 비교

개발 확장 0.3.0에서 팀 모델을 별도로 시험할 수 있다. 기본 누끼는 브라우저의 SegFormer가 처리한다. **팀 모델로 추출**을 누르면 이 PC의 Python 서버가 YOLOv8s-seg를 실행한다. Gemini 키는 이 단계에 필요하지 않다.

1. AI 저장소의 Python 환경에 PyTorch, ultralytics, OpenCV, Pillow를 설치한다. AI 저장소에서 `python scripts/download_weights.py`를 실행한다.
2. `chrome://extensions`에서 압축을 푼 개발 확장의 ID를 확인한다.
3. 아래 명령에서 AI 저장소 경로와 확장 ID를 바꿔 실행한다.

```powershell
python demo-app/closet-gemini/team_mask_server.py --ai-root "D:/경로/My-fit-core-ai" --extension-id "Chrome에_표시된_확장_ID"
```

4. 확장 아이콘으로 사이드 패널을 연다. **상품 사진 고르기**를 누른 뒤 상품 사진에서 원하는 옷을 누른다.
5. **팀 모델로 누끼 비교 → 팀 모델로 추출**을 누른다. 원본과 결과를 확인한다. **이 의류 적용**을 누른 뒤 저장한다.

서버는 이 PC의 `127.0.0.1:4180`에서 지정한 확장의 요청만 받는다. 한 점에 마스크가 여럿 겹치면 해당 점을 포함하는 후보 중 모델 신뢰도가 가장 높은 옷을 보여 준다. 다른 옷을 골랐으면 원본을 다시 누른다. 이후 Gemini 분석을 시험하려면 별도의 속성·단독컷 서버도 실행한다.
