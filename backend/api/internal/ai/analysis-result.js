import { createAnalysisCallbackV1Handler } from '../../../lib/analysis-callback-v1.js';

// AI 서버 v1 분석 콜백. 서명은 원본 바이트로 검사하므로 body parser를 끈다(deploy/dispatch.js가 본문을 읽지 않는다).
export const config = { api: { bodyParser: false } };
export const createHandler = createAnalysisCallbackV1Handler;
export default createHandler();
