import { readFile, writeFile } from 'node:fs/promises';

const source = new URL('../../openapi.yaml', import.meta.url);
const guide = new URL('../../../../spec/API.md', import.meta.url);
const raw = await readFile(source, 'utf8');
const contract = JSON.parse(raw.replace(/^#.*$/gm, ''));
const lines = raw.split(/\r?\n/);
const sections = [
  ['계정과 취향', ['Profile', 'Catalog', 'Onboarding', 'Account']],
  ['사진 등록과 옷장', ['Ingestion', 'Closet', 'Statistics']],
  ['날씨와 추천', ['Weather', 'Recommendation']],
  ['착장 기록과 보관함', ['OOTD', 'Saved outfits', 'Folders']],
  ['피드와 따라입기', ['Feed', 'Mimic']],
  ['사진 업로드', ['Media']],
  ['서버 간 콜백', ['Internal']],
];
const labels = {
  requestAccountDeletion: '회원 탈퇴 요청',
  likeFeedPost: '좋아요 추가',
  listLikedPosts: '좋아요 목록 조회',
  receiveAnalysisResult: '기존 작업자의 분석 결과 수신',
  createGarmentBatch: '배치 생성과 업로드 주소 발급',
  refreshUploadUrl: '업로드 주소 재발급',
  createAnalysisJob: '분석 작업 생성',
  confirmGarmentBatch: '선택한 초안을 옷장에 저장',
  listOutfitFolders: '내 폴더 목록', createOutfitFolder: '폴더 생성', getOutfitFolder: '폴더 조회',
  updateOutfitFolder: '폴더 수정', deleteOutfitFolder: '폴더 삭제',
  listFolderEntries: '폴더 항목 조회', addFolderEntry: '폴더에 항목 추가', removeFolderEntry: '폴더에서 항목 제거',
  saveFeedPost: '게시물 저장', unsaveFeedPost: '게시물 저장 해제', listSavedPosts: '저장한 게시물 조회',
  getNotificationSettings: '알림 설정 조회', updateNotificationSettings: '알림 설정 변경',
};
const authNames = { bearerAuth: '사용자', workerSignature: '작업자 서명', aiSignature: 'AI 서명' };
function schemaName(message) {
  return message?.content?.['application/json']?.schema?.$ref?.split('/').pop();
}
const rows = new Map(sections.map(([name]) => [name, []]));
for (const [path, item] of Object.entries(contract.paths)) {
  for (const [method, op] of Object.entries(item)) {
    if (!op.operationId) continue;
    const id = op.operationId;
    const section = sections.find(([, tags]) => tags.includes(op.tags[0]));
    if (!section) throw new Error('분류가 필요한 작업 ' + id);
    const base = (op.servers ?? item.servers ?? contract.servers)[0].url;
    const security = op.security ?? contract.security;
    const auth = security.length ? security.map(rule => Object.keys(rule).map(k => {
      if (!authNames[k]) throw new Error('확인할 인증 방식 ' + k);
      return authNames[k];
    }).join(' + ')).join(' 또는 ') : '공개';
    const parameters = [...(item.parameters ?? []), ...(op.parameters ?? [])].map(p =>
      p.$ref ? contract.components.parameters[p.$ref.split('/').pop()] : p
    ).filter(p => p.in !== 'path');
    const input = [];
    const body = schemaName(op.requestBody);
    if (body) input.push('본문 `' + body + '`');
    for (const p of parameters) input.push((p.in === 'header' ? '헤더 ' : '쿼리 ') + '`' + p.name + '`' + (p.required ? ' 필수' : ''));
    const output = Object.entries(op.responses).filter(([status]) => /^2\d\d$/.test(status)).map(([status, response]) => {
      const schema = schemaName(response);
      if (!schema && status !== '204') throw new Error('성공 응답 확인 필요 ' + id);
      return status + (schema ? ' `' + schema + '`' : ' 본문 없음');
    });
    const line = lines.findIndex(s => s.trim() === '"operationId": "' + id + '",') + 1;
    if (!line) throw new Error('원본 위치 확인 필요 ' + id);
    const name = labels[id] ?? op.summary;
    rows.get(section[0]).push('| **' + method.toUpperCase() + '** [`' + base + path + '`](../backend/docs/openapi.yaml#L' + line + ')<br>' + name + (op.deprecated ? ' · 사용 중단 예정' : '') + ' | ' + auth + ' | ' + (input.join('<br>') || '없음') + ' | ' + output.join('<br>') + ' |');
  }
}
const blocks = [...rows].map(([title, body]) => '## ' + title + '\n\n| 메서드와 경로 | 인증 | 요청 | 성공 응답 |\n|---|---|---|---|\n' + body.join('\n'));
const marker = '<!-- openapi-index -->';
const page = await readFile(guide, 'utf8');
if (page.split(marker).length !== 2) throw new Error('API 표의 시작 위치를 확인하세요.');
await writeFile(guide, page.split(marker)[0] + marker + '\n\n' + blocks.join('\n\n') + '\n');
