import { createHash, randomUUID } from "node:crypto";
import { get, put, BlobPreconditionFailedError } from "@vercel/blob";

const shaPattern = /^[a-f0-9]{40}$/;
const idPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const storageToken = process.env.MAFICO_READ_WRITE_TOKEN || process.env.BLOB_READ_WRITE_TOKEN;
const common = {
  token: storageToken,
  access: "private",
  addRandomSuffix: false,
  contentType: "application/json",
};
const digest = (value) => createHash("sha256").update(value).digest("hex");
function requireValue(ok, status, message) {
  if (!ok) throw Object.assign(new Error(message), { status });
}
function auth(req) {
  const browserKey = req.headers["x-lab-browser"];
  const validBrowser = typeof browserKey === "string" && /^[a-f0-9]{64}$/.test(browserKey);
  if (!req.headers.authorization && validBrowser && process.env.LAB_OPEN === "true") {
    return { role: "tester", realm: "team", owner: digest("public-browser:" + browserKey) };
  }
  const key = (req.headers.authorization || "").match(
    /^Bearer ([A-Za-z0-9_-]{40,100})$/,
  )?.[1];
  if (!key) return {};
  const hash = digest(key);
  const config = JSON.parse(process.env.LAB_ACCESS || "{}");
  if (config[hash]) return { ...config[hash], owner: hash };
  const realm = JSON.parse(process.env.LAB_SHARED_ACCESS || "{}")[hash];
  if (!["team", "check"].includes(realm) || !validBrowser) return {};
  return { role: "tester", realm, owner: digest("browser:" + hash + ":" + browserKey) };
}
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
function summary(j) {
  const { id, memo, created, sha, actual, state, error } = j;
  return { id, memo, created, sha, actual, state, error, label:j.label, pair:j.pair, side:j.side,
    profile:j.profile, parallel:j.parallel, slots:j.slots, batch:j.batch, photoName:j.photoName, truth:j.truth, predicted:j.predicted, seconds:j.seconds,
    load_seconds:j.load_seconds, analysis_seconds:j.analysis_seconds, device:j.device, itemCount:j.itemCount,
    queue_ms:j.queue_ms, perceived_ms:j.perceived_ms, submit_ms:j.submit_ms, result_ms:j.result_ms };
}
function resultFacts(result) {
  return {device: typeof result.device === "string" ? result.device.slice(0, 120) : null,
    itemCount: result.items.length};
}
function keyForImage(image) {
  requireValue(
    typeof image === "string" &&
      image.length < 2100000 &&
      /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/=]+$/.test(image),
    400,
    "2MB 이하의 JPEG 사진을 선택하세요.",
  );
  return digest(image);
}
const materials = new Set(["denim","knit","cotton_jersey","leather","suede","fur","wool_tweed","linen","chiffon_satin","nylon_padding","other"]);
const profiles = ["A","B","AB"];
const userActions = ["history", "batch", "result", "preview", "submit", "observed"];
const workerActions = ["pulse", "claim", "finish"];
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store");
  try {
    const action = req.query.action;
    const identity = auth(req);
    const root = "lab-v1/" + (identity.realm === "check" ? "check" : "team");
    requireValue(
      action === "status" ||
        userActions.includes(action) ||
        workerActions.includes(action),
      404,
      "경로를 확인하세요.",
    );
    if (userActions.includes(action))
      requireValue(
        identity.role === "tester",
        401,
        "팀 시험 링크를 다시 여세요.",
      );
    if (workerActions.includes(action))
      requireValue(
        identity.role === "worker",
        401,
        "4060 연결 파일을 확인하세요.",
      );
    const reads = ["status", "history", "batch", "result", "preview"];
    requireValue(
      req.method === (reads.includes(action) ? "GET" : "POST"),
      405,
      "요청 방식을 확인하세요.",
    );
    const data = req.body || {};
    if (action === "status") {
      const [pulse, head] = await Promise.all([
        read(root + "/worker.json"),
        target(),
      ]);
      const s = pulse?.value || {};
      const online = Date.now() - (s.seen || 0) < 180000;
      return res.json({
        canTest: identity.role === "tester",
        online,
        seen: s.seen || null,
        target: head || s.target || null,
        versions: s.versions || [],
        labels: s.labels || {},
        profiles: s.profiles || {},
        message: online ? s.message : "4060 연결 대기",
      });
    }
    if (action === "pulse") {
      requireValue(
        Array.isArray(data.versions) &&
          data.versions.length <= 100 &&
          data.versions.every((x) => shaPattern.test(x)),
        400,
        "모델 버전을 확인하세요.",
      );
      const phases = {
        ready: "시험 가능",
        installing: "새 버전 검증 중",
        error: "갱신 실패 · PC 로그 확인",
        waiting: "기준 모델 준비 중",
        busy: "사진 분석 중",
      };
      requireValue(
        Object.hasOwn(phases, data.phase),
        400,
        "상태 값을 확인하세요.",
      );
      await write(
        root + "/worker.json",
        {
          versions: data.versions,
          profiles: Object.fromEntries(data.versions.map(sha => [sha, profiles.filter(p => Array.isArray(data.profiles?.[sha]) && data.profiles[sha].includes(p))])),
          labels: Object.fromEntries(data.versions.flatMap(sha => {
            const label = data.labels?.[sha];
            return typeof label === "string" && label.length <= 180 ? [[sha,label]] : [];
          })),
          target: shaPattern.test(data.target) ? data.target : null,
          message: phases[data.phase],
          seen: Date.now(),
        },
        { allowOverwrite: true },
      );
      return res.json({ ok: true });
    }
    if (action === "submit") {
      requireValue(
        idPattern.test(data.id) &&
          shaPattern.test(data.sha) &&
          typeof data.memo === "string" &&
          data.memo.length <= 100,
        400,
        "입력값을 확인하세요.",
      );
      const imageKey = keyForImage(data.image);
      const batch = data.batch ?? data.id;
      const truth = data.truth || null;
      const photoName = data.photoName ?? "";
      requireValue(idPattern.test(batch) && (!truth || materials.has(truth)) &&
        typeof photoName === "string" && photoName.length <= 200, 400, "사진 정보와 소재 정답을 확인하세요.");
      const compare = data.compare ?? null;
      requireValue(compare === null || (shaPattern.test(compare) && compare !== data.sha), 400, "서로 다른 두 조합을 선택하세요.");
      const pulse = await read(root + "/worker.json");
      requireValue(
        pulse?.value.versions.includes(data.sha) && (!compare || pulse.value.versions.includes(compare)),
        409,
        "4060 PC에서 준비한 버전을 선택하세요.",
      );
      const choices = data.profiles ?? null;
      const parallel = data.parallel === true;
      if (choices !== null) {
        requireValue(!compare && Array.isArray(choices) && choices.length > 0 && choices.length <= 3 &&
          new Set(choices).size === choices.length && choices.every(p => profiles.includes(p) &&
          pulse.value.profiles?.[data.sha]?.includes(p)), 409, "4060에서 검증한 모델 구성을 선택하세요.");
      }
      if (data.thumbnail) {
        requireValue(data.thumbnail.length < 24000, 400, "미리보기 크기를 확인하세요.");
        keyForImage(data.thumbnail);
        await write(root + "/thumbs/" + identity.owner + "/" + imageKey, data.thumbnail, { allowOverwrite: true });
      }
      await write(
        root + "/photos/" + identity.owner + "/" + imageKey,
        data.image,
        { allowOverwrite: true },
      );
      const job = await changeJobs(root, (jobs) => {
        const old = jobs.find((j) => j.id === data.id);
        if (old) {
          requireValue(
            old.owner === identity.owner &&
              old.imageKey === imageKey &&
              JSON.stringify(old.choices ?? null) === JSON.stringify(choices) && Boolean(old.parallel) === parallel &&
              old.sha === data.sha && (old.compare ?? null) === compare &&
              (old.batch ?? old.id) === batch && (old.truth || null) === truth,
            409,
            "이미 등록된 작업 번호입니다.",
          );
          return { value: summary(old) };
        }
        const j = {
          id: data.id,
          owner: identity.owner,
          imageKey,
          sha: data.sha,
          label: pulse.value.labels?.[data.sha],
          compare,
          batch, truth, photoName, hasThumbnail: Boolean(data.thumbnail),
          memo: data.memo,
          created: new Date().toISOString(),
          timingVersion: 1,
          state: "queued",
          attempt: 0,
        };
        if (choices) {
          choices.forEach((profile, index) => jobs.push({
            ...j, id:index === 0 ? j.id : randomUUID(), pair:j.id, choices, profile, parallel, side:profile
          }));
          return {write:true, value:summary(jobs[jobs.length - choices.length])};
        }
        jobs.push(j);
        if (compare) {
          j.pair = j.id;
          j.side = "A";
          jobs.push({...j, id:randomUUID(), sha:compare, label:pulse.value.labels?.[compare], side:"B"});
        }
        return { write: true, value: summary(j) };
      });
      return res.status(202).json(job);
    }
    if (action === "observed") {
      const durations = [data.perceived_ms, data.submit_ms, data.result_ms];
      requireValue(idPattern.test(data.id) && durations.every(n => Number.isSafeInteger(n) && n >= 0) &&
        data.perceived_ms >= Math.max(data.submit_ms, data.result_ms), 400, "측정 시간을 확인하세요.");
      const saved = await changeJobs(root, jobs => {
        const row = jobs.find(j => j.id === data.id && j.owner === identity.owner);
        requireValue(row, 404, "사진 기록을 확인하세요.");
        requireValue(row.timingVersion === 1 && row.state === "done", 409, "새로 완료한 시험만 기록할 수 있습니다.");
        if (row.perceived_ms != null) return {value:summary(row)};
        for (const key of ["perceived_ms", "submit_ms", "result_ms"]) row[key] = data[key];
        return {write:true, value:summary(row)};
      });
      return res.json(saved);
    }
    if (["history", "batch", "result", "preview"].includes(action)) {
      const jobs = (await read(root + "/jobs.json"))?.value || [];
      const mine = jobs.filter((j) => j.owner === identity.owner);
      if (action === "history")
        return res.json(mine.slice(-60).reverse().map(summary));
      if (action === "batch")
        return res.json(mine.filter(j => j.batch === req.query.id).map(summary));
      const j = mine.find((row) => row.id === req.query.id);
      if (action === "preview") {
        requireValue(j, 404, "사진 기록을 확인하세요.");
        const path = j.hasThumbnail ? "/thumbs/" : "/photos/";
        const image = await read(root + path + j.owner + "/" + j.imageKey);
        const group = mine.filter(row => (row.pair || row.id) === (j.pair || j.id));
        const legacy = group.filter(row => row.state === "done" && row.itemCount == null);
        const facts = await Promise.all(legacy.map(async row => {
          const stored = await read(row.resultPath);
          return [row.id, resultFacts(stored.value)];
        }));
        return res.json({image:image.value, facts:Object.fromEntries(facts)});
      }
      requireValue(j?.state === "done", 404, "완료한 작업을 확인하세요.");
      const [result, original] = await Promise.all([
        read(j.resultPath),
        read(root + "/photos/" + j.owner + "/" + j.imageKey),
      ]);
      return res.json({ ...result.value, original: original.value });
    }
    if (action === "claim") {
      const group = await changeJobs(root, jobs => {
        const now = Date.now();
        const available = row => (row.state === "queued" || (row.state === "running" && row.until < now)) &&
          (!row.profile || data.profileWorker === true);
        const first = jobs.find(available);
        if (!first) return {value:[]};
        const picked = [first];
        if (first.profile && first.parallel) {
          const sibling = jobs.find(row => row !== first && row.pair === first.pair && available(row));
          if (sibling) picked.push(sibling);
        }
        for (const row of picked) {
          if (row.timingVersion === 1 && row.queue_ms == null)
            row.queue_ms = Math.max(0, now - Date.parse(row.created));
          row.state = "running";
          row.attempt++;
          row.lease = randomUUID();
          row.until = now + 25 * 60 * 1000;
          row.slots = picked.length;
        }
        return {write:true, value:picked};
      });
      if (!group.length) return res.json({job:null});
      const first = group[0];
      const image = await read(root + "/photos/" + first.owner + "/" + first.imageKey);
      const [job, ...siblings] = group.map(row => ({
        id:row.id, sha:row.sha, lease:row.lease, image:image.value, profile:row.profile
      }));
      return res.json({job, siblings});
    }
    requireValue(
      idPattern.test(data.id) && idPattern.test(data.lease),
      400,
      "작업 번호를 확인하세요.",
    );
    const jobs = (await read(root + "/jobs.json"))?.value || [];
    const match = (j) => {
      requireValue(
        j &&
          j.lease === data.lease &&
          (j.state === "done" ||
            j.state === "failed" ||
            (j.state === "running" && j.until > Date.now())),
        409,
        "작업 소유 시간이 끝났습니다.",
      );
    };
    const j = jobs.find((row) => row.id === data.id);
    match(j);
    if (j.state !== "running") return res.json({ ok: true });
    let resultPath;
    if (!data.error) {
      requireValue(
        data.actual === j.sha && (data.profile ?? null) === (j.profile ?? null) &&
          Array.isArray(data.result?.items) &&
          data.result.items.length > 0,
        422,
        "실행 버전과 결과를 확인하세요.",
      );
      requireValue(
        data.result.items.every(
          (x) =>
            typeof x.image === "string" &&
            /^data:image\/webp;base64,/.test(x.image),
        ),
        422,
        "결과 이미지를 확인하세요.",
      );
      resultPath = root + "/results/" + j.id + "/" + j.lease;
      await write(resultPath, data.result, { allowOverwrite: true });
    }
    await changeJobs(root, (rows) => {
      const row = rows.find((r) => r.id === data.id);
      match(row);
      if (row.state !== "running") return { value: null };
      row.state = data.error ? "failed" : "done";
      row.error = data.error ? String(data.error).slice(0, 250) : undefined;
      row.resultPath = resultPath;
      if (!data.error) {
        const items = data.result.items;
        Object.assign(row, resultFacts(data.result));
        const material = items.length === 1 ? items[0].prediction?.material : null;
        row.predicted = materials.has(material) ? material : null;
        row.seconds = Number.isFinite(data.result.seconds) && data.result.seconds >= 0 ? data.result.seconds : null;
        for (const key of ["load_seconds", "analysis_seconds"]) {
          const value = data.result[key];
          row[key] = Number.isFinite(value) && value >= 0 ? value : null;
        }
      }
      row.actual = data.actual === j.sha ? data.actual : null;
      return { write: true };
    });
    return res.json({ ok: true });
  } catch (e) {
    if (!e.status)
      console.error("lab", e.name, String(e.message).slice(0, 240));
    return res
      .status(e.status || 503)
      .json({ error: e.status ? e.message : "시험 저장소 연결을 확인하세요." });
  }
}
