"use strict";
const $ = (id) => document.getElementById(id);
const path = "/api/tester/v1";
const labels = {
  D1: ["객체 검출", "YOLOS · 옷의 위치와 종류"],
  S1: ["수동 박스 누끼", "직접 그린 박스 → SAM Tiny"],
  S2: ["자동 박스 누끼", "YOLOS → SAM Tiny"],
  E1: ["속성 · FashionCLIP", "분류와 무늬 후보"],
  E2: ["속성 · Marqo", "분류와 재질 외관 후보"],
  P1: ["전체 흐름 · FashionCLIP", "검출 → 누끼 검수 → 속성"],
  P2: ["전체 흐름 · Marqo", "검출 → 누끼 검수 → 속성"],
  T1: ["AI 팀 모델", "의류 검출 · 누끼 · 속성 검수"],
};
const statusName = {
  queued: "대기 중",
  running: "분석 중",
  cancel_requested: "취소 처리 중",
  cancelled: "취소 완료",
  interrupted: "서버 중단",
  failed: "실패",
  review: "검수 중",
  completed: "저장 완료",
};
const busy = (s) => ["queued", "running", "cancel_requested"].includes(s);
let parentRun = null;
let caps,
  combo,
  photos = [],
  boxes = {},
  assetId,
  job,
  it,
  img,
  mask,
  drawBox,
  points = [],
  tool = "박스",
  start,
  held = false,
  dirty = false,
  lock = false,
  stream,
  poll,
  undos = [],
  redos = [],
  nonce;
const image = (src) =>
  new Promise((resolve, reject) => {
    const x = new Image();
    x.onload = () => resolve(x);
    x.onerror = reject;
    x.src = src;
  });
const canvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
function btn(label, fn) {
  const b = document.createElement("button");
  b.textContent = label;
  b.onclick = () => guard(fn);
  return b;
}
function note(s) {
  $("msg").textContent = s;
}
async function guard(fn) {
  try {
    await fn();
  } catch (e) {
    note(e.message || "요청에 실패했습니다.");
  }
}
async function request(route, body, signal) {
  const init =
    body === undefined
      ? {}
      : { method: "POST", headers: { "x-tester-request": "1" }, body };
  if (body !== undefined && !(body instanceof FormData)) {
    init.headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  init.signal = signal;
  const r = await fetch(path + route, init);
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw Error(
      typeof e.detail === "string" ? e.detail : "요청 실패 (" + r.status + ")",
    );
  }
  return r.json();
}
function stopCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $("video").srcObject = null;
  for (const id of ["video", "snap", "stopCam"]) $(id).hidden = true;
}
function page(name) {
  for (const id of ["home", "history", "input", "job"])
    $(id).hidden = id !== name;
  if (name !== "input") stopCamera();
}
function leave() {
  if (lock || busy(job?.state)) {
    note("실험을 마치거나 취소한 뒤 이동하세요.");
    return false;
  }
  if (dirty && !confirm("저장하지 않은 마스크 수정을 버릴까요?")) return false;
  dirty = false;
  sessionStorage.removeItem("draft");
  clearTimeout(poll);
  job = null;
  sessionStorage.removeItem("job");
  note("");
  return true;
}
function navLock(v) {
  lock = v;
  $("homeBtn").disabled = $("histBtn").disabled = v;
  $("run").disabled = v;
}
function selectCombo(c) {
  if (!leave()) return;
  combo = c;
  parentRun = null;
  photos = [];
  boxes = {};
  assetId = null;
  nonce = crypto.randomUUID();
  showInput();
}
function saveInput() {
  sessionStorage.setItem(
    "draft",
    JSON.stringify({ combo, photos, boxes, assetId, nonce, parentRun,
      groupsText: $("groups").value, threshold: $("threshold").value, parts: $("parts").checked }),
  );
}
function showInput() {
  saveInput();
  page("input");
  $("experimentName").textContent = labels[combo][0];
  $("experimentSettings").hidden = combo === "T1";
  $("cropPanel").hidden = !photos.length || !["S1", "E1", "E2"].includes(combo);
  photoList();
}
function photoList() {
  $("inputPhoto").hidden = !assetId || !$("cropPanel").hidden;
  if (assetId) $("inputPhoto").src = path + "/assets/" + assetId;
  $("photos").replaceChildren(
    ...photos.map((p, n) =>
      btn((p.id === assetId ? "✓ " : "") + "사진 " + (n + 1), async () => {
        assetId = p.id;
        showInput();
      }),
    ),
  );
  if (!$("cropPanel").hidden)
    guard(async () => {
      const id = assetId,
        x = await image(path + "/assets/" + id);
      if (id !== assetId) return;
      const c = $("boxCanvas");
      c.width = x.width;
      c.height = x.height;
      paintBox(c, x, boxes[id]);
    });
}
function paintBox(c, x, rect) {
  const g = c.getContext("2d");
  g.drawImage(x, 0, 0);
  if (rect) {
    g.strokeStyle = "#ffca48";
    g.lineWidth = Math.max(2, c.width / 200);
    g.strokeRect(rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1]);
  }
}
function xy(c, e) {
  const r = c.getBoundingClientRect();
  return [
    Math.max(
      0,
      Math.min(
        c.width - 1,
        Math.floor(((e.clientX - r.left) * c.width) / r.width),
      ),
    ),
    Math.max(
      0,
      Math.min(
        c.height - 1,
        Math.floor(((e.clientY - r.top) * c.height) / r.height),
      ),
    ),
  ];
}
function rectangle(a, b) {
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[0], b[0]) + 1,
    Math.max(a[1], b[1]) + 1,
  ];
}
$("boxCanvas").onpointerdown = (e) => {
  start = xy(e.target, e);
  e.target.setPointerCapture(e.pointerId);
};
$("boxCanvas").onpointerup = (e) => {
  if (start) {
    boxes[assetId] = rectangle(start, xy(e.target, e));
    start = null;
    showInput();
  }
};
let uploadController;
async function upload(files) {
  if (lock) return;
  if (photos.length + files.length > 10) throw Error("사진은 최대 10장입니다.");
  navLock(true);
  uploadController = new AbortController();
  $("cancelUpload").hidden = false;
  try {
    for (const f of files) {
      note("사진을 올리고 있습니다.");
      const data = new FormData();
      data.append("file", f);
      const p = await request("/assets", data, uploadController.signal);
      photos.push(p);
      assetId = p.id;
      showInput();
    }
    note("");
    showInput();
  } finally {
    uploadController = null;
    $("cancelUpload").hidden = true;
    navLock(false);
    $("files").value = "";
    $("capture").value = "";
  }
}
$("cancelUpload").onclick = () => uploadController?.abort();
$("capture").onchange = (e) => guard(() => upload([...e.target.files]));
$("files").onchange = (e) => guard(() => upload([...e.target.files]));
$("sample").onclick = () =>
  guard(async () => {
    const c = canvas(360, 400),
      g = c.getContext("2d");
    g.fillStyle = "#e9e5dd";
    g.fillRect(0, 0, 360, 400);
    g.fillStyle = "#406587";
    g.beginPath();
    [
      [115, 62],
      [150, 54],
      [175, 70],
      [210, 54],
      [248, 62],
      [312, 125],
      [270, 165],
      [245, 145],
      [245, 326],
      [110, 326],
      [110, 145],
      [82, 165],
      [42, 124],
    ].forEach(([x, y]) => g.lineTo(x, y));
    g.closePath();
    g.fill();
    await upload([
      new File([await new Promise((r) => c.toBlob(r))], "예제.png", {
        type: "image/png",
      }),
    ]);
  });
$("shoot").onclick = () =>
  guard(async () => {
    try {
      stopCamera();
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
        audio: false,
      });
      $("video").srcObject = stream;
      for (const id of ["video", "snap", "stopCam"]) $(id).hidden = false;
    } catch (e) {
      $("nativeCamera").hidden = false;
      throw Error(
        (e.name === "NotAllowedError"
          ? "카메라 권한을 허용하세요."
          : "카메라를 열 수 없습니다.") +
          " 앨범에서도 사진을 선택할 수 있습니다.",
      );
    }
  });
$("stopCam").onclick = stopCamera;
$("snap").onclick = () =>
  guard(async () => {
    const v = $("video");
    if (!v.videoWidth) return;
    const c = canvas(v.videoWidth, v.videoHeight);
    c.getContext("2d").drawImage(v, 0, 0);
    stopCamera();
    await upload([
      new File(
        [await new Promise((r) => c.toBlob(r, "image/jpeg"))],
        "촬영.jpg",
        { type: "image/jpeg" },
      ),
    ]);
  });
$("run").onclick = () =>
  guard(async () => {
    if (lock) return;
    if (!photos.length) throw Error("사진을 선택하세요.");
    if (combo === "S1" && photos.some((p) => !boxes[p.id]))
      throw Error("각 사진에 박스를 그리세요.");
    navLock(true);
    try {
      const { id } = await request("/experiments", {
        nonce,
        combo,
        assets: photos.map((p) => p.id),
        boxes,
        parts: $("parts").checked,
        threshold: Number($("threshold").value),
        groups: combo === "T1" ? caps.groups : JSON.parse($("groups").value),
        parent: parentRun,
      });
      sessionStorage.removeItem("draft");
      sessionStorage.setItem("job", id);
      await openJob(id);
    } finally {
      navLock(busy(job?.state));
    }
  });
function schedule(id, delay = 750) {
  clearTimeout(poll);
  poll = setTimeout(async () => {
    try {
      await openJob(id);
      note("");
    } catch (e) {
      note("연결을 기다립니다. 서버에 접수한 작업을 다시 확인합니다.");
      schedule(id, 1800);
    }
  }, delay);
}
async function openJob(id) {
  clearTimeout(poll);
  const j = await request("/experiments/" + id);
  job = j;
  sessionStorage.setItem("job", id);
  page("job");
  navLock(busy(j.state));
  $("jobName").textContent = labels[j.combo][0];
  $("jobState").textContent =
    (j.mode === "demo" ? "모의 실험 · " : "GPU · ") +
    statusName[j.state] +
    (j.team_sha ? " · 팀 코드 " + j.team_sha.slice(0, 8) : "") +
    (j.team_warnings?.length ? " · 일부 분석 실패 · " + j.team_warnings.join(" / ") : "") +
    (j.ahead != null ? " · 앞선 작업 " + j.ahead + "건" : "") +
    (j.error ? " · " + j.error : "") +
    (j.timings.length ? " · 최근 처리 " + j.timings.at(-1).seconds + "초" : "");
  $("review").hidden = j.state !== "review";
  const t = $("jobTools");
  t.replaceChildren();
  $("results").replaceChildren();
  if (busy(j.state)) {
    t.append(btn("취소", () => action("cancel")));
    schedule(id);
    return;
  }
  if (j.state === "review") {
    if (["P1", "P2", "E1", "E2"].includes(j.combo))
      t.append(
        btn("속성 분석", () => {
          if (dirty) throw Error("마스크를 먼저 저장하세요.");
          return action("classify");
        }),
      );
    t.append(
      btn("검수 결과 저장", () => {
        if (dirty) throw Error("마스크를 먼저 저장하세요.");
        return action("finalize");
      }),
    );
    if (!j.assets.includes(assetId)) assetId = j.assets[0];
    $("assetSelect").replaceChildren(
      ...j.assets.map((a, n) => new Option("사진 " + (n + 1), a)),
    );
    $("assetSelect").value = assetId;
    await selectItem(
      j.items.find((x) => x.id === it?.id && x.asset === assetId) ||
        j.items.find((x) => x.asset === assetId),
    );
  } else {
    if (j.state === "completed") {
      const a = document.createElement("a");
      a.href = path + "/experiments/" + id + "/export";
      a.textContent = "PNG·실험 기록 내려받기";
      t.append(a);
      t.append(
        btn(j.shared ? "팀 공유 해제" : "팀에 결과 공유", () => {
          if (
            j.shared ||
            confirm("팀원이 결과 PNG와 실험 기록을 내려받도록 공유할까요?")
          )
            return action("share", { shared: !j.shared });
        }),
      );
      const info = document.createElement("div");
      info.className = "panel";
      const title = document.createElement("h2");
      title.textContent = "검수 결과";
      info.append(title);
      const summary = document.createElement("p");
      summary.textContent =
        "소요 " +
        (j.finished - j.created).toFixed(1) +
        "초 · 수정 요청 " +
        j.edit_count +
        "회 · " +
        j.device;
      info.append(summary);
      for (const i of j.items.filter((x) => !x.excluded)) {
        const line = document.createElement("p");
        line.textContent =
          i.category +
          " · " +
          i.label +
          (i.mask_iou != null
            ? " · 자동본과 수정본 IoU " + i.mask_iou.toFixed(3)
            : "");
        info.append(line);
        const gallery = document.createElement("div");
        gallery.className = "resultGallery";
        for (const [view, caption] of [
          ["crop", "원본 박스"],
          ["auto", "자동 누끼"],
          ["mask", "검수 누끼"],
        ]) {
          if (view !== "crop" && !i[view]) continue;
          const fig = document.createElement("figure"),
            pic = document.createElement("img"),
            label = document.createElement("figcaption");
          pic.alt = i.category + " " + caption;
          pic.loading = "lazy";
          pic.src =
            path + "/experiments/" + id + "/preview/" + i.id + "?view=" + view;
          label.textContent = caption;
          fig.append(pic, label);
          gallery.append(fig);
        }
        info.append(gallery);
      }
      const comparison = await request("/experiments/" + id + "/comparison");
      if (comparison.length > 1) {
        const heading = document.createElement("h3");
        heading.textContent = "같은 입력의 완료 기록";
        info.append(heading);
        for (const row of comparison) {
          const p = document.createElement("p");
          p.textContent =
            row.combo +
            " · " +
            row.kept +
            "개 저장 · 총 " +
            row.elapsed +
            "초 · 수정 " +
            row.edits +
            "회";
          info.append(p);
        }
      }
      $("results").append(info);
    }
    const choice = document.createElement("select");
    choice.setAttribute("aria-label", "다시 실행할 조합");
    for (const key of caps.combos) choice.add(new Option(labels[key][0], key));
    if (caps.combos.includes(j.combo)) choice.value = j.combo;
    t.append(choice);
    t.append(
      btn("기록 삭제", async () => {
        if (confirm("실험 기록과 전용 사진을 삭제할까요?")) {
          await request("/experiments/" + id + "/delete", {});
          leave();
          $("histBtn").click();
        }
      }),
    );
    t.append(
      btn("같은 입력으로 다시 실행", () => {
        const old = job;
        if (!leave()) return;
        combo = choice.value;
        parentRun = old.id;
        photos = old.assets.map((id) => ({ id }));
        boxes = { ...old.boxes };
        assetId = old.assets[0];
        nonce = crypto.randomUUID();
        $("threshold").value = old.threshold;
        $("parts").checked = old.parts;
        $("groups").value = JSON.stringify(old.groups, null, 2);
        showInput();
      }),
    );
  }
}
let sending = false;
async function action(name, body = {}) {
  if (sending) return;
  const id = job.id;
  sending = true;
  navLock(true);
  $("review").inert = true;
  $("jobTools").inert = true;
  try {
    await request("/experiments/" + id + "/" + name, body);
    dirty = false;
    await openJob(id);
  } finally {
    sending = false;
    $("review").inert = false;
    $("jobTools").inert = false;
    navLock(busy(job?.state));
  }
}
let brushCount = 0,
  activeMs = 0,
  reviewStart = 0;
function elapsed() {
  return Math.round(
    activeMs + (reviewStart ? performance.now() - reviewStart : 0),
  );
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    activeMs = elapsed();
    reviewStart = 0;
  } else if (job?.state === "review") reviewStart = performance.now();
});
function editBody(extra) {
  if (!it) throw Error("의류를 선택하세요.");
  return {
    item: it.id,
    revision: it.revision,
    edit_version: it.edit_version,
    brush_count: brushCount,
    active_ms: Math.min(86400000, elapsed()),
    ...extra,
  };
}
function discard() {
  return !dirty || confirm("현재 마스크 수정을 버릴까요?");
}
$("assetSelect").onchange = () =>
  guard(async () => {
    if (!discard()) {
      $("assetSelect").value = assetId;
      return;
    }
    assetId = $("assetSelect").value;
    await selectItem(job.items.find((x) => x.asset === assetId));
  });
let version = 0;
async function selectItem(item) {
  brushCount = 0;
  activeMs = 0;
  reviewStart = document.hidden ? 0 : performance.now();
  const n = ++version;
  it = item;
  dirty = false;
  points = [...(it?.pending_points || it?.points || [])];
  undos = [];
  redos = [];
  drawBox = it?.box?.slice();
  const x = await image(path + "/assets/" + assetId);
  if (n !== version) return;
  img = x;
  mask = canvas(x.width, x.height);
  const src = it?.mask;
  if (src) {
    const m = await image("data:image/png;base64," + src);
    if (n !== version) return;
    mask.getContext("2d").drawImage(m, 0, 0);
  } else {
    mask.getContext("2d").fillStyle = "black";
    mask.getContext("2d").fillRect(0, 0, x.width, x.height);
  }
  const c = $("editor");
  c.width = x.width;
  c.height = x.height;
  fitEditor();
  const teamModel = job.combo === "T1";
  const masks = ["S1", "S2", "P1", "P2", "T1"].includes(job.combo);
  for (const id of ["segment", "undo", "redo", "saveMask", "radius"])
    $(id).hidden = !masks;
  $("segment").hidden = !masks || teamModel;
  for (const el of $("palette").children)
    el.hidden = (!masks && !["박스", "이동"].includes(el.textContent)) ||
      (teamModel && ["포함점", "제외점"].includes(el.textContent));
  $("saveBox").hidden = masks;
  chooseTool(teamModel && ["포함점", "제외점"].includes(tool) ? "지우개" :
    masks && tool !== "선택" ? tool : "박스");
  $("items").replaceChildren(
    ...job.items
      .filter((i) => i.asset === assetId)
      .map((i, k) => {
        const b = btn(
          (i.excluded ? "제외 · " : "") +
            (i.category || i.label) +
            " " +
            (k + 1),
          () => {
            if (discard()) return selectItem(i);
          },
        );
        b.classList.toggle("active", i.id === it?.id);
        return b;
      }),
  );
  $("inspector").hidden = !it;
  $("applyCandidate").hidden = !it?.candidate;
  if (it) {
    $("originalLabel").textContent = "검출 라벨 · " + it.label;
    if (it.team_prediction) {
      const pred = it.team_prediction;
      $("originalLabel").textContent = ["팀 모델 예측", pred.category, pred.subcategory,
        pred.pattern, pred.material].filter(Boolean).join(" · ");
    }
    $("category").value = it.category;
    $("quality").value = it.quality || "미검수";
    $("excluded").checked = it.excluded;
    $("tags").replaceChildren(
      ...Object.entries(it.tags).map(([k, v]) => {
        const p = document.createElement("p");
        p.textContent =
          k + " · " + v.map(([w, s]) => w + " " + s.toFixed(2)).join(" / ");
        return p;
      }),
    );
  }
  $("rejectCandidate").hidden = !it?.candidate;
  $("hits").replaceChildren();
  const embedding = ["E1", "E2", "P1", "P2"].includes(job.combo);
  $("similar").hidden = !it || !embedding;
  if (it?.search_review)
    $("hits").textContent = it.search_review.rank
      ? "검수한 관련 의류 순위 · " + it.search_review.rank
      : "검수 결과 · 관련 의류 없음";
  const ev = $("evaluation");
  ev.replaceChildren();
  if (it && embedding) {
    for (const [group, words] of Object.entries(job.groups)) {
      const label = document.createElement("label");
      label.textContent = group + " 정답";
      const select = document.createElement("select");
      select.add(new Option("미검수", ""));
      for (const word of [...words, "판정 불가"])
        select.add(new Option(word, word));
      select.value = it.evaluation?.[group] || "";
      select.onchange = () =>
        guard(async () => {
          if (dirty) throw Error("현재 수정을 먼저 저장하세요.");
          await action(
            "edit",
            editBody({
              evaluation: { ...it.evaluation, [group]: select.value },
            }),
          );
        });
      label.append(select);
      ev.append(label);
    }
  }
  render();
  preview();
  if (it?.candidate) {
    const m = await image("data:image/png;base64," + it.candidate);
    if (n === version) preview(m);
    note("새 마스크를 미리 봅니다. 적용하면 현재 마스크를 교체합니다.");
  }
}
function alpha(m) {
  const c = canvas(img.width, img.height),
    g = c.getContext("2d");
  g.drawImage(m, 0, 0);
  const p = g.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < p.data.length; i += 4) {
    p.data[i + 3] = p.data[i];
    p.data[i] = 95;
    p.data[i + 1] = 116;
    p.data[i + 2] = 236;
  }
  g.putImageData(p, 0, 0);
  return c;
}
let overlay;
function preview(candidate) {
  overlay = alpha(mask);
  const c = canvas(img.width, img.height),
    g = c.getContext("2d");
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(candidate ? alpha(candidate) : overlay, 0, 0);
  $("cutout").hidden = !it?.mask && !candidate && !dirty;
  if (!$("cutout").hidden) $("cutout").src = c.toDataURL();
  render();
}
function render() {
  if (!img) return;
  const c = $("editor"),
    g = c.getContext("2d");
  paintBox(c, img, drawBox);
  for (const other of job.items.filter(
    (x) => x.asset === assetId && x.id !== it?.id && !x.excluded,
  )) {
    const [x, y, r, b] = other.box;
    g.strokeStyle = "#8a93f0";
    g.lineWidth = Math.max(2, c.width / 220);
    g.strokeRect(x, y, r - x, b - y);
  }
  if (overlay) {
    g.globalAlpha = 0.34;
    g.drawImage(overlay, 0, 0);
    g.globalAlpha = 1;
  }
  for (const [x, y, k] of points) {
    g.fillStyle = k ? "#46e1ae" : "#ff684d";
    g.beginPath();
    g.arc(x, y, Math.max(3, c.width / 120), 0, 7);
    g.fill();
  }
}
function chooseTool(s) {
  tool = s;
  for (const b of $("palette").children)
    b.classList.toggle("active", b.textContent === s);
  $("editor").style.touchAction = s === "이동" ? "auto" : "none";
}
for (const s of ["박스", "포함점", "제외점", "복원", "지우개", "이동", "선택"])
  $("palette").append(btn(s, () => chooseTool(s)));
chooseTool("박스");
const editor = $("editor");
function fitEditor() {
  const pane = editor.parentElement;
  if (!pane.clientWidth || !editor.height) return;
  const fit = Math.min(
    pane.clientWidth,
    (window.innerHeight * 0.48 * editor.width) / editor.height,
  );
  editor.style.width = Math.round(fit * Number($("zoom").value)) + "px";
}
$("zoom").oninput = fitEditor;
new ResizeObserver(fitEditor).observe(editor.parentElement);
function brush(p) {
  const g = mask.getContext("2d"),
    r = (Number($("radius").value) * editor.width) / editor.clientWidth;
  g.fillStyle = g.strokeStyle = tool === "복원" ? "white" : "black";
  g.lineWidth = 2 * r;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(...start);
  g.lineTo(...p);
  g.stroke();
  g.beginPath();
  g.arc(...p, r, 0, 7);
  g.fill();
  const og = overlay.getContext("2d");
  og.globalCompositeOperation =
    tool === "복원" ? "source-over" : "destination-out";
  og.fillStyle = og.strokeStyle = "rgb(95,116,236)";
  og.lineWidth = 2 * r;
  og.lineCap = "round";
  og.beginPath();
  og.moveTo(...start);
  og.lineTo(...p);
  og.stroke();
  og.beginPath();
  og.arc(...p, r, 0, 7);
  og.fill();
  og.globalCompositeOperation = "source-over";
  start = p;
  dirty = true;
  render();
}
editor.onpointerdown = (e) => {
  if (!img || tool === "이동") return;
  if (tool === "선택") {
    const [x, y] = xy(editor, e);
    const rows = job.items.filter(
      (i) =>
        i.asset === assetId &&
        i.box[0] <= x &&
        x < i.box[2] &&
        i.box[1] <= y &&
        y < i.box[3],
    );
    rows.sort(
      (a, b) =>
        (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) -
        (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]),
    );
    if (rows.length && discard()) guard(() => selectItem(rows[0]));
    return;
  }
  editor.setPointerCapture(e.pointerId);
  held = true;
  start = xy(editor, e);
  if (tool === "포함점" || tool === "제외점") {
    points.push([...start, tool === "포함점" ? 1 : 0]);
    dirty = true;
    render();
  }
  if (tool === "복원" || tool === "지우개") {
    brushCount++;
    undos.push(mask.toDataURL());
    if (undos.length > 12) undos.shift();
    redos = [];
    brush(start);
  }
};
editor.onpointermove = (e) => {
  if (!held) return;
  const p = xy(editor, e);
  if (tool === "박스") {
    drawBox = rectangle(start, p);
    dirty = true;
    render();
  } else if (tool === "복원" || tool === "지우개") brush(p);
};
editor.onpointerup = editor.onpointercancel = () => {
  if (held && (tool === "복원" || tool === "지우개")) preview();
  held = false;
};
async function undo(a, b) {
  if (!a.length) return;
  b.push(mask.toDataURL());
  mask.getContext("2d").drawImage(await image(a.pop()), 0, 0);
  dirty = true;
  preview();
}
$("undo").onclick = () => guard(() => undo(undos, redos));
$("redo").onclick = () => guard(() => undo(redos, undos));
$("saveBox").onclick = () =>
  guard(() => action("edit", editBody({ box: drawBox })));
$("saveMask").onclick = () =>
  guard(() =>
    action(
      "edit",
      editBody({ mask: mask.toDataURL().split(",")[1], box: drawBox }),
    ),
  );
$("applyCandidate").onclick = () =>
  guard(() => action("edit", editBody({ accept_candidate: true })));
$("segment").onclick = () =>
  guard(async () => {
    if (undos.length && dirty) throw Error("브러시 수정을 먼저 저장하세요.");
    await action("refine", editBody({ box: drawBox, points }));
  });
$("rejectCandidate").onclick = () =>
  guard(() => action("edit", editBody({ discard_candidate: true })));
$("quality").onchange = () =>
  guard(() => {
    if (dirty) throw Error("마스크를 먼저 저장하세요.");
    return action("edit", editBody({ quality: $("quality").value }));
  });
$("nextItem").onclick = () =>
  guard(async () => {
    if (!discard()) return;
    const list = job.items;
    if (!list.length) return;
    const next =
      list[(list.findIndex((x) => x.id === it?.id) + 1) % list.length];
    assetId = next.asset;
    $("assetSelect").value = assetId;
    await selectItem(next);
  });
$("similar").onclick = () =>
  guard(async () => {
    const rows = await request("/experiments/" + job.id + "/similar/" + it.id);
    const list = $("hits");
    list.replaceChildren();
    if (!rows.length)
      list.textContent =
        job.mode === "demo"
          ? "모의 모드는 검색 벡터를 만들지 않습니다."
          : "같은 모델로 저장한 비교 의류가 없습니다.";
    for (const row of rows) {
      const pic = document.createElement("img");
      pic.className = "resultThumb";
      pic.src = path + "/experiments/" + row.id + "/preview/" + row.item;
      pic.alt = row.label;
      const p = document.createElement("p");
      p.textContent = row.label + " · " + row.score.toFixed(3);
      list.append(
        pic,
        p,
        btn("관련 의류로 기록", () =>
          action("edit", editBody({ relevant: row.item })),
        ),
      );
    }
    if (rows.length) {
      list.append(
        btn("관련 의류 없음", () =>
          action("edit", editBody({ relevant: null })),
        ),
      );
    }
  });
$("addItem").onclick = () =>
  guard(() => {
    if (!drawBox) throw Error("먼저 박스를 그리세요.");
    return action("add", { asset: assetId, box: drawBox });
  });
for (const id of ["category", "excluded"])
  $(id).onchange = () =>
    guard(async () => {
      const extra = {
        category: $("category").value,
        excluded: $("excluded").checked,
      };
      if (dirty) {
        if (undos.length) extra.mask = mask.toDataURL().split(",")[1];
        if (drawBox) extra.box = drawBox;
        if (points.length && !undos.length)
          throw Error("점 수정을 먼저 재분할하세요.");
      }
      await action("edit", editBody(extra));
    });
$("homeBtn").onclick = () => {
  if (leave()) page("home");
};
$("histBtn").onclick = () =>
  guard(async () => {
    if (!leave()) return;
    page("history");
    const rows = await request("/experiments");
    $("records").replaceChildren(
      ...rows.map((r) =>
        btn(
          labels[r.combo][0] +
            " · " +
            statusName[r.state] +
            " · " +
            new Date(r.created * 1000).toLocaleString(),
          () => openJob(r.id),
        ),
      ),
    );
    if (!rows.length) $("records").textContent = "아직 저장된 실험이 없습니다.";
    const team = await request("/shared");
    $("shared").replaceChildren(
      ...team.map((row) => {
        const a = document.createElement("a");
        a.href = path + "/experiments/" + row.id + "/export";
        a.textContent =
          labels[row.combo][0] +
          " · " +
          new Date(row.created * 1000).toLocaleString() +
          " · 결과 받기";
        return a;
      }),
    );
    if (!team.length) $("shared").textContent = "공유된 실험이 없습니다.";
  });
window.onbeforeunload = (e) => {
  if (lock || dirty) {
    e.preventDefault();
    e.returnValue = "";
  }
};
history.pushState({ tester: true }, "", "#tester");
window.onpopstate = () => {
  history.pushState({ tester: true }, "", "#tester");
  if (leave()) page("home");
};
function theme() {
  const v = $("theme").value;
  localStorage.setItem("theme", v);
  document.documentElement.dataset.theme =
    v === "auto"
      ? matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light"
      : v;
}
$("theme").value = localStorage.getItem("theme") || "auto";
$("theme").onchange = theme;
theme();
guard(async () => {
  caps = await request("/capabilities");
  $("mode").textContent = caps.mode === "demo" ? "모의 추론" : "GPU 추론";
  $("groups").value = JSON.stringify(caps.groups, null, 2);
  const sets = { "기본 목록": caps.groups, ...caps.candidate_sets };
  const picker = $("candidateSet");
  for (const name of Object.keys(sets)) picker.add(new Option(name, name));
  picker.onchange = () => {
    if (picker.value) $("groups").value = JSON.stringify(sets[picker.value], null, 2);
    picker.value = "";
    saveInput();
  };
  for (const id of ["groups", "threshold", "parts"]) $(id).oninput = saveInput;
  for (const [id, [name, desc]] of Object.entries(labels)) {
    if (!caps.combos.includes(id)) continue;
    const b = btn("", () => selectCombo(id));
    b.className = "card";
    const strong = document.createElement("strong"),
      small = document.createElement("small");
    strong.textContent = name;
    small.textContent = id + " · " + desc + (id === "T1" ? " · " + caps.team_sha.slice(0, 8) : "");
    b.append(strong, small);
    $("cards").append(b);
  }
  const saved = sessionStorage.getItem("job");
  const rows = await request("/experiments");
  const active = rows.find((r) => busy(r.state));
  if (active || rows.some((r) => r.id === saved))
    await openJob(active?.id || saved);
  else {
    const draft = JSON.parse(sessionStorage.getItem("draft") || "null");
    if (draft && caps.combos.includes(draft.combo)) {
      ({ combo, photos, boxes, assetId, nonce, parentRun } = draft);
      if (typeof draft.groupsText === "string") $("groups").value = draft.groupsText;
      if (draft.threshold !== undefined) $("threshold").value = draft.threshold;
      if (draft.parts !== undefined) $("parts").checked = draft.parts;
      showInput();
    }
  }
});
