import base64
import hashlib
import platform
from importlib.metadata import version
import io
import json
import multiprocessing
import os
import secrets
import sqlite3
import threading
import time
import uuid
import zipfile
from contextlib import asynccontextmanager, contextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from PIL import Image, ImageOps, ImageChops
import team_model
from models import CANDIDATE_SETS, Engine, LABELS, MODELS, REVISIONS, decode_mask, png

ROOT = Path(__file__).resolve().parent
MODE = os.getenv("TESTER_MODE", "demo")
DATA = Path(os.getenv("TESTER_DATA", ROOT / "data" / MODE))
TEAM = os.getenv("TESTER_AUTH", "local") == "tailscale"
DEVICE = "모의 추론"
if MODE == "cuda":
    import torch

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA 장치와 드라이버를 확인하세요.")
    DEVICE = torch.cuda.get_device_name(0)
if MODE not in {"demo", "cuda"}:
    raise RuntimeError("TESTER_MODE 설정을 확인하세요.")
DATA.mkdir(parents=True, exist_ok=True)
TESTER_BUILD = hashlib.sha256(
    b"".join(
        (ROOT / name).read_bytes()
        for name in (
            "app.py",
            "models.py",
            "team_model.py",
            "web/main.js",
            "web/index.html",
            "web/style.css",
        )
    )
).hexdigest()
engine = Engine(MODE)
COMBOS = {"D1", "S1", "S2", "E1", "E2", "P1", "P2"}
BUSY = {"queued", "running", "cancel_requested"}
api = "/api/tester/v1"


@contextmanager
def db(write=False):
    conn = sqlite3.connect(DATA / "tester.sqlite", timeout=15)
    conn.row_factory = sqlite3.Row
    try:
        if write:
            conn.execute("BEGIN IMMEDIATE")
        yield conn
        conn.commit()
    finally:
        conn.close()


def read_job(c, key, owner=None):
    row = c.execute("SELECT * FROM jobs WHERE id=?", (key,)).fetchone()
    if not row or (owner is not None and row["owner"] != owner):
        raise HTTPException(404, "실험을 찾을 수 없습니다.")
    return json.loads(row["body"])


def save(c, j):
    c.execute(
        "UPDATE jobs SET state=?,body=? WHERE id=?",
        (j["state"], json.dumps(j), j["id"]),
    )


def shape_box(box, size):
    w, h = size
    if (
        not isinstance(box, list)
        or len(box) != 4
        or not all(type(v) is int for v in box)
        or not (0 <= box[0] < box[2] <= w and 0 <= box[1] < box[3] <= h)
    ):
        raise HTTPException(422, "사진 안에 박스를 그리세요.")
    return box


def item_for(asset, label, box, score=None):
    return dict(
        id=uuid.uuid4().hex,
        asset=asset,
        label=label,
        category="",
        box=box,
        score=score,
        detected_box=box.copy() if score is not None or label == "예제 의류" else None,
        edit_version=0,
        points=[],
        auto=None,
        mask=None,
        candidate=None,
        tags={},
        vector=[],
        revision=0,
        excluded=False,
    )


def image_for(asset):
    with Image.open(DATA / (asset + ".png")) as img:
        return img.convert("RGB")


def measured(j, stage, call, *args):
    start = time.perf_counter()
    value = call(*args)
    j.setdefault("stages", []).append(
        dict(stage=stage, seconds=round(time.perf_counter() - start, 4))
    )
    return value


def box_iou(a, b):
    w = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    h = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    area = lambda r: (r[2] - r[0]) * (r[3] - r[1])
    return w * h / (area(a) + area(b) - w * h)


def run_stage(j):
    op = j["operation"]
    combo = j["combo"]
    if op == "initial":
        for asset in j["assets"][j.get("position", 0) : j.get("position", 0) + 1]:
            img = image_for(asset)
            if combo == "T1":
                run_team_photo(j, asset)
                continue
            if combo in {"D1", "S2", "P1", "P2"}:
                rows = measured(
                    j, "detect", engine.detect, img, j["threshold"], j["parts"]
                )
            else:
                rows = [("직접 선택", j["boxes"].get(asset, [0, 0, *img.size]), None)]
            for label, box, score in rows:
                check_cancel(j)
                it = item_for(asset, label, box, score)
                j["items"].append(it)
                if combo in {"S1", "S2", "P1", "P2"}:
                    it["auto"] = it["mask"] = png(
                        measured(j, "segment", engine.segment, img, box, [], asset)
                    )
                elif combo in {"E1", "E2"}:
                    classify(j, it, img)
        j["position"] = j.get("position", 0) + 1
    elif op == "refine":
        it = next(i for i in j["items"] if i["id"] == j["target"])
        it["candidate"] = png(
            engine.segment(
                image_for(it["asset"]),
                it["pending_box"],
                it["pending_points"],
                it["asset"],
            )
        )
    else:
        for it in j["items"]:
            check_cancel(j)
            if not it["excluded"]:
                classify(j, it, image_for(it["asset"]))


def run_team_photo(j, asset):
    # 이전 조합이 적재한 모델의 VRAM을 별도 팀 프로세스에 돌려준다.
    global engine
    if engine.loaded:
        import gc

        engine = Engine(MODE)
        gc.collect()
        torch.cuda.empty_cache()
    result = measured(j, "team_analysis", team_model.run_registered, j["team_sha"],
                      DATA / (asset + ".png"), lambda: check_cancel(j))
    j["models"]["team"] = result["model"]
    j["peak_vram_bytes"] = max(j.get("peak_vram_bytes", 0), result["peak"])
    if result["errors"]:
        j.setdefault("team_warnings", []).extend(result["errors"])
    for row in result["items"]:
        pred = row["prediction"]
        item = item_for(asset, pred.get("subcategory") or pred["category"], row["box"])
        item.update(category=row["category"], detected_box=row["box"].copy(),
                    auto=row["mask"], mask=row["mask"], team_prediction=pred)
        j["items"].append(item)


def classify(j, it, img):
    mask = decode_mask(it["mask"], img.size) if it["mask"] else None
    it["tags"], it["vector"] = measured(
        j,
        "embed",
        engine.tags,
        img,
        (mask.getbbox() or it["box"]) if mask is not None else it["box"],
        mask,
        "marqo" if j["combo"] in {"E2", "P2"} else "fashion",
        j["groups"],
    )
    it["tag_revision"] = it["revision"]
    it.pop("search_review", None)


def check_cancel(j):
    with db() as c:
        if (
            c.execute("SELECT state FROM jobs WHERE id=?", (j["id"],)).fetchone()[0]
            == "cancel_requested"
        ):
            raise RuntimeError("취소를 요청했습니다.")


def worker(stop):
    while not stop.is_set():
        with db(True) as c:
            row = c.execute(
                "SELECT body FROM jobs WHERE state='queued' ORDER BY queued LIMIT 1"
            ).fetchone()
            if row:
                j = json.loads(row[0])
                j["state"] = "running"
                save(c, j)
        if not row:
            stop.wait(0.2)
            continue
        start = time.time()
        try:
            engine.used = set()
            engine.loads = []
            if MODE == "cuda":
                torch.cuda.reset_peak_memory_stats()
            run_stage(j)
            if MODE == "cuda":
                j["peak_vram_bytes"] = max(
                    j.get("peak_vram_bytes", 0), torch.cuda.max_memory_allocated()
                )
            j["state"] = "review"
            j.setdefault("model_loads", []).extend(engine.loads)
            j["models"].update({k: engine.revisions[k] for k in engine.used})
        except Exception as exc:
            j["state"] = "failed"
            j["error"] = str(exc)[:600]
        with db(True) as c:
            prev = read_job(c, j["id"])
            if prev["state"] == "cancel_requested":
                j = prev
                j["state"] = "cancelled"
            j["timings"].append(
                dict(
                    stage=j["operation"],
                    wait=round(start - j["queued"], 3),
                    seconds=round(time.time() - start, 3),
                )
            )
            if (
                j["state"] == "review"
                and j["operation"] == "initial"
                and j["position"] < len(j["assets"])
            ):
                enqueue(c, j, "initial")
            save(c, j)


def supervise(stop):
    ctx = multiprocessing.get_context("spawn")
    while not stop.is_set():
        done = ctx.Event()
        child = ctx.Process(target=worker, args=(done,), daemon=True)
        child.start()
        while child.is_alive() and not stop.wait(0.3):
            pass
        done.set()
        child.join(2)
        if child.is_alive():
            child.terminate()
            child.join()
        with db(True) as c:
            for row in c.execute(
                "SELECT body FROM jobs WHERE state IN ('running','cancel_requested')"
            ).fetchall():
                j = json.loads(row[0])
                j["state"] = "interrupted"
                save(c, j)


@asynccontextmanager
async def lifespan(app):
    with db() as c:
        c.execute("PRAGMA journal_mode=WAL")
        c.executescript("""CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,owner TEXT,hash TEXT,width INTEGER,height INTEGER);
        CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,owner TEXT,state TEXT,queued REAL,body TEXT,nonce TEXT,UNIQUE(owner,nonce));""")
        for row in c.execute(
            "SELECT body FROM jobs WHERE state IN ('running','cancel_requested')"
        ).fetchall():
            j = json.loads(row[0])
            j["state"] = "interrupted"
            save(c, j)
    stop = threading.Event()
    thread = threading.Thread(target=supervise, args=(stop,), daemon=True)
    thread.start()
    yield
    stop.set()
    thread.join(5)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None)


@app.middleware("http")
async def identity(req: Request, call_next):
    if req.method not in {"GET", "HEAD"} and req.headers.get("x-tester-request") != "1":
        return JSONResponse({"detail": "요청 출처를 확인하세요."}, 403)
    user = (
        req.headers.get("tailscale-user-login", "")
        if TEAM
        else req.cookies.get("tester_session", "")
    )
    if TEAM and not user:
        return JSONResponse({"detail": "Tailscale 로그인이 필요합니다."}, 401)
    new = not user
    req.state.owner = user or secrets.token_urlsafe(32)
    res = await call_next(req)
    if new:
        res.set_cookie(
            "tester_session", req.state.owner, httponly=True, samesite="strict"
        )
    res.headers["Cache-Control"] = "no-store"
    return res


def active_team_sha():
    return team_model.active_sha() if MODE == "cuda" else None


@app.get(api + "/capabilities")
def capabilities():
    sha = active_team_sha()
    return dict(
        mode=MODE,
        combos=sorted(COMBOS | ({"T1"} if sha else set())),
        team_sha=sha,
        groups=LABELS,
        candidate_sets=CANDIDATE_SETS,
        models=MODELS,
        revisions=REVISIONS,
        device=DEVICE,
    )


@app.post(api + "/assets")
async def upload(req: Request, file: UploadFile):
    raw = await file.read(15 * 1024 * 1024 + 1)
    if len(raw) > 15 * 1024 * 1024:
        raise HTTPException(413, "사진은 15MB까지 지원합니다.")
    try:
        with Image.open(io.BytesIO(raw)) as src:
            if (
                src.format not in {"JPEG", "PNG", "WEBP"}
                or src.width * src.height > 24000000
            ):
                raise ValueError()
            corrected = ImageOps.exif_transpose(src).convert("RGBA")
            img = Image.new("RGB", corrected.size, "white")
            img.paste(corrected, mask=corrected.getchannel("A"))
    except (ValueError, OSError, Image.DecompressionBombError):
        raise HTTPException(422, "JPEG·PNG·WebP 24MP 이하의 사진을 선택하세요.")
    key = uuid.uuid4().hex
    img.info.clear()
    img.save(DATA / (key + ".png"))
    with db(True) as c:
        c.execute(
            "INSERT INTO assets VALUES(?,?,?,?,?)",
            (key, req.state.owner, hashlib.sha256(raw).hexdigest(), *img.size),
        )
    return dict(id=key, width=img.width, height=img.height)


@app.get(api + "/assets/{key}")
def asset(req: Request, key: str):
    with db() as c:
        if not c.execute(
            "SELECT id FROM assets WHERE owner=? AND id=?", (req.state.owner, key)
        ).fetchone():
            raise HTTPException(404)
    return FileResponse(DATA / (key + ".png"))


def enqueue(c, j, op):
    other = c.execute(
        "SELECT id FROM jobs WHERE owner=? AND state IN ('running','queued','cancel_requested') AND id<>?",
        (j["owner"], j["id"]),
    ).fetchone()
    if other:
        raise HTTPException(409, "진행 중인 작업을 먼저 확인하세요.")
    j.update(state="queued", operation=op, queued=time.time(), error="")
    c.execute("UPDATE jobs SET queued=? WHERE id=?", (j["queued"], j["id"]))
    save(c, j)


@app.post(api + "/experiments")
def create(req: Request, body: dict):
    combo = body.get("combo")
    assets = body.get("assets", [])
    boxes = body.get("boxes", {})
    nonce = body.get("nonce")
    if (
        not isinstance(combo, str)
        or combo not in COMBOS | {"T1"}
        or not isinstance(boxes, dict)
        or not isinstance(assets, list)
        or not all(isinstance(a, str) for a in assets)
        or not 1 <= len(assets) <= 10
        or not isinstance(nonce, str)
        or not nonce
    ):
        raise HTTPException(422, "조합과 사진을 선택하세요.")
    threshold = body.get("threshold", 0.5)
    if (
        type(threshold) not in (float, int)
        or not 0 <= threshold <= 1
        or len(set(assets)) != len(assets)
    ):
        raise HTTPException(422, "사진 목록과 검출 임계값을 확인하세요.")
    owner = req.state.owner
    with db(True) as c:
        old = c.execute(
            "SELECT id FROM jobs WHERE owner=? AND nonce=?", (owner, nonce)
        ).fetchone()
        if old:
            return {"id": old[0]}
        team_sha = None
        if combo == "T1":
            team_sha = active_team_sha()
            if not team_sha:
                raise HTTPException(409, "GPU 사진 시험을 통과한 팀 모델이 필요합니다.")
        parent = body.get("parent")
        if parent:
            baseline = read_job(c, parent, owner)
            gallery = baseline.get("gallery")
        else:
            gallery = None
        if gallery is None:
            gallery = [
                row[0]
                for row in c.execute(
                    "SELECT id FROM jobs WHERE state='completed' AND (owner=? OR json_extract(body,'$.shared')=1)",
                    (owner,),
                )
            ]
        hashes = {}
        sizes = {}
        for a in assets:
            row = c.execute(
                "SELECT * FROM assets WHERE owner=? AND id=?", (owner, a)
            ).fetchone()
            if not row:
                raise HTTPException(404)
            hashes[a] = row["hash"]
            sizes[a] = [row["width"], row["height"]]
            if combo == "S1" or a in boxes:
                shape_box(boxes.get(a, []), (row["width"], row["height"]))
        groups = body.get("groups", LABELS)
        if (
            not isinstance(groups, dict)
            or not 1 <= len(groups) <= 8
            or not all(
                isinstance(v, list)
                and 1 <= len(v) <= 50
                and all(isinstance(w, str) and 0 < len(w) <= 100 for w in v)
                for v in groups.values()
            )
        ):
            raise HTTPException(422, "후보 문구를 확인하세요.")
        key = uuid.uuid4().hex
        j = dict(
            id=key,
            owner=owner,
            device=DEVICE,
            shared=False,
            schema=1,
            runtime={
                "python": platform.python_version(),
                "pillow": version("pillow"),
                **(
                    {
                        k: version(k)
                        for k in ("torch", "transformers", "open_clip_torch")
                    }
                    if MODE == "cuda"
                    else {}
                ),
            },
            build=TESTER_BUILD,
            prompt_version="garment-v1",
            parent=parent,
            gallery=gallery,
            dtype="float32" if MODE == "cuda" else None,
            sizes=sizes,
            mode=MODE,
            combo=combo,
            assets=assets,
            hashes=hashes,
            boxes=boxes,
            threshold=threshold,
            parts=bool(body.get("parts")),
            groups=groups,
            items=[],
            timings=[],
            models={},
            team_sha=team_sha,
            created=time.time(),
            edit_count=0,
        )
        c.execute(
            "INSERT INTO jobs VALUES(?,?,?,?,?,?)",
            (key, owner, "draft", 0, "{}", nonce),
        )
        enqueue(c, j, "initial")
    return {"id": key}


@app.get(api + "/experiments")
def history(req: Request):
    with db() as c:
        return [
            dict(
                id=j["id"],
                combo=j["combo"],
                state=j["state"],
                created=j["created"],
                mode=j["mode"],
            )
            for row in c.execute(
                "SELECT body FROM jobs WHERE owner=? ORDER BY rowid DESC LIMIT 100",
                (req.state.owner,),
            )
            for j in [json.loads(row[0])]
        ]


@app.get(api + "/experiments/{key}")
def detail(req: Request, key: str):
    with db() as c:
        j = read_job(c, key, req.state.owner)
    if j["state"] == "queued":
        with db() as c:
            j["ahead"] = c.execute(
                "SELECT count(*) FROM jobs WHERE id<>? AND (state IN ('running','cancel_requested') OR (state='queued' AND queued<?))",
                (key, j["queued"]),
            ).fetchone()[0]
    j.pop("owner")
    for it in j["items"]:
        it.pop("vector", None)
    return j


@app.post(api + "/experiments/{key}/{action}")
def act(req: Request, key: str, action: str, b: dict):
    with db(True) as c:
        j = read_job(c, key, req.state.owner)
        if action == "delete" and j["state"] not in BUSY:
            c.execute("DELETE FROM jobs WHERE id=?", (key,))
            for asset in j["assets"]:
                referenced = c.execute(
                    "SELECT 1 FROM jobs,json_each(body,'$.assets') a WHERE a.value=? LIMIT 1",
                    (asset,),
                ).fetchone()
                if not referenced:
                    c.execute("DELETE FROM assets WHERE id=?", (asset,))
                    (DATA / (asset + ".png")).unlink(missing_ok=True)
            return {"deleted": True}
        if action == "share" and j["state"] == "completed":
            j["shared"] = b.get("shared") is True
        elif action == "finalize" and j["state"] == "completed":
            return {"id": key}
        elif action == "cancel" and j["state"] in BUSY:
            j["state"] = "cancelled" if j["state"] == "queued" else "cancel_requested"
        elif j["state"] != "review":
            raise HTTPException(409, "현재 상태에서 변경할 수 없습니다.")
        elif action == "add":
            a = b["asset"]
            if a not in j["assets"]:
                raise HTTPException(404)
            j["items"].append(
                item_for(a, "직접 선택", shape_box(b["box"], image_for(a).size))
            )
        elif action == "finalize":
            kept = [i for i in j["items"] if not i["excluded"]]
            if not kept:
                raise HTTPException(422, "저장할 의류가 필요합니다.")
            if any(not i["category"] for i in kept):
                raise HTTPException(422, "모든 의류의 분류를 확인하세요.")
            if j["combo"] in {"P1", "P2", "E1", "E2"} and any(
                i.get("tag_revision") != i["revision"] for i in kept
            ):
                raise HTTPException(409, "수정한 의류의 속성을 다시 분석하세요.")
            if j["combo"] in {"S1", "S2", "P1", "P2", "T1"} and any(
                not i.get("mask") for i in kept
            ):
                raise HTTPException(409, "추가한 의류의 마스크를 먼저 저장하세요.")
            for item in kept:
                if item.get("detected_box"):
                    item["box_iou"] = box_iou(item["detected_box"], item["box"])
                if item.get("auto") and item.get("mask"):
                    size = image_for(item["asset"]).size
                    a = decode_mask(item["auto"], size)
                    m = decode_mask(item["mask"], size)
                    intersection = ImageChops.darker(a, m).histogram()[255]
                    union = ImageChops.lighter(a, m).histogram()[255]
                    item["mask_iou"] = intersection / union if union else None
                item["accuracy"] = {
                    k: {"top1": words[0][0] == v, "top3": any(w == v for w, _ in words)}
                    for k, v in item.get("evaluation", {}).items()
                    if v in j["groups"][k]
                    for words in [item["tags"].get(k, [])]
                    if words
                }
            j["state"] = "completed"
            j["finished"] = time.time()
        elif action == "classify" and j["combo"] in {"P1", "P2", "E1", "E2"}:
            enqueue(c, j, "classify")
        elif action in {"edit", "refine"}:
            if action == "refine" and j["combo"] == "T1":
                raise HTTPException(409, "팀 모델 마스크는 브러시로 수정하세요.")
            it = next((i for i in j["items"] if i["id"] == b.get("item")), None)
            if not it:
                raise HTTPException(404)
            if it["revision"] != b.get("revision"):
                raise HTTPException(409, "다른 편집 결과가 있습니다. 다시 여세요.")
            size = image_for(it["asset"]).size
            if b.get("edit_version", it.get("edit_version", 0)) != it.get(
                "edit_version", 0
            ):
                raise HTTPException(409, "다른 검수 결과가 있습니다. 다시 여세요.")
            if action == "edit" and "box" in b:
                it["box"] = shape_box(b["box"], size)
            if "relevant" in b:
                ranked = similar(req, key, it["id"])
                relevant = b["relevant"]
                if relevant is not None and not any(
                    h["item"] == relevant for h in ranked
                ):
                    raise HTTPException(422, "검색 결과를 다시 확인하세요.")
                it["search_review"] = dict(
                    ranking=ranked,
                    relevant=relevant,
                    rank=next(
                        (n for n, h in enumerate(ranked, 1) if h["item"] == relevant),
                        None,
                    ),
                )
            if "quality" in b:
                if b["quality"] not in {
                    "미검수",
                    "사용 가능",
                    "옷 조각이 남음",
                    "옷 일부가 잘림",
                    "두 오류 모두",
                }:
                    raise HTTPException(422)
                it["quality"] = b["quality"]
            if b.get("accept_candidate"):
                if not it.get("candidate"):
                    raise HTTPException(409, "새 마스크가 없습니다.")
                it["mask"] = it.pop("candidate")
                it["box"] = it.pop("pending_box")
                it["points"] = it.pop("pending_points")
            for k in ("brush_count", "active_ms"):
                val = b.get(k, 0)
                if type(val) is not int or not 0 <= val <= 86400000:
                    raise HTTPException(422)
                it[k] = it.get(k, 0) + val
            if "mask" in b:
                try:
                    it["mask"] = png(decode_mask(b["mask"], size))
                except (ValueError, OSError):
                    raise HTTPException(422, "마스크 형식을 확인하세요.")
                it["candidate"] = None
            if b.get("discard_candidate") or "mask" in b:
                it["candidate"] = None
                it.pop("pending_points", None)
                it.pop("pending_box", None)
            if "category" in b:
                if b["category"] not in {
                    "상의",
                    "하의",
                    "원피스",
                    "아우터",
                    "신발",
                    "가방",
                    "액세서리",
                    "",
                }:
                    raise HTTPException(422)
                it["category"] = b["category"]
            if "evaluation" in b:
                ev = b["evaluation"]
                if not isinstance(ev, dict) or any(
                    k not in j["groups"] or v not in [*j["groups"][k], "판정 불가", ""]
                    for k, v in ev.items()
                ):
                    raise HTTPException(422, "검수 값을 확인하세요.")
                it["evaluation"] = ev
            if "excluded" in b:
                it["excluded"] = bool(b["excluded"])
            if action == "refine":
                pts = b.get("points", [])
                if len(pts) > 128 or not all(
                    len(p) == 3
                    and 0 <= p[0] < size[0]
                    and 0 <= p[1] < size[1]
                    and p[2] in (0, 1)
                    for p in pts
                ):
                    raise HTTPException(422)
                it["pending_points"] = pts
                it["pending_box"] = shape_box(b.get("box", it["box"]), size)
                j["target"] = it["id"]
                enqueue(c, j, "refine")
            it["edit_version"] = it.get("edit_version", 0) + 1
            if action == "edit" and (
                "mask" in b or "box" in b or b.get("accept_candidate")
            ):
                it["revision"] += 1
            j["edit_count"] += 1
        else:
            raise HTTPException(404)
        save(c, j)
    return {"id": key}


@app.get(api + "/experiments/{key}/export")
def export(req: Request, key: str):
    with db() as c:
        j = read_job(c, key)
    if j["owner"] != req.state.owner:
        if not j.get("shared"):
            raise HTTPException(404)
        j["items"] = [it for it in j["items"] if not it["excluded"]]
    if j["state"] != "completed":
        raise HTTPException(409)
    j.pop("owner")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for it in j["items"]:
            for field in ["mask", "auto", "candidate"]:
                data = it.pop(field, None)
                if data:
                    z.writestr(it["id"] + "-" + field + ".png", base64.b64decode(data))
                    if field == "mask" and not it["excluded"]:
                        im = image_for(it["asset"])
                        im.putalpha(decode_mask(data, im.size))
                        z.writestr(it["id"] + ".png", base64.b64decode(png(im)))
        z.writestr("experiment.json", json.dumps(j, ensure_ascii=False, indent=2))
    return Response(
        buf.getvalue(),
        media_type="application/zip",
        headers={"Content-Disposition": "attachment; filename=experiment.zip"},
    )


@app.get(api + "/experiments/{key}/preview/{target}")
def preview(req: Request, key: str, target: str, view: str = "mask"):
    with db() as c:
        j = read_job(c, key)
    if j["owner"] != req.state.owner and not j.get("shared"):
        raise HTTPException(404)
    item = next(
        (i for i in j["items"] if i["id"] == target and not i["excluded"]), None
    )
    if not item:
        raise HTTPException(404)
    im = image_for(item["asset"])
    if view not in {"crop", "auto", "mask"}:
        raise HTTPException(422)
    if view == "crop" and j["owner"] != req.state.owner:
        raise HTTPException(404)
    mask = item.get(view) if view != "crop" else None
    if mask:
        im.putalpha(decode_mask(mask, im.size))
    im = im.crop((im.getbbox() or item["box"]) if mask else item["box"])
    im.thumbnail((360, 360))
    return Response(base64.b64decode(png(im)), media_type="image/png")


@app.get(api + "/experiments/{key}/comparison")
def comparison(req: Request, key: str):
    with db() as c:
        j = read_job(c, key, req.state.owner)
        hashes = [j["hashes"][a] for a in j["assets"]]
        rows = c.execute(
            "SELECT body FROM jobs WHERE owner=? AND state='completed' AND json_extract(body,'$.mode')=? AND EXISTS(SELECT 1 FROM json_each(body,'$.hashes') h WHERE h.value=?) ORDER BY rowid DESC",
            (req.state.owner, j["mode"], hashes[0]),
        )
        return [
            dict(
                id=o["id"],
                combo=o["combo"],
                elapsed=round(o["finished"] - o["created"], 2),
                edits=o["edit_count"],
                kept=sum(not i["excluded"] for i in o["items"]),
                stages=o.get("stages", []),
            )
            for row in rows
            for o in [json.loads(row[0])]
            if [o["hashes"][a] for a in o["assets"]] == hashes
        ]


@app.get(api + "/shared")
def shared():
    with db() as c:
        return [
            dict(id=j["id"], combo=j["combo"], created=j["created"])
            for row in c.execute(
                "SELECT body FROM jobs WHERE state='completed' AND json_extract(body,'$.shared')=1 ORDER BY rowid DESC LIMIT 100"
            )
            for j in [json.loads(row[0])]
        ]


@app.get(api + "/experiments/{key}/similar/{target}")
def similar(req: Request, key: str, target: str):
    with db() as c:
        j = read_job(c, key, req.state.owner)
        item = next((i for i in j["items"] if i["id"] == target), None)
        if not item:
            raise HTTPException(404)
        kind = "marqo" if j["combo"] in {"P2", "E2"} else "fashion"
        gallery = set(j.get("gallery", []))
        if not item["vector"] or item.get("tag_revision") != item["revision"]:
            return []
        hits = []
        for row in c.execute(
            "SELECT body FROM jobs WHERE state='completed' AND (owner=? OR json_extract(body,'$.shared')=1)",
            (req.state.owner,),
        ):
            other = json.loads(row[0])
            if other["id"] not in gallery:
                continue
            if other["models"].get(kind) != j["models"].get(kind) or (
                other["combo"] in {"E2", "P2"}
            ) != (kind == "marqo"):
                continue
            for i in other["items"]:
                if (
                    i["id"] == target
                    or i["excluded"]
                    or len(i["vector"]) != len(item["vector"])
                ):
                    continue
                hits.append(
                    dict(
                        id=other["id"],
                        item=i["id"],
                        label=i["category"],
                        score=sum(a * b for a, b in zip(item["vector"], i["vector"])),
                    )
                )
        return sorted(hits, key=lambda h: -h["score"])[:10]


app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
