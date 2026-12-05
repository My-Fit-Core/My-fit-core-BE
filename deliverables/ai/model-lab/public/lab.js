import { summarize } from "./metrics.mjs";
const el = (id) => document.getElementById(id);
const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
if (invite) {
  localStorage.setItem("lab.invite", invite);
  history.replaceState(null, "", location.pathname);
}
const token = localStorage.getItem("lab.invite");
let browserKey = localStorage.getItem("lab.browser");
if (!browserKey) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  browserKey = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  localStorage.setItem("lab.browser", browserKey);
}
let busy = false,
  versions = [], labels = {}, inventory = {};
let canTest = false;
let pollWhileActive = 5000;
const photos = [];
const materials = {denim:"데님",knit:"니트",cotton_jersey:"면·저지",leather:"가죽",suede:"스웨이드",fur:"퍼·무스탕",wool_tweed:"울·트위드",linen:"린넨",chiffon_satin:"시폰·새틴",nylon_padding:"나일론·패딩",other:"기타"};
let pending = null;
async function api(action, data) {
  const response = await fetch("/api/lab?action=" + action, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-Lab-Browser": browserKey,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
    cache: "no-store", keepalive: action === "observed",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "서버에 연결할 수 없습니다.");
  }
  return response.json();
}
const inputs = [...document.querySelectorAll("[name=profile]")];
const choices = () => inputs.filter(input => input.checked).map(input => input.value);
const legacy = () => el("legacy").checked;
function enable() {
  const ready = inventory[el("model").value] || [];
  const requested = choices();
  const unsupported = !legacy() && (!requested.length || requested.some(p => !ready.includes(p)));
  el("compare").disabled = busy || Boolean(pending) || !legacy();
  el("parallel").disabled = busy || Boolean(pending) || legacy() || requested.length < 2;
  for (const item of inputs) item.disabled = busy || Boolean(pending) || legacy();
  if (!busy && !pending && canTest && versions.length && !legacy()) {
    const names = ready.map(p => p === "AB" ? "A+B" : p).join(", ");
    el("help").textContent = "이 버전에서 검증한 모델 · " + (names || "등록 대기");
  }
  el("run").disabled =
    busy ||
    !canTest ||
    (!pending && unsupported) || !photos.length ||
    !versions.includes(el("model").value);
}
const dropZone = document.querySelector(".drop");
function addPhotos(files) {
  if (el("photo").disabled) return;
  let skipped = 0;
  for (const file of files) {
    const supported = /^(image\/jpeg|image\/png|image\/webp)$/i.test(file.type) ||
      (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
    if (!supported || !file.size) { skipped++; continue; }
    photos.push({file, url:URL.createObjectURL(file), truth:""});
  }
  el("photo-feedback").textContent = skipped ? `지원하지 않거나 비어 있는 파일 ${skipped}개를 제외했습니다.` : "";
  renderPhotos();
  enable();
}
el("photo").onchange = () => {
  addPhotos(el("photo").files);
  el("photo").value = "";
};
dropZone.ondragover = event => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = el("photo").disabled ? "none" : "copy";
  dropZone.classList.toggle("dragging", !el("photo").disabled);
};
dropZone.ondragleave = event => {
  if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove("dragging");
};
dropZone.ondrop = event => {
  event.preventDefault();
  dropZone.classList.remove("dragging");
  addPhotos(event.dataTransfer.files);
};
function renderPhotos() {
  el("photo-count").textContent = photos.length + "장";
  el("photos").replaceChildren();
  for (const photo of photos) {
    const row = add(el("photos"),"div","");
    row.className = "photo-row";
    const img = add(row,"img","");
    img.src = photo.url; img.alt = photo.file.name;
    const fields = add(row,"label",photo.file.name);
    const select = add(fields,"select","");
    select.setAttribute("aria-label",photo.file.name+" 소재 정답");
    select.add(new Option("소재 정답 없음",""));
    for (const [value,text] of Object.entries(materials)) select.add(new Option(text,value));
    select.value = photo.truth;
    select.onchange = () => {photo.truth = select.value;};
    const remove = add(row,"button","삭제");
    remove.type = "button"; remove.className = "minor";
    remove.onclick = () => {
      URL.revokeObjectURL(photo.url);
      photos.splice(photos.indexOf(photo),1);
      renderPhotos(); enable();
    };
  }
}
function option(sha) {
  return new Option((labels[sha] ? labels[sha] + " · " : "") + sha.slice(0, 12), sha);
}
function compareOptions() {
  const previous = el("compare").value;
  el("compare").replaceChildren(new Option("한 조합만 실행", ""),
    ...versions.filter(v => v !== el("model").value).map(option));
  if (previous && versions.includes(previous) && previous !== el("model").value) el("compare").value = previous;
  el("run").textContent = pending ? "남은 사진 다시 접수" :
    "분석 실행";
}
el("model").onchange = () => { compareOptions(); enable(); };
el("compare").onchange = compareOptions;
for (const item of [...inputs, el("legacy")]) item.onchange=()=>{compareOptions(); enable();};
function add(parent, tag, value) {
  const node = document.createElement(tag);
  node.textContent = value;
  parent.append(node);
  return node;
}
const states = {
  queued: "대기",
  running: "분석 중",
  done: "완료",
  failed: "실패",
};
let lastHistory = null;
let wantedBatch = "";
let requestBatch = 0;
let recentJobs = [];
let currentJob = "";
let resultState = "";
let followJob = false;
let activeJobs = false;
const trialClocks = new Map();
const livePreviews = new Map();
const resultRequests = new Map();
const unsavedTimes = new Map();
let savingTimes = false;
const milliseconds = value => Number.isFinite(value) ? (value / 1000).toFixed(2) + "초" : "—";

// 상세 화면과 비교 행이 같은 결과를 기다릴 때 사진을 한 번만 받는다.
function fetchResult(id) {
  if (!resultRequests.has(id)) {
    const start = performance.now();
    const request = api("result&id=" + id)
      .then(result => ({result, resultMs:Math.round(performance.now() - start)}))
      .finally(() => resultRequests.delete(id));
    resultRequests.set(id, request);
  }
  return resultRequests.get(id);
}
async function saveTimes() {
  if (savingTimes) return;
  savingTimes = true;
  try {
    for (const [id, measurement] of unsavedTimes) {
      await api("observed", measurement);
      unsavedTimes.delete(id);
    }
  } catch {
    // 다음 상태 조회에서 최초 관측값을 그대로 재전송한다.
  } finally {
    savingTimes = false;
  }
}
function mountLivePreview(job, cell) {
  const clock = trialClocks.get(job.pair || job.id);
  if (!clock || job.state !== "done") return;
  if (!livePreviews.has(job.id)) {
    const request = fetchResult(job.id).then(async ({result, resultMs}) => {
      const image = new Image();
      image.alt = result.items[0].category || "검출한 의상";
      image.src = result.items[0].image;
      await image.decode();
      return {image, resultMs};
    }).catch(error => { livePreviews.delete(job.id); throw error; });
    livePreviews.set(job.id, request);
  }
  livePreviews.get(job.id).then(preview => {
    if (!cell.isConnected) return;
    cell.append(preview.image);
    if (preview.measured != null) cell.parentElement.querySelector(".perceived").textContent = milliseconds(preview.measured);
    if (job.perceived_ms != null || preview.measured != null) return;
    // 첫 프레임에서 이미지를 그린 다음, 같은 브라우저의 단조 시계로 시간을 잰다.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.hidden || !cell.isConnected || preview.measured != null) return;
      preview.measured = Math.round(performance.now() - clock.start);
      const measurement = {id:job.id, perceived_ms:preview.measured, submit_ms:clock.submitMs, result_ms:preview.resultMs};
      unsavedTimes.set(job.id, measurement);
      cell.parentElement.querySelector(".perceived").textContent = milliseconds(preview.measured);
      if (job.id === currentJob) renderTransport(measurement);
      saveTimes();
    }));
  }).catch(() => { lastHistory = null; });
}
function renderTransport(job) {
  el("timing-submit").textContent = milliseconds(job?.submit_ms);
  el("timing-result").textContent = milliseconds(job?.result_ms);
}
function showResult(result) {
  const body = el("result-body");
  const gallery = add(body, "div", "");
  gallery.className = "result-gallery";
  function picture(label, src) {
    const figure = add(gallery, "figure", "");
    const img = add(figure, "img", "");
    img.src = src;
    img.alt = label;
    add(figure, "figcaption", label);
    return figure;
  }
  picture("원본", result.original);
  for (const item of result.items) {
    const figure = picture(item.category, item.image);
    const prediction = item.prediction;
    if (!prediction) continue;
    add(figure, "p", "예측 소재 · " + (materials[prediction.material] || prediction.material || "미판정"));
    const details = add(figure, "details", "");
    add(details, "summary", "전체 예측값");
    add(details, "pre", JSON.stringify(prediction, null, 2));
  }
  if (result.model) add(body, "p", "실행 조합 · " + result.model);
  add(body, "p", "처리 시간 " + result.seconds + "초 · " + result.device);
  if (Number.isFinite(result.load_seconds) && Number.isFinite(result.analysis_seconds))
    add(body, "p", `모델 로딩 ${result.load_seconds.toFixed(2)}초 · 사진 분석 ${result.analysis_seconds.toFixed(2)}초`);
  if (result.peak_vram_bytes)
    add(body, "small", "최대 GPU 메모리 " + (result.peak_vram_bytes / 2 ** 30).toFixed(2) + " GiB");
  for (const warning of result.warnings || []) add(body, "p", warning);
}
let resultRequest = 0;
async function displayJob(job) {
  const id = job?.id || "";
  const state = job?.state || "";
  if (id === currentJob && state === resultState && resultRequest) return;
  currentJob = id;
  resultState = state;
  const request = ++resultRequest;
  const status = el("result-status");
  el("result-body").replaceChildren();
  if (state !== "done") {
    status.textContent = {
      queued: "접수했습니다. 4060이 작업을 시작하면 상태가 바뀝니다.",
      running: "4060에서 분석 중입니다. 완료하면 결과가 여기에 표시됩니다.",
      failed: (job?.error || "분석에 실패했습니다.") + " 작업 " + id,
    }[state] || "이 브라우저에서 사진을 분석하면 결과가 여기에 표시됩니다.";
    return;
  }
  status.textContent = "분석을 완료했습니다. 이미지를 불러오고 있습니다.";
  try {
    const {result} = await fetchResult(id);
    if (request !== resultRequest) return;
    showResult(result);
    status.textContent = `분석 완료 · 검출한 의상 ${result.items.length}벌`;
  } catch (error) {
    if (request !== resultRequest) return;
    el("result-body").replaceChildren();
    status.textContent = "결과를 불러오지 못했습니다. " + error.message;
    const retry = add(el("result-body"), "button", "결과 다시 불러오기");
    retry.onclick = () => { resultState = ""; displayJob(job); };
  }
}
const modelNames = {A:"A · FashionCLIP", B:"B · Marqo-FashionSigLIP", AB:"A+B · 역할 분담"};
const modelName = row => modelNames[row.profile] || row.label || row.sha.slice(0, 8);
const seconds = value => Number.isFinite(value) ? value.toFixed(2) + "초" : "—";
const previews = new Map();
const previewTargets = new WeakMap();
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    observer.unobserve(entry.target);
    previewTargets.get(entry.target)();
  }
}, {root: el("history-scroll"), rootMargin:"120px"});
function previewFor(id, firstJob) {
  if (!previews.has(id)) {
    const request = api("preview&id=" + firstJob).catch(error => {
      previews.delete(id);
      throw error;
    });
    previews.set(id, request);
  }
  return previews.get(id);
}
function timings(cells, job, facts) {
  const device = facts?.device || job.device || "";
  const gpu = /nvidia|cuda|geforce|quadro|radeon|^gpu/i.test(device);
  const cpu = /cpu/i.test(device) && !gpu;
  cells.gpu.textContent = gpu ? seconds(job.seconds) : "—";
  cells.cpu.textContent = cpu ? seconds(job.seconds) : "—";
  cells.gpu.title = cells.cpu.title = device || "실행 장치 미확인";
  const count = facts?.itemCount ?? job.itemCount;
  cells.count.textContent = Number.isInteger(count) ? count + "벌" : "—";
}
function selectJob(job) {
  renderTransport(unsavedTimes.get(job?.id) || job);
  el("layer-load").textContent = seconds(job?.load_seconds);
  el("layer-worker").textContent = seconds(job?.seconds);
  el("layer-queue").textContent = milliseconds(job?.queue_ms);
  el("detail-pane").hidden = !job;
  el("selected-name").textContent = job ? [job.photoName || "사진", modelName(job), states[job.state]].join(" · ") : "";
  el("job-meta").textContent = job ? [new Date(job.created).toLocaleString("ko-KR"),
    "요청 " + job.sha.slice(0, 8), job.actual && "실행 " + job.actual.slice(0, 8),
    job.memo, job.truth && "소재 정답 " + (materials[job.truth] || job.truth), "작업 " + job.id].filter(Boolean).join(" · ") : "";
  displayJob(job);
  for (const row of el("history").rows) {
    row.dataset.selected = String(row.dataset.job === currentJob);
    row.querySelector("button").setAttribute("aria-pressed",row.dataset.selected);
  }
}
function drawHistory(rows) {
  observer.disconnect();
  const body = el("history");
  body.replaceChildren();
  el("history-scroll").hidden = !rows.length;
  el("history-empty").hidden = Boolean(rows.length);
  el("history-empty").textContent = "저장한 시험이 없습니다.";
  const groups = new Map();
  for (const job of [...rows].sort((a,b)=>b.created.localeCompare(a.created))) {
    const id = job.pair || job.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(job);
  }
  for (const key of previews.keys()) if (!groups.has(key)) previews.delete(key);
  for (const [id, group] of groups) {
    group.sort((a,b) => ["A","B","AB"].indexOf(a.side) - ["A","B","AB"].indexOf(b.side));
    const first = group[0];
    let image;
    const measurements = [];
    for (const job of group) {
      const tr = body.insertRow();
      tr.dataset.job = job.id;
      if (job === first) {
        const cell = tr.insertCell();
        cell.rowSpan = group.length;
        cell.className = "photo-cell";
        image = add(cell, "img", "");
        image.alt = first.photoName || "원본 사진";
        add(cell, "span", first.photoName || "사진");
      }
      const modelCell = tr.insertCell();
      const button = add(modelCell, "button", modelName(job));
      button.className = "model-link";
      button.onclick = () => {
        followJob = true;
        selectJob(job);
        el("detail-pane").scrollIntoView({block:"nearest"});
      };
      add(modelCell, "small", states[job.state]);
      const perceived = tr.insertCell();
      perceived.className = "perceived";
      perceived.textContent = milliseconds(job.perceived_ms ?? unsavedTimes.get(job.id)?.perceived_ms);
      tr.insertCell().textContent = milliseconds(job.queue_ms);
      mountLivePreview(job, modelCell);
      const cells = {gpu:tr.insertCell(), cpu:tr.insertCell(), count:tr.insertCell()};
      timings(cells, job);
      measurements.push({cells, job});
      tr.insertCell().textContent = seconds(job.analysis_seconds);
      tr.insertCell().textContent = seconds(job.load_seconds);
      tr.insertCell().textContent = job.parallel ? "병렬" + (job.slots ? " · " + job.slots + "개" : "") : "순차";
    }
    previewTargets.set(image, async () => {
      try {
        const preview = await previewFor(id, first.id);
        if (!image.isConnected) return;
        image.src = preview.image;
        for (const {cells, job} of measurements) timings(cells, job, preview.facts[job.id]);
      } catch {
        image.alt = "미리보기를 불러오지 못했습니다.";
      }
    });
    observer.observe(image);
  }
  const pinned = followJob && rows.find(job => job.id === currentJob);
  const latest = groups.values().next().value || [];
  selectJob(pinned || latest.find(job => job.state === "done") || (wantedBatch || el("batch").value ? rows.find(job => job.state === "done") : null) || latest[0]);
}
function drawMetrics(rows) {
  const {a,b,ab,photos,finished}=summarize(rows);
  const old = rows.length && !rows.some(row => row.profile);
  el("col-a").textContent=old ? "첫 커밋" : "A";
  el("col-b").textContent=old ? "둘째 커밋" : "B";
  el("col-ab").hidden=Boolean(old);
  const samples=Math.max(a.labeled,b.labeled,ab.labeled);
  el("sample-count").textContent=photos ? `사진 ${photos}장 · 처리 종료 ${finished}장 · 소재 정답 평가 ${samples}장` : "사진을 분석하면 측정값이 표시됩니다.";
  el("metrics").replaceChildren();
  const metric = (name, format) => {
    const tr = add(el("metrics"),"tr","");
    add(tr,"th",name).scope="row";
    for (const side of (old ? [a,b] : [a,b,ab])) add(tr,"td",format(side));
  };
  metric("사진당 처리 시간",s=>s.median===null ? "—" : `${s.median.toFixed(2)}초 · ${s.timed}장`);
  metric("모델 로딩 시간",s=>s.load===null ? "—" : `${s.load.toFixed(2)}초 · ${s.splitCount}장`);
  metric("사진 분석 시간",s=>s.analysis===null ? "—" : `${s.analysis.toFixed(2)}초 · ${s.splitCount}장`);
  metric("소재 Macro-F1",s=>s.f1===null ? "정답 대기" : s.f1.toFixed(3));
  metric("소재 판정률",s=>s.coverage===null ? "—" : Math.round(s.coverage*100)+"%");
}
drawMetrics([]);
async function loadBatch() {
  const id=el("batch").value;
  const seq=++requestBatch;
  const rows = id ? await api("batch&id="+id) : recentJobs;
  if (seq !== requestBatch) return;
  el("aggregate").hidden = !id || !rows.length;
  if (id) drawMetrics(rows);
  drawHistory(rows);
}
el("batch").onchange=()=>{
  followJob=false;
  loadBatch().catch(showHistoryError);
};
function showHistoryError(error) {
  lastHistory = null;
  el("history-empty").hidden = false;
  el("history-empty").textContent = "시험 기록을 불러오지 못했습니다. " + error.message;
}
async function listJobs() {
  if (!canTest) return;
  const jobs = await api("history");
  activeJobs = jobs.some(row => row.state === "queued" || row.state === "running");
  const snapshot = JSON.stringify(jobs);
  if (snapshot === lastHistory && !wantedBatch) return;
  lastHistory = snapshot;
  recentJobs = jobs;
  const batches = new Map();
  for (const job of jobs) if (job.batch && !batches.has(job.batch)) batches.set(job.batch,job);
  const selected = wantedBatch || el("batch").value;
  el("batch").replaceChildren(new Option("최근 기록 전체 · 최대 60행",""),
    ...[...batches.values()].map(j=>new Option((j.memo || j.photoName || "사진 분석")+" · "+j.batch.slice(0,6),j.batch)));
  if (batches.has(selected)) { el("batch").value=selected; wantedBatch=""; }
  await loadBatch().catch(showHistoryError);
}
async function sync(historyToo = false) {
  try {
    const state = await api("status");
    pollWhileActive = state.backend === "local" ? 500 : 5000;
    canTest = state.canTest === true;
    el("worker").dataset.online = String(state.online === true);
    el("worker").textContent = state.online
      ? "연결됨"
      : state.seen
        ? "오프라인 · 마지막 연결 " +
          new Date(state.seen).toLocaleTimeString("ko-KR")
        : "연결 대기";
    el("target").textContent = state.target?.slice(0, 8) || "확인 대기";
    el("update").textContent = state.message || "4060 설치 대기";
    const selected = el("model").value;
    versions = state.versions || [];
    labels = state.labels || {};
    inventory = state.profiles || {};
    el("model").replaceChildren(
      ...(versions.length
        ? versions.map(option)
        : [new Option("4060 PC에서 모델을 준비하세요", "")]),
    );
    if (versions.includes(selected)) el("model").value = selected;
    else if (versions.some(sha => inventory[sha]?.length)) el("model").value=versions.find(sha => inventory[sha]?.length);
    compareOptions();
    if (!busy && !pending)
      el("help").textContent = !canTest
        ? "팀 시험 링크로 열면 사진을 분석할 수 있습니다."
        : !versions.length
          ? "4060에서 기준 사진 시험을 마치면 실행할 수 있습니다."
          : "같은 사진을 유지하고 모델을 바꿔 다시 실행할 수 있습니다.";
    if (historyToo) await listJobs().catch(showHistoryError);
  } catch (e) {
    el("worker").dataset.online = "false";
    el("worker").textContent = "상태 확인 대기";
    el("help").textContent = e.message;
  }
  enable();
}
async function encoded(file, maxSize = 1400) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.88);
}
el("trial").onsubmit = async (event) => {
  event.preventDefault();
  const clicked = performance.now();
  busy = true;
  for (const field of el("trial").querySelectorAll("input,select,.photo-row button")) field.disabled=true;
  el("cancel-pending").hidden=true;
  enable();
  try {
    pending ??= {batch:crypto.randomUUID(),start:clicked,sha:el("model").value, compare:legacy() ? el("compare").value || null : null,
      profiles:legacy() ? null : choices(), parallel:!legacy() && choices().length > 1 && el("parallel").checked,
      memo:el("memo").value, remaining:photos.map(p=>({file:p.file,truth:p.truth,id:crypto.randomUUID()}))};
    while (pending.remaining.length) {
      const p=pending.remaining[0];
      el("help").textContent="접수 중 · "+p.file.name;
      const image = await encoded(p.file);
      const thumbnail = await encoded(p.file, 80);
      const sending = performance.now();
      await api("submit",{id:p.id,batch:pending.batch,image,thumbnail,photoName:p.file.name.slice(0,200),
        truth:p.truth,sha:pending.sha,compare:pending.compare, profiles:pending.profiles,parallel:pending.parallel,memo:pending.memo});
      trialClocks.set(p.id, {start:pending.start, submitMs:Math.round(performance.now() - sending)});
      pending.remaining.shift();
    }
    wantedBatch=pending.batch;
    followJob=false;
    pending=null;
    el("help").textContent =
      "접수했습니다. 분석 결과에서 진행 상태를 확인하세요.";
    activeJobs=true;
    schedulePoll(pollWhileActive);
    await listJobs();
    el("results").scrollIntoView({block:"start"});
  } catch (e) {
    el("help").textContent = e.message + " 남은 사진을 다시 접수할 수 있습니다.";
  } finally {
    busy = false;
    if (pending) el("run").textContent="남은 사진 다시 접수";
    el("cancel-pending").hidden=!pending;
    for (const field of el("trial").querySelectorAll("input,select,.photo-row button")) field.disabled=Boolean(pending);
    enable();
  }
};
el("cancel-pending").onclick=()=>{
  pending=null; el("cancel-pending").hidden=true;
  for (const field of el("trial").querySelectorAll("input,select,.photo-row button")) field.disabled=false;
  el("help").textContent="남은 접수를 취소했습니다."; compareOptions(); enable();
};
let refreshing = false;
async function refresh() {
  saveTimes();
  if (refreshing) return;
  refreshing = true;
  try {
    await sync(true);
  } finally {
    refreshing = false;
  }
}
el("refresh").onclick = refresh;
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) { lastHistory = null; refresh(); }
});
let pollTimer;
function schedulePoll(delay) {
  clearTimeout(pollTimer);
  pollTimer = setTimeout(poll, delay);
}
async function poll() {
  if (!document.hidden) await refresh();
  schedulePoll(activeJobs ? pollWhileActive : 30000);
}
poll();

import "./tour.js";
