# 마피코 · 웹 옷장

쇼핑하다 만난 옷을 내 옷장으로

![쇼핑 페이지 예시 옆에서 마피코의 상품 사진 고르기 버튼을 여는 화면](01-collect.png)

![라벤더 카디건 원본과 확장이 직접 추출한 상의를 비교하는 화면](02-compare.png)

![라벤더 카디건을 위시리스트에 저장한 화면](03-wish.png)

## 스토어 상세 설명

쇼핑하다 발견한 옷을 마피코에 모아 보세요. 오른쪽 패널에서 상품 사진을 고르고, 원본과 추출 결과를 비교해 대표 사진을 정할 수 있습니다.

**사진 고르기**

모바일에서 가입과 추구미 설정을 마친 카카오 계정으로 로그인하세요. 쇼핑 페이지에서 마피코를 열고 ‘상품 사진 고르기’를 누르세요. 사진 속에서 보관할 옷을 선택하세요.

**옷 확인하기**

‘의상 추출’을 실행하면 기본 모델이 이 기기에서 옷의 윤곽을 찾습니다. 원본과 결과를 비교하고 ‘이 의류 적용’을 누르세요. 이름, 색상, 소재, 계절을 확인하고 직접 수정할 수 있습니다.

**저장하기**

구매를 고민 중인 옷은 위시리스트에 보관하세요. 이 Chrome 프로필에서 사진과 상품 링크를 다시 볼 수 있습니다. 내 계정 옷장에 등록하려면 등록 화면에서 사진 분석에 동의하고 결과를 확인한 뒤 ‘선택한 옷 등록’을 누르세요.

**비공개 시험판 사용 조건**

PC용 Chrome 116 이상과 이 PC에서 실행하는 마피코 계정 서버(localhost:3000)가 필요합니다. 기본 의상 추출은 처음 사용할 때 약 29MB의 모델을 내려받습니다. 계정 옷장에 사진을 등록하려면 서버에 연결된 분석 작업자가 필요합니다. Gemini 속성 제안과 단독컷 생성은 별도 시험 서버를 사용합니다. 동의하고 실행하면 선택한 사진과 옷 이름을 Google Gemini에 보냅니다.

[0.3.0 개인정보 처리 안내](../web-closet-privacy.md)

## 편집과 검증 기록

- 대표 이미지는 쇼핑 페이지 예시와 실제 수집 패널을 함께 보여 준다. 에이클로젯의 첫 이미지에서 사진 선택과 패널의 관계를 한눈에 볼 수 있는 점을 참고했다. [Acloset 스토어](https://chromewebstore.google.com/detail/acloset/ojndhgpicjeilhoaolbookejcdgbnkml)
- 두 번째와 세 번째 이미지는 의상 추출과 위시리스트 저장을 각각 보여 준다. Raindrop.io가 갤러리에서 수집과 정리를 별도 이미지로 설명하는 구성을 참고했다. [Raindrop.io 스토어](https://chromewebstore.google.com/detail/raindropio/ldgfbffkinooeloadekpmfoklnobpien)
- 세 파일은 모두 1280 × 800픽셀 RGB PNG다. 등록 순서는 수집, 비교, 저장이다. [Chrome 웹 스토어 이미지 규격](https://developer.chrome.com/docs/webstore/images)
- 시연용 카디건은 내장 ImageGen으로 생성했다. 별도의 Chrome 시험 프로필에 0.3.0 확장을 로드했다. 시험 계정 상태와 상품 입력을 준비한 후, 패키지의 기본 모델로 사진을 처리했다. 첫 번째 추출 후보인 상의를 적용하고 위시리스트에 저장했다. 이 촬영에서는 실제 고객 계정과 계정 서버를 사용하지 않았다.
- 첫 장의 왼쪽은 시연을 위해 구성한 상품 페이지다. 오른쪽 수집 패널, 두 번째 사진 비교 영역, 세 번째 위시리스트는 확장의 실제 화면이다. 세 번째 이미지의 일러스트는 마피코 로그인 화면의 에셋이다.

<details><summary>시연용 상품 이미지 생성 지시문</summary>

An original, unbranded garment for MAFICO's editorial wardrobe demo. Single beautifully textured periwinkle-lavender ribbed cardigan, four matte tonal buttons, round neck, full long sleeves softly angled downward. Straight-on meticulously styled product still life, laid flat on pale warm ivory seamless paper, soft directional studio daylight with a subtle shadow. Entire garment visible, centered, big enough to read the knit, generous 12% margins on all sides. Calm, premium contemporary Korean fashion editorial. No person, hanger, props, text, logo, labels, UI, watermarks or graphics. Portrait 4:5 composition.

</details>
