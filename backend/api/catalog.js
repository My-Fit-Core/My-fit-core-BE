import { readOnly } from '../lib/http.js';

export default function handler(req, res) {
  return readOnly(req, res, {
    source: 'ai-style-ids-2026-12-02',
    persistence: 'none',
    contract: 'preview-only-not-openapi-v0.2',
    aesthetics: [
      { style_id: 1, code: 'minimal', label: '미니멀' },
      { style_id: 2, code: 'casual', label: '캐주얼' },
      { style_id: 3, code: 'feminine', label: '러블리/페미닌' },
      { style_id: 4, code: 'street', label: '걸리시 스트릿' },
      { style_id: 5, code: 'y2k_vintage', label: 'Y2K/빈티지' },
      { style_id: 6, code: 'office_classic', label: '오피스/클래식' },
      { style_id: 7, code: 'bohemian', label: '보헤미안' }
    ]
  });
}
