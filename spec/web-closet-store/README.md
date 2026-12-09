# 마피코 · 웹 옷장

눈에 남은 옷을 내 옷장에. 체리 레드 재킷, 버터 포플린 셔츠, 인디고 데님 스커트, 코발트 모헤어 니트로 구성한 스토어 상세페이지 초안입니다.

![체리 레드 재킷 착장과 셔츠, 스커트, 니트를 함께 보여 주는 마피코 웹 옷장 표지](lookbook/01-cover.png)

![코발트 니트 상품 사진 옆에서 실제 마피코 수집 패널을 여는 예시](lookbook/02-collect.png)

![기본 모델로 재킷을 추출한 뒤 원본과 결과를 비교하는 실제 화면](lookbook/03-compare.png)

![스커트와 셔츠의 시연용 사진, 네 벌을 저장한 마피코 위시리스트](lookbook/04-wishlist.png)

## 스토어 상세 설명

쇼핑하다 눈에 들어온 재킷이나 셔츠를 마피코에 담아 보세요. 상품 사진을 고르면 오른쪽 패널에서 옷의 윤곽을 확인하고, 다시 볼 사진과 상품 링크를 보관할 수 있습니다.

**상품 사진 고르기**

모바일에서 가입과 추구미 설정을 마친 카카오 계정으로 로그인하세요. 쇼핑 페이지에서 마피코를 열고 ‘상품 사진 고르기’를 누르세요. 사진 속에서 보관할 옷을 선택하세요.

**대표 사진 정하기**

‘의상 추출’을 실행하세요. 원본과 추출 결과에서 옷깃과 소매를 비교한 뒤 ‘이 의류 적용’을 누르세요. 이름, 색상, 소재, 계절을 직접 수정할 수 있습니다.

**위시리스트와 내 옷장**

구매를 고민 중인 옷은 위시리스트에 담으세요. 같은 Chrome 프로필에서 사진과 상품 링크를 다시 볼 수 있습니다. 계정 옷장에 추가하려면 ‘계정 옷장에 등록’을 누르세요. 등록 화면에서 사진 분석에 동의하고 결과를 확인한 뒤 ‘선택한 옷 등록’을 누르세요.

**비공개 시험판 사용 조건**

0.3.0은 PC용 Chrome 116 이상을 지원합니다. 로그인에는 시험 PC의 마피코 계정 서버(localhost:3000)가 필요합니다. 기본 의상 추출은 기기에서 실행합니다. 처음 사용할 때 약 29MB의 모델을 내려받습니다. 계정 옷장 등록에는 서버에 연결된 분석 작업자가 필요합니다. 선택 기능인 Gemini 속성 제안과 단독컷 생성은 별도 시험 서버를 사용합니다. 동의하고 실행하면 의류 사진과 옷 이름을 Google Gemini에 보냅니다. [개인정보 처리 안내](../web-closet-privacy.md)

## 제작과 검증

- Moonsift는 첫 장에서 여러 상품과 저장 동작을 함께 보여 줍니다. 이 초안은 착장 사진과 세 벌의 제품 사진을 한 펼침면에 배치했습니다. [Moonsift 상세페이지](https://chromewebstore.google.com/detail/moonsift-wishlist-gift-li/hgbbfkafecdbocpcdkoahfkbkoodcaon)
- DinoSave는 저장, 구매 시점 확인, 공유를 각각 한 장에서 설명합니다. 마피코는 수집, 의상 추출, 위시리스트 저장을 각각 한 장에 담았습니다. [DinoSave 상세페이지](https://chromewebstore.google.com/detail/dinosave/ahjpfbocjamopfkghdoojdalmllbfhmg)
- Awwwards에 소개된 SEASE는 큰 배경 사진과 짧은 문구로 착장에 시선을 모읍니다. 마피코 표지는 직접 만든 착장 화보를 쓰고, 상품 선택 단계에서 실제 패널을 보여 줍니다. [SEASE Point of View](https://www.awwwards.com/sites/sease-point-of-view)
- 0.3.0 패키지를 별도 Chrome 시험 프로필에 로드했습니다. 시연용 회원 상태와 상품 사진을 준비한 뒤, 확장의 기본 모델을 실행했습니다. 모델이 제시한 ‘상의’와 ‘바지’ 중 ‘상의’를 대표 사진으로 적용했습니다. 추출한 재킷과 다른 세 벌을 위시리스트에 저장했고, 확장에 네 벌이 표시되는지 확인했습니다. 사진 비교와 위시리스트 이미지는 그 화면을 캡처했습니다. 계정 서버 등록과 Gemini 생성은 이번 촬영 범위에 포함하지 않았습니다.
- 등록용 파일은 1280 × 800 RGB PNG 네 장입니다. 순서는 표지, 상품 사진 선택, 의상 추출, 위시리스트입니다. [스토어 이미지 규격](https://developer.chrome.com/docs/webstore/images)

<details><summary>시연용 의류 원본과 제작 지시문</summary>

내장 ImageGen으로 각 장면을 따로 만들었습니다.

- [재킷 착장](lookbook/assets/look.webp) — Original luxury independent Korean fashion magazine location portrait shot on 35mm film, portrait orientation 4:5. Adult East Asian woman with short blunt bob looking off to one side, confident and still, quietly windblown. Cropped cherry-red structured cotton jacket with broad pointed collar, tonal buttons and wide cuffs, deep indigo straight denim jeans. Frame entire jacket and hips, from top of head to thighs. Concrete modernist seawall against muted pale blue-grey sea and sky, early morning sun with defined soft shadow. Frame from slightly below eye level. Understated, tactile, striking scarlet against cold blue, realistic skin and vintage print grain. No text, branding, logos, accessories covering the jacket, no watermark, no other people.
- [버터 셔츠](lookbook/assets/shirt.webp) — Original independent fashion label product still-life editorial. A single sculptural pale butter-yellow poplin shirt with a standing upturned pointed collar, elegantly creased wide sleeves, pearl buttons, lower hem curved, subtly off-axis flat lay. Fully visible, square composition, centered against uniform warm bone paper seamless background, soft natural raking light. Real fabric texture, no human, no hangers, no logos, no text, no graphics, no attachments.
- [데님 스커트](lookbook/assets/skirt.webp) — Original refined studio fashion archive photograph. One long blue-black raw denim paneled A-line maxi skirt with tobacco contrast seams, softly curved waist, front vent, lightly sculpted silhouette and convincing fabric weight. Straight-on isolated flat lay, full silhouette visible, slightly asymmetrical hem drape. Centered on a seamless pale mineral-grey paper ground, square crop, restrained museum catalog lighting, fine real textile detail. No model, hangers, logo, text or other garments.
- [코발트 니트](lookbook/assets/knit.webp) — Original fashion house editorial product flat lay. A single vivid cobalt blue mohair short sleeve crewneck knit top, plush fibrous texture, ribbed waist, airy sleeves, carefully arranged and isolated on a pale cool grey-lilac paper ground. Square image, center and show entire garment with breathing room, subtle directional soft daylight, sharp and tactile high-end catalog photography. No model, no logos, no text, no hangers, no other garments.

</details>

