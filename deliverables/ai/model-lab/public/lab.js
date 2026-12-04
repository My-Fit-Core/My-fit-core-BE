const el = (id) => document.getElementById(id);
const invite = new URLSearchParams(location.hash.slice(1)).get("invite");
if (invite) {
  localStorage.setItem("lab.invite", invite);
  history.replaceState(null, "", location.pathname);
}
const token = localStorage.getItem("lab.invite");
let browserKey = localStorage.getItem("lab.browser");
if (token && !browserKey) {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  browserKey = Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
  localStorage.setItem("lab.browser", browserKey);
}
let photoUrl,
  busy = false,
  versions = [], labels = {};
async function api(action, data) {
  const response = await fetch("/api/lab?action=" + action, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token, "X-Lab-Browser": browserKey } : {}),
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
    cache: "no-store",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error || "서버에 연결할 수 없습니다.");
  }
  return response.json();
}
function enable() {
  el("run").disabled =
    busy ||
    !token ||
    !el("photo").files.length ||
    !versions.includes(el("model").value);
}
el("photo").onchange = () => {
  if (photoUrl) URL.revokeObjectURL(photoUrl);
  const file = el("photo").files[0];
  el("preview").hidden = !file;
  if (file) {
    photoUrl = URL.createObjectURL(file);
    el("preview").src = photoUrl;
  }
  el("pick").textContent = file ? file.name : "옷 사진 선택";
  enable();
};
function option(sha) {
  return new Option((labels[sha] ? labels[sha] + " · " : "") + sha.slice(0, 12), sha);
}
function compareOptions() {
  const previous = el("compare").value;
  el("compare").replaceChildren(new Option("한 조합만 실행", ""),
    ...versions.filter(v => v !== el("model").value).map(option));
  if (previous && versions.includes(previous) && previous !== el("model").value) el("compare").value = previous;
  el("run").textContent = el("compare").value ? "같은 사진으로 두 조합 실행" : "분석 실행";
}
el("model").onchange = () => { compareOptions(); enable(); };
el("compare").onchange = compareOptions;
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
async function listJobs() {
  if (!token) return;
  const jobs = await api("history");
  const snapshot = JSON.stringify(jobs);
  if (snapshot === lastHistory) return;
  lastHistory = snapshot;
  el("history").replaceChildren();
  if (!jobs.length) el("history").textContent = "저장한 시험이 없습니다.";
  for (const j of jobs) {
    const row = add(el("history"), "article", "");
    add(row, "strong", (j.memo || "사진 분석") + " · " + states[j.state]);
    if (j.pair) add(row, "p", "비교 " + j.pair.slice(0,8) + " · " + (j.side === "A" ? "A 기준" : "B 후보"));
    if (j.label) add(row, "p", j.label);
    add(
      row,
      "p",
      new Date(j.created).toLocaleString("ko-KR") +
        " · 요청 " +
        j.sha.slice(0, 8) +
        (j.actual ? " · 실행 " + j.actual.slice(0, 8) : ""),
    );
    add(row, "small", "작업 " + j.id);
    if (j.error) add(row, "p", j.error);
    if (j.state !== "done") continue;
    const button = add(row, "button", "결과 보기");
    button.className = "minor";
    button.onclick = async () => {
      button.disabled = true;
      try {
        const result = await api("result&id=" + j.id);
        if (result.model) add(row,"p","실행 조합 · " + result.model);
        add(row, "p", "처리 시간 " + result.seconds + "초 · " + result.device);
        if (result.peak_vram_bytes)
          add(
            row,
            "small",
            "최대 GPU 메모리 " +
              (result.peak_vram_bytes / 2 ** 30).toFixed(2) +
              " GiB",
          );
        for (const warning of result.warnings || []) add(row, "p", warning);
        for (const item of [
          { image: result.original, category: "원본" },
          ...result.items,
        ]) {
          add(row, "p", item.category);
          const img = add(row, "img", "");
          img.src = item.image;
          img.alt = item.category;
          if (item.prediction)
            add(row, "pre", JSON.stringify(item.prediction, null, 2));
        }
        button.remove();
      } catch (e) {
        button.textContent = e.message;
        button.disabled = false;
      }
    };
  }
}
async function sync(historyToo = false) {
  try {
    const state = await api("status");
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
    el("model").replaceChildren(
      ...(versions.length
        ? versions.map(option)
        : [new Option("4060 PC에서 모델을 준비하세요", "")]),
    );
    if (versions.includes(selected)) el("model").value = selected;
    compareOptions();
    if (!busy)
      el("help").textContent = !token
        ? "팀 시험 링크로 열면 사진을 분석할 수 있습니다."
        : !versions.length
          ? "4060에서 기준 사진 시험을 마치면 실행할 수 있습니다."
          : "같은 사진을 유지하고 모델을 바꿔 다시 실행할 수 있습니다.";
    if (historyToo) await listJobs();
  } catch (e) {
    el("worker").textContent = "상태 확인 대기";
    el("help").textContent = e.message;
  }
  enable();
}
async function encoded(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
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
  busy = true;
  enable();
  try {
    const image = await encoded(el("photo").files[0]);
    await api("submit", {
      id: crypto.randomUUID(),
      image,
      sha: el("model").value,
      compare: el("compare").value || null,
      memo: el("memo").value,
    });
    el("help").textContent =
      "작업을 등록했습니다. 아래 시험 기록에서 상태를 확인하세요.";
    await listJobs();
  } catch (e) {
    el("help").textContent = e.message;
  } finally {
    busy = false;
    enable();
  }
};
el("refresh").onclick = () => sync(true);
sync(true);
setInterval(() => {
  if (!document.hidden) sync(true);
}, 30000);
