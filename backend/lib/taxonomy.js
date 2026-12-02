// 옷 분류 정본(2026-12-02 사용자 결정: AI 팀 configs/categories.yaml 수용).
// 대분류 7종 = 유저플로우 6종 + dress. DB 쪽 정본은 migration 20261202090002의 g12_subcategories()다. 둘을 같이 고친다.
// 액세서리 소분류는 디자인 7종(2026-11-11)과 AI 목록(hat·scarf·jewelry)의 합집합이다(열린 항목).
export const GARMENT_CATEGORIES = Object.freeze(['outerwear', 'top', 'bottom', 'dress', 'shoes', 'bag', 'accessory']);
export const SUBCATEGORIES = Object.freeze({
  top: Object.freeze(['tshirt', 'shirt', 'blouse', 'knit', 'hoodie', 'sweatshirt', 'sleeveless', 'inner_tshirt', 'sleeveless_inner']),
  bottom: Object.freeze(['jeans', 'slacks', 'shorts', 'mini_skirt', 'midi_skirt', 'long_skirt']),
  dress: Object.freeze(['mini_dress', 'long_dress']),
  outerwear: Object.freeze(['jacket', 'blazer', 'coat', 'cardigan', 'padding']),
  shoes: Object.freeze(['sneakers', 'flats', 'loafers', 'heels', 'boots', 'sandals']),
  bag: Object.freeze(['shoulder_bag', 'tote_bag', 'backpack', 'crossbody_bag']),
  accessory: Object.freeze(['hat', 'muffler', 'socks', 'gloves', 'eyewear', 'belt', 'jewelry', 'scarf'])
});
// 사용자가 고르는 따뜻함. DB 저장 키는 attributes.user_warmth다(AI 분석의 0~1 warmth와 구분).
export const WARMTH_LEVELS = Object.freeze(['thin', 'normal', 'warm']);
export const ALL_SUBCATEGORIES = new Set(Object.values(SUBCATEGORIES).flat());

export function categorySet() { return new Set(GARMENT_CATEGORIES); }
export function subcategoryAllowed(category, subcategory) {
  return subcategory === null || (Object.hasOwn(SUBCATEGORIES, category) && SUBCATEGORIES[category].includes(subcategory));
}
