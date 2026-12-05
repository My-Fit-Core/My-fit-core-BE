import { get, put, BlobPreconditionFailedError } from "@vercel/blob";

import {handleLab, requireValue} from "../shared/lab-handler.mjs";
const shaPattern = /^[a-f0-9]{40}$/;
const storageToken = process.env.MAFICO_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
const common = {
  token: storageToken,
  access: "private",
  addRandomSuffix: false,
  contentType: "application/json",
};
async function read(path) {
  // 목록이 커져도 조건부 쓰기에 원본 객체의 ETag를 사용한다.
  const blob = await get(path, {
    token: storageToken,
    access: "private",
    useCache: false,
    headers: { "Accept-Encoding": "identity" },
  });
  if (!blob) return null;
  return {
    value: await new Response(blob.stream).json(),
    etag: blob.blob.etag,
  };
}
async function write(path, value, options = {}) {
  await put(path, JSON.stringify(value), { ...common, ...options });
}
// 실험 목록을 갱신할 때 다른 요청이 먼저 기록했으면 최신 목록에서 다시 계산한다.
async function changeJobs(root, edit) {
  const path = root + "/jobs.json";
  for (let attempt = 0; attempt < 6; attempt++) {
    const before = await read(path);
    const jobs = before?.value || [];
    const outcome = edit(jobs);
    if (!outcome.write) return outcome.value;
    try {
      await write(path, jobs, before ? { ifMatch: before.etag } : {});
      return outcome.value;
    } catch (e) {
      if (
        !(e instanceof BlobPreconditionFailedError) &&
        !(!before && /exist|overwrite/i.test(e.message))
      )
        throw e;
    }
  }
  requireValue(false, 503, "같은 시간에 작업이 많습니다. 다시 시도하세요.");
}
let github = { sha: null, until: 0 };
async function target() {
  if (Date.now() < github.until) return github.sha;
  try {
    const response = await fetch(
      "https://api.github.com/repos/My-Fit-Core/My-fit-core-ai/commits/develop",
      {
        headers: {
          Accept: "application/vnd.github.sha",
          "User-Agent": "mafico-model-lab",
        },
        signal: AbortSignal.timeout(4000),
      },
    );
    const sha = (await response.text()).trim();
    if (response.ok && shaPattern.test(sha)) github.sha = sha;
  } catch {
    /* 마지막 조회 값을 유지한다. PC는 Git에서 대상 버전을 직접 확인한다. */
  }
  github.until = Date.now() + 120000;
  return github.sha;
}
export default (req, res) => handleLab(req, res, {read, write, changeJobs, target});
