# 2026-12-02 AI 분류와 추천 계약 검토

12월 2일 팀 Notion의 AI 하위 문서 6개를 확인했다. 11월 27일 백엔드 명세와 AI 저장소의 `develop` 커밋 `288383fa`를 대조했다. 아래의 **AI 설정**은 해당 커밋에서 읽은 값이다. **제안**은 시험 또는 팀 결정을 기다리는 항목이다. 이 검토는 모델 성능 시험과 운영 DB 반영을 포함하지 않는다. [AI 문서 목록](https://app.notion.com/p/75c2d7a9784382488b6d8105837a8278) · [11월 27일 BE 명세](https://app.notion.com/p/4252d7a97843814a978ad7e10bd39c34) · [11월 27일과 현재 AI 코드의 차이](https://github.com/My-Fit-Core/My-fit-core-ai/compare/3762e77d72826181afcc75249ada5e3b7608f1d2...288383fa2291f02a6db690cacd2750d012bfed85)

## 후속 검토

아래 본문은 11월 27일 백엔드와 당시 AI 코드를 비교한 기록이다. 백엔드 PR #2에는 원피스와 대분류별 소분류가 있다. PR #8에는 AI v1 콜백과 임베딩 저장이 있다. AI 팀은 가방 4종을 유지하고 하위 태그를 제외했다. AI PR #166과 백엔드 PR #12의 겹침 반려 호환성은 [AI 설계](../backend/docs/AI_ARCHITECTURE.md)에서 확인한다. [가방 평가](https://github.com/My-Fit-Core/My-fit-core-ai/pull/161) · [하위 태그 결정](https://github.com/My-Fit-Core/My-fit-core-ai/pull/162)

## 이전 비교 · 의류 분류

AI 설정에는 대분류 7개와 소분류 35개가 있다. 백엔드의 저장 대분류는 `outerwear/top/bottom/shoes/bag/accessory` 6개다. 콜백은 허용 목록 밖의 대분류를 초안의 `ai_category`에 보존한다. 사용자가 지원 분류를 선택해야 등록할 수 있다. [AI 분류 설정](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/configs/categories.yaml) · [백엔드 콜백](../backend/lib/analysis-callback.js) · [검수](../backend/lib/analysis.js)

| 대분류 | AI 설정의 소분류 | 제품 및 검수 상태 |
|---|---|---|
| `top` | `tshirt, shirt, blouse, knit, hoodie, sweatshirt, sleeveless, inner_tshirt, sleeveless_inner` | 두 이너 코드는 레이어드 추천에 사용한다. 자동 판정은 `inner_tshirt`를 제외한다. |
| `bottom` | `jeans, slacks, shorts, mini_skirt, midi_skirt, long_skirt` | 미디스커트 코드가 있다. 11월 26일 제안의 카고팬츠는 현재 코드가 없다. 코드와 기존 하의의 구분 기준을 정해야 한다. |
| `dress` | `mini_dress, long_dress` | AI 설정에 있다. BE의 확정 저장과 원피스 단독 추천은 별도 변경이 필요하다. |
| `outerwear` | `jacket, blazer, coat, cardigan, padding` | 상의와 아우터 오분류를 자동으로 바꾸는 보정 규칙은 AI 팀이 보류했다. |
| `shoes` | `sneakers, flats, loafers, heels, boots, sandals` | 사용자가 대분류를 고르는 직접 등록 경로를 지원한다. |
| `bag` | `shoulder_bag, tote_bag, backpack, crossbody_bag` | 8종 확대는 미체크다. 추가안은 `mini_bag, bucket_bag, waist_bag, clutch`다. 하나의 가방에 크기와 착용 방식이 함께 적용되는 사례를 검수한다. |
| `accessory` | `hat, scarf, jewelry` | BE 필터는 `hat, muffler, socks, gloves, eyewear, belt, jewelry`다. AI 값 `scarf`를 BE `muffler`로 자동 치환할 근거가 없다. |

**모자 상태를 별도로 기록한다.** 최신 제안서에는 모자 대분류 승격 항목만 체크가 있다. 본문은 변경에 백엔드 검토가 필요하다고 명시한다. 이 사본에서 최종 승인자와 적용일은 확인되지 않았다. 현재 AI와 BE는 모자를 액세서리 소분류로 처리한다. 제안 소분류는 `baseball_cap, bucket_hat, beanie, beret, wide_brim_hat`이다. 기존 `accessory/hat`을 읽는 방법과 새 필터를 먼저 합의한다. [최신 분류 제안과 체크 상태](https://app.notion.com/p/42a2d7a97843803aa192d5decd3dad63) · [BE 목록 필터](../backend/lib/garments.js)

액세서리 8종은 `scarf, muffler, belt, leg_warmers, tights, socks, eyewear, jewelry` 제안이다. 이 항목과 조합 보너스 착수 시점은 미체크다. 제안에서 양말은 등록만 지원한다. 레그워머는 보온과 스타일에 사용할 수 있다. 시계는 주얼리에 포함한다. 기존 BE의 장갑 `gloves`는 새 목록에 없다. 이관 규칙을 정할 때까지 기존 장갑 기록을 보존한다. [최신 분류 제안](https://app.notion.com/p/42a2d7a97843803aa192d5decd3dad63)

## 추구미와 속성

AI가 쓰는 추구미 번호는 `1 minimal, 2 casual, 3 feminine, 4 street, 5 y2k_vintage, 6 office_classic, 7 bohemian`이다. 각 점수는 독립된 0~1 값이다. BE의 5종 UUID와 이관 규칙을 합의해야 한다. 하위 태그와 `parent_id`는 후속 제안이다. [현재 AI 전달사항](https://app.notion.com/p/42a2d7a97843803dbacadbad582b0e38) · [스타일 번호](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/configs/style_ids.yaml)

| 속성 | AI 값과 출력 조건 | 검수 기준 |
|---|---|---|
| 핏·소매 | `fit`은 `oversized/regular/slim`이다. `sleeve`는 `short/long`이다. 판정하기 어려우면 null을 허용한다. | 민소매는 소분류 `sleeveless`로 구분한다. 적용 가능한 의류와 미판정을 구분한다. |
| 오프숄더 | `off_shoulder`는 오프숄더와 원숄더를 함께 표현한다. 자동 판정 설정은 `enabled: false`다. | 자동 분석 결과가 null이면 미판정이다. false로 바꾸면 추천 결과가 달라질 수 있다. |
| 소재 | `denim, knit, cotton_jersey, leather, suede, fur, wool_tweed, linen, chiffon_satin, nylon_padding, other` | 단일 추정값이다. 미판정은 null이다. 주문 상품의 상세 설명과 AI 추정값은 출처를 구분한다. |
| 디테일 | 정의한 값은 `ribbon, frill, lace, studs, fringe, fur_trim`이다. 현재 자동 판정 목록 `verified`는 비어 있다. | `details=[]`는 확인한 디테일이 없다는 뜻이다. 실제로 장식이 없다는 뜻으로 표시하지 않는다. |
| 색·보온 | AI 분석은 `colors[].hex`와 `ratio`를 반환한다. BE 콜백의 색 필드는 `color_hex`다. AI 추천의 사용자 보온 값은 `thin/normal/warm`이다. BE 콜백의 `warmth`는 0~1이다. | 구매한 색상 옵션, AI의 색 비율, 사용자가 수정한 보온 값을 구분한다. 변환표는 미합의다. |

속성 목록은 모델 입력과 출력의 범위를 나타낸다. 사용자에게 표시할 속성과 BE가 저장할 속성은 별도 계약이 필요하다. 팀 요청에 따라 무늬 목록의 제품 적용은 이 검토에서 제외한다. [속성 설정](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/configs/attributes.yaml) · [AI 스키마](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/app/schemas.py) · [11월 26일 제안](https://app.notion.com/p/42a2d7a9784380d8b210c988b7bde483)

## 분석 후보와 주문 사진

1. `category_candidates`는 최대 3개다. 첫 항목이 `subcategory`다. AI는 검출기가 찾은 긴 바지는 청바지·슬랙스, 반바지는 반바지, 치마는 세 가지 길이를 우선한다. 뒤에 더 큰 점수가 올 수 있다. 프론트는 배열 순서를 보존한다. AI 팀의 K-Fashion 확인용 하의 207벌에서 1위 정확도가 73.4%에서 87.4%로 올랐다. 주문 상품 사진의 성능은 별도 측정이 필요하다. [분류 규칙과 시험 조건](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/docs/reports/261129-1901-01-category-rules.md) · [후보 생성](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/app/pipeline/tagging.py)
2. 직접 등록에서 사용자가 대분류를 지정하면 AI는 일치하는 검출 결과를 찾는다. 일치 영역이 없으면 전체 사진을 사용한다. 신발·가방 사진은 이때 배경이 남을 수 있다. 주문 옵션은 사진과 연결한다. 사용자가 상품과 사진을 선택한 뒤 기존 검수 경로로 보낸다. [AI 분석](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/app/pipeline/analyze.py) · [전달사항](https://app.notion.com/p/42a2d7a97843803dbacadbad582b0e38)
3. AI 입력 범위는 JPEG·PNG·WebP, 최대 20MB다. AI는 EXIF 회전을 보정한다. 좌표는 회전 보정 이미지의 0~1 범위다. 요청 한 건의 업로드 대상은 최대 6개다. 긴 변 2048px 축소는 프론트 구현과 품질 확인을 조건으로 제시했다. [입력 규격과 결정 조건](https://app.notion.com/p/42a2d7a9784380f6b637d3e66a7980af) · [AI 스키마](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/app/schemas.py)
4. 추구미 점수와 소분류 후보 점수는 용도가 다르다. 백엔드 콜백이 아직 받지 못하는 `embedding`, 속성 후보, 추구미 정수 ID는 합의한 변환과 시험이 필요하다. 쇼핑몰 샘플에서 만든 결과만으로 이 연동을 완료 처리할 수 없다. [BE 연동 설계](../backend/docs/AI_ARCHITECTURE.md) · [현재 BE 콜백](../backend/lib/analysis-callback.js)

## 추천 계약과 오류

- AI 코드에는 기온 구간과 보온 가중치가 있다. 체감온도가 없으면 기온과 풍속으로 보정한다. 기본 조합은 상의+하의, 원피스, 원피스+청바지 또는 슬랙스다. 선택 슬롯은 신발·가방·액세서리다. FE는 액세서리 제외를 제안했다. 비가 올 때는 소분류와 소재를 함께 본다. [추천 설정](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/configs/recommend.yaml) · [FE 의견](https://app.notion.com/p/42a2d7a9784380f6b637d3e66a7980af)
- 오프숄더 입력이 true인 경우 AI 규칙은 블레이저를 제외한다. 재킷은 허용한다. 나머지 아우터는 오버핏이면 허용한다. 추위로 아우터가 필요한 경우 예외 사유를 제공할 수 있다. 이너 슬롯의 스타일 키는 기존 `vintage_layered`다. 현재 7종과 대응할 규칙이 필요하다. [추천 설정](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/configs/recommend.yaml) · [추천 개선안](https://app.notion.com/p/42a2d7a97843808aab58c87904b5c11d)
- v1 추천 입력에는 보조 추구미 ID가 최대 2개 있다. 현재 추천·교체 함수는 메인 ID를 사용한다. 요청 시점의 스타일 혼합, 하위 태그, 추구미별 옷장 빈틈 안내, 옷 길이 자동 판정은 후속 안건이다. 옷장 통계의 유행 분석 사용 범위도 별도로 결정한다. [AI 경로 코드](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/app/main.py) · [11월 26일 제안](https://app.notion.com/p/42a2d7a9784380d8b210c988b7bde483)
- AI 추천과 교체 API는 후보가 없으면 HTTP 422를 반환한다. 일부만 추천하면 200과 `fewer_than_requested`를 반환할 수 있다. 현재 BE의 추천 부족 응답은 별도 계약이다. AI 팀은 정상·부족·폭설·교체 시나리오 4건의 통과를 기록했다. [AI 시나리오 결과](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/docs/reports/261130-2217-01-recommend-scenarios-t17.md) · [앱 추천 코드](../backend/lib/recommendations.js)
- 분석 오류 코드 5개는 재시도 후 복구될 수 있다. `WORKER_TIMEOUT, MODEL_UNAVAILABLE, STORAGE_UNAVAILABLE, INTERNAL_ERROR, CALLBACK_TIMEOUT`이다. `NO_GARMENT_DETECTED`와 `ANALYSIS_FAILED`는 재시도 목록에 없다. BE는 실패 상태와 남은 시도 횟수도 확인한다. [AI 오류](https://github.com/My-Fit-Core/My-fit-core-ai/blob/288383fa2291f02a6db690cacd2750d012bfed85/app/schemas.py) · [BE 재시도](../backend/lib/analysis.js)

## 제품 적용 전 확인

| 시험 | 확인할 결과 |
|---|---|
| 한 주문에 미디스커트와 모자가 있다. | 두 상품의 사진과 구매 옵션이 섞이지 않는다. 현재 BE의 모자 값과 추후 대분류 변경을 구분한다. |
| 분류 후보 2위의 점수가 1위보다 높다. | 검수 화면이 모델의 1위와 나머지 후보 순서를 보존한다. 사용자가 후보를 수정할 수 있다. |
| 사진에서 오프숄더나 장식을 판정하지 못한다. | 미판정 값이 ‘일반 어깨’나 ‘장식 없음’으로 바뀌지 않는다. |
| 사용자 선택은 재킷인데 모델 사진에 셔츠가 함께 있다. | 구매 상품 검수와 사진 교체를 제공한다. 상품명을 분류의 확정 정답으로 저장하지 않는다. |
| 추천 조합이 0개 또는 1개다. | 0개인 AI 422와 일부만 성공한 200을 구분한다. 사용자 앱에는 합의한 BE 부족 사유를 표시한다. |

독립 `ai-tester`에서 기본 후보와 새 후보를 같은 사진으로 비교할 수 있다. ‘AI 소분류 · 12월 2일’에는 AI 설정의 7개 대분류와 소분류 35개를 넣었다. ‘가방·모자·액세서리 · 제안 비교’에는 각각 8개, 5개, 8개의 후보를 넣었다. 이 목록은 모델 성능 시험에 사용한다. 제품 분류를 바꾸려면 팀 승인과 별도 계약 시험이 필요하다. [실험 설정](../ai-tester/models.py) · [10월 목표와 미결 안건](https://app.notion.com/p/42a2d7a978438002863ef6e27eac1376)
