# 마피코 서비스 소개

마피코는 내 옷으로 코디를 추천하는 디지털 옷장입니다. Chrome 확장에서 착용 사진 속 옷 한 벌을 고릅니다. AI로 그 옷의 단독컷을 만들고 옷 정보를 확인할 수 있습니다. 모바일 앱에서는 오늘의 추천 코디를 확인합니다.

![내 옷으로 코디를 추천하는 디지털 옷장, 마피코](intro/01-service.png)

![재킷 착용 사진, 확장의 실제 추출 결과, AI 단독컷 설명용 예시 비교](intro/02-web.png)

![모바일 홈에서 날씨와 선호 스타일을 확인하고 추천 조합을 보는 예시](intro/03-mobile.png)

## 스토어 상세 설명

마피코는 내 옷을 모아 코디를 추천하는 디지털 옷장입니다. 쇼핑몰 착용 사진에서 마음에 든 옷을 골라 보세요. Chrome 오른쪽 패널에서 배경을 지우고 그 옷만 보이는 단독컷을 만들 수 있습니다.

**상품 사진 고르기**

모바일에서 가입과 추구미 설정을 마친 카카오 계정으로 로그인하세요. 쇼핑 페이지에서 마피코를 열고 ‘상품 사진 고르기’를 누르세요. 사진 속에서 보관할 옷을 선택하세요.

**대표 사진 정하기**

‘의상 추출’을 누르면 기기에서 배경을 지우고 사진에 보이는 옷 부분을 남깁니다. 추출 결과를 그대로 쓰려면 ‘이 의류 적용’을 누르세요. 옷의 정면을 정리한 사진이 필요하면 시험 서버에 연결하고 사진 전송에 동의하세요. ‘단독컷 만들기’를 누르세요. AI가 가려진 부분을 추정하므로 원본에서 옷깃, 단추, 소맷단을 비교하세요. 마음에 들면 ‘대표 사진으로 적용’을 누르세요.

**옷 정보 확인하기**

‘속성 제안받기’를 누르면 AI가 색상, 소재, 계절 등을 제안합니다. 소재는 사진을 보고 추정한 값입니다. 상품 설명에 소재 표기가 있으면 그 값과 비교해 수정하세요.

**위시리스트와 내 옷장**

구매를 고민 중인 옷은 위시리스트에 담으세요. 같은 Chrome 프로필에서 사진과 상품 링크를 다시 볼 수 있습니다. 계정 옷장에 추가하려면 ‘계정 옷장에 등록’을 누르세요. 등록 화면에서 사진 분석에 동의하고 결과를 확인한 뒤 ‘선택한 옷 등록’을 누르세요.

**비공개 시험판 사용 조건**

0.3.0은 PC용 Chrome 116 이상을 지원합니다. 로그인에는 시험 PC의 마피코 계정 서버(localhost:3000)가 필요합니다. 기본 의상 추출은 기기에서 실행합니다. 처음 사용할 때 약 29MB의 모델을 내려받습니다. 계정 옷장 등록에는 서버에 연결된 분석 작업자가 필요합니다. 선택 기능인 Gemini 속성 제안과 단독컷 생성은 별도 시험 서버를 사용합니다. 동의하고 실행하면 의류 사진과 옷 이름을 Google Gemini에 보냅니다. [개인정보 처리 안내](../web-closet-privacy.md)

## 이미지 제작 기준

- 세 장의 원본 규격은 1280 × 800 RGB PNG입니다. 첫 장은 서비스 소개, 두 번째 장은 Chrome 확장, 마지막 장은 모바일 앱입니다.
- 두 번째 장 가운데 사진은 0.3.0 기본 모델이 시연용 착용 사진에서 추출한 재킷입니다. 오른쪽 사진은 같은 재킷을 내장 ImageGen으로 편집한 설명용 예시입니다. Gemini 시험 기록에서는 무신사와 에이블리 각 10개 상품의 생성 파일을 확장에 적용했습니다. 실제 API 왕복과 상품 디테일 보존 여부는 따로 봐야 합니다. [상품별 검증 결과](../web-closet-quality.md#portrait-comparison)
- 세 번째 장은 모바일 홈 컴포넌트에 시연용 날씨와 셔츠·스커트 조합을 넣어 촬영했습니다. 운영 추천 API의 추론 결과나 웹에서 모바일까지의 동기화 시험 결과를 나타내지 않습니다.
- 첫 장은 마피코 로그인 화면의 마스코트 원본을 사용했습니다. 옷 사진은 이 프로젝트의 룩북을 위해 만든 시연 이미지입니다.

<details><summary>시연용 의류 원본과 제작 지시문</summary>

내장 ImageGen으로 각 장면을 따로 만들었습니다.

- [재킷 단독컷 예시](lookbook/assets/jacket-portrait-demo.webp) — 같은 재킷의 정면 상품 단독컷을 만든다. 연한 회색 배경 중앙에 재킷 전체를 두고 옷깃, 네 개의 앞단추, 넓은 소맷단과 붉은 색을 유지한다. 인물, 바지, 옷걸이, 글자를 제외한다. 정사각형 스튜디오 제품 사진.

- [재킷 착장](lookbook/assets/look.webp) — Original luxury independent Korean fashion magazine location portrait shot on 35mm film, portrait orientation 4:5. Adult East Asian woman with short blunt bob looking off to one side, confident and still, quietly windblown. Cropped cherry-red structured cotton jacket with broad pointed collar, tonal buttons and wide cuffs, deep indigo straight denim jeans. Frame entire jacket and hips, from top of head to thighs. Concrete modernist seawall against muted pale blue-grey sea and sky, early morning sun with defined soft shadow. Frame from slightly below eye level. Understated, tactile, striking scarlet against cold blue, realistic skin and vintage print grain. No text, branding, logos, accessories covering the jacket, no watermark, no other people.
- [버터 셔츠](lookbook/assets/shirt.webp) — Original independent fashion label product still-life editorial. A single sculptural pale butter-yellow poplin shirt with a standing upturned pointed collar, elegantly creased wide sleeves, pearl buttons, lower hem curved, subtly off-axis flat lay. Fully visible, square composition, centered against uniform warm bone paper seamless background, soft natural raking light. Real fabric texture, no human, no hangers, no logos, no text, no graphics, no attachments.
- [데님 스커트](lookbook/assets/skirt.webp) — Original refined studio fashion archive photograph. One long blue-black raw denim paneled A-line maxi skirt with tobacco contrast seams, softly curved waist, front vent, lightly sculpted silhouette and convincing fabric weight. Straight-on isolated flat lay, full silhouette visible, slightly asymmetrical hem drape. Centered on a seamless pale mineral-grey paper ground, square crop, restrained museum catalog lighting, fine real textile detail. No model, hangers, logo, text or other garments.
- [코발트 니트](lookbook/assets/knit.webp) — Original fashion house editorial product flat lay. A single vivid cobalt blue mohair short sleeve crewneck knit top, plush fibrous texture, ribbed waist, airy sleeves, carefully arranged and isolated on a pale cool grey-lilac paper ground. Square image, center and show entire garment with breathing room, subtle directional soft daylight, sharp and tactile high-end catalog photography. No model, no logos, no text, no hangers, no other garments.

</details>
