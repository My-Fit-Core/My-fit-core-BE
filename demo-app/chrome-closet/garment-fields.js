const garmentPalette = {
  흰색:'#ffffff', 아이보리:'#fff8db', 베이지:'#e5d8bd', 연회색:'#d3d3d3', 진회색:'#737373', 검정:'#171717',
  연노랑:'#fff6a0', 노랑:'#ffdf12', 터메릭:'#dfa000', 주황:'#ff9317', 코랄:'#fc806a', 빨강:'#d93032',
  분홍:'#f7b6c5', 진분홍:'#e95887', 연두:'#a8d977', 초록:'#328451', 올리브:'#838344', 다크올리브:'#505937',
  청록:'#008781', 카키:'#aba166', 시안:'#36dadc', 하늘색:'#8fcbe6', 파랑:'#3151c4', 네이비:'#253455',
  라벤더:'#d7c7ed', 보라:'#8246a0', 버건디:'#752238', 카멜:'#ae7949', 갈색:'#875438', 다크브라운:'#503627',
  마젠타:'#ce3286', 골드:'#c39d42', 실버:'#aeb5bf', 다채색:null
};
const garmentFields = {
  listedMaterial:{label:'상품 페이지 표기 소재',type:'text',sellerField:true},
  listedColor:{label:'상품 페이지 표기 색상',type:'text',sellerField:true,readOnly:true},
  closetName:{label:'옷장 선택',type:'text'},
  rating: {label:'내 평가', options:['1','2','3','4','5']},
  seasons: {label:'계절', multi:true, options:'봄 여름 가을 겨울'.split(' ')},
  occasions: {label:'착용 상황 (TPO)', multi:true, options:'데일리 직장 데이트 경조사 여행 홈웨어 파티 운동 특별한날 학교 비치웨어 기타'.split(' ')},
  subtype: {label:'세분류', type:'text'}, garmentType:{label:'타입', type:'text'},
  colorName: {label:'색상', options:Object.keys(garmentPalette)},
  brand:{label:'브랜드', type:'text'}, price:{label:'구매 가격', type:'number'},
  currency:{label:'통화',type:'text'}, purchaseDate:{label:'구매일', type:'date'},
  purchaseUrl:{label:'구매 링크', type:'url'}, productCode:{label:'상품 코드',type:'text'},
  materials:{label:'소재', multi:true, options:'면 폴리에스터 나일론 데님 가죽 울 스판덱스 린넨 아크릴 실크 레이온 비스코스 트위드 벨벳 쉬폰 스웨이드 코듀로이 레이스 퍼 다운 라이오셀 메탈 큐프라 캐시미어 모헤어 앙고라 알파카 기타'.split(' ')},
  patterns:{label:'패턴', multi:true, options:'무지 스트라이프 프린트 도트 애니멀 플로럴 트로피칼 페이즐리 아가일 카모 컬러블럭 반복 체커보드 격자 깅엄 하운드투스 헤링본 쉐브론 트위드 추상 타이다이 기하학 레이스 기타'.split(' ')},
  size:{label:'사이즈',type:'text'}, styles:{label:'스타일', multi:true, options:'미니멀 클래식 캐주얼 스포티 스트리트 로맨틱 포멀 빈티지 기타'.split(' ')},
  necklines:{label:'넥라인', multi:true, options:['셔츠 칼라','라운드넥','브이넥','터틀넥','보트넥','스퀘어넥','후드','기타']},
  fit:{label:'핏',options:'슬림 레귤러 루즈 오버사이즈 기타'.split(' ')},
  sleeve:{label:'소매 길이',options:'민소매 반소매 팔꿈치 칠부 긴소매 기타'.split(' ')},
  length:{label:'기장',options:'크롭 허리 엉덩이 허벅지 무릎 종아리 발목 기타'.split(' ')},
  features:{label:'특징',type:'text'}, note:{label:'비고',type:'text'}
};
if (typeof module !== 'undefined') module.exports = {garmentFields};
