"""Vercel에서 사진 작업을 받고 검증한 Git 커밋으로 실행한다."""
from concurrent.futures import ThreadPoolExecutor
import base64
import io
import json
from pathlib import Path
import re
import subprocess
import tempfile
import threading
import time
import urllib.error
import urllib.request

from PIL import Image, ImageOps
from team_model import STORE, active_sha, atomic_write, run_registered

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
REFERENCE = DATA / "vercel-reference.jpg"
OUTBOX = DATA / "vercel-result.json"
SERVICE = "https://mafico-model-lab.vercel.app/api/lab?action="
REPO = "https://github.com/My-Fit-Core/My-fit-core-ai.git"
SHA = re.compile(r"[a-f0-9]{40}")


def post(key, action, data):
    body = json.dumps(data, separators=(",", ":")).encode()
    request = urllib.request.Request(SERVICE + action, data=body, headers={
        "Content-Type": "application/json", "Authorization": "Bearer " + key,
    })
    with urllib.request.urlopen(request, timeout=45) as response:
        return json.load(response)


def published_versions():
    active = active_sha()
    entries = sorted(STORE.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True)
    return list(dict.fromkeys(v for v in [active, *(p.stem for p in entries)] if v and SHA.fullmatch(v)))[:100]

def release_labels(versions):
    labels = {}
    for sha in versions:
        path = STORE / (sha + ".json")
        if path.is_file():
            cfg = json.loads(path.read_text(encoding="utf-8"))
            parts = [f"PR #{cfg['pr']}"] if cfg.get("pr") else []
            if cfg.get("model"):
                parts.append(cfg["model"])
            if parts:
                labels[sha] = " · ".join(parts)[:180]
    return labels


def profile_inventory(versions):
    inventory = {}
    for sha in versions:
        path = STORE / (sha + ".json")
        if path.exists():
            inventory[sha] = json.loads(path.read_text(encoding="utf-8")).get("profiles", [])
    return inventory


def eligible_pr(pr):
    head = pr["head"]
    labels = {label["name"] for label in pr["labels"]}
    return (not pr["draft"] and pr["base"]["ref"] == "develop"
            and (head.get("repo") or {}).get("full_name", "").lower() == "my-fit-core/my-fit-core-ai"
            and SHA.fullmatch(head["sha"])
            and (head["ref"].startswith("model-test/") or "model-test" in labels))


def trial_prs():
    url = "https://api.github.com/repos/My-Fit-Core/My-fit-core-ai/pulls?state=open&base=develop&per_page=100"
    result = []
    page = 1
    while True:
        with urllib.request.urlopen(f"{url}&page={page}", timeout=20) as response:
            rows = json.load(response)
        result.extend((pr["number"], pr["head"]["sha"]) for pr in rows if eligible_pr(pr))
        if len(rows) < 100:
            return result
        page += 1


def branch_head():
    text = subprocess.check_output(["git", "ls-remote", "--exit-code", REPO, "refs/heads/develop"],
                                   timeout=45, text=True)
    sha, ref = text.strip().split()
    if ref != "refs/heads/develop" or not SHA.fullmatch(sha):
        raise ValueError("develop 버전을 확인하세요.")
    return sha


def install(sha, pr=0):
    extra = ["-PullRequest", str(pr)] if pr else []
    subprocess.run(["powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass",
                    "-File", str(HERE / "setup-team-model.ps1"), "-Photo", str(REFERENCE),
                    "-Revision", sha, *extra], cwd=HERE, check=True, timeout=7200)
    if not (STORE / (sha + ".json")).is_file() or (not pr and active_sha() != sha):
        raise ValueError("등록한 버전과 요청 버전이 다릅니다.")


def format_result(photo, raw, seconds):
    items = []
    with Image.open(photo) as source:
        original = ImageOps.exif_transpose(source).convert("RGBA")
    for item in raw["items"]:
        with Image.open(io.BytesIO(base64.b64decode(item["mask"]))) as mask:
            garment = original.crop(item["box"])
            garment.putalpha(mask.convert("L").crop(item["box"]))
        garment.thumbnail((480, 480))
        encoded = io.BytesIO()
        garment.save(encoded, format="WEBP", quality=76)
        items.append(dict(category=item["category"], prediction=item["prediction"],
                          image="data:image/webp;base64," + base64.b64encode(encoded.getvalue()).decode()))
    return dict(items=items, device=raw["device"], seconds=round(seconds, 2),
                load_seconds=raw.get("load_seconds"), analysis_seconds=raw.get("analysis_seconds"),
                peak_vram_bytes=raw["peak"], model=raw["model"], warnings=raw["errors"])


def execute(job, runner=run_registered):
    receipt = dict(id=job["id"], lease=job["lease"])
    try:
        with tempfile.TemporaryDirectory() as temp:
            photo = Path(temp) / "input.jpg"
            photo.write_bytes(base64.b64decode(job["image"].split(",", 1)[1], validate=True))
            start = time.monotonic()
            raw = runner(job["sha"], photo, None, *([job["profile"]] if job.get("profile") else []))
            result = format_result(photo, raw, time.monotonic() - start)
            receipt.update(actual=job["sha"], result=result, profile=job.get("profile"))
    except Exception as exc:
        print("분석 실패", type(exc).__name__, str(exc), flush=True)
        receipt["error"] = "분석에 실패했습니다. 4060 PC에서 작업 번호와 오류를 확인하세요."
    return receipt


def flush_result(key):
    if not OUTBOX.exists():
        return
    deliver(key, OUTBOX)


def deliver(key, path):
    receipt = json.loads(path.read_text(encoding="utf-8"))
    try:
        post(key, "finish", receipt)
    except urllib.error.HTTPError as exc:
        if exc.code != 409:
            raise
        print("작업을 다른 실행이 인계했습니다.", receipt["id"], flush=True)
    path.unlink()


def serve(key):
    status = {"phase": "waiting", "target": None}
    lock = threading.Lock()

    def pulse():
        with lock:
            versions = published_versions()
            post(key, "pulse", {**status, "versions": versions, "labels": release_labels(versions), "profiles": profile_inventory(versions)})

    def heartbeat():
        while True:
            time.sleep(80)
            try:
                pulse()
            except Exception as exc:
                print("연결 상태 전송 실패", type(exc).__name__, flush=True)

    threading.Thread(target=heartbeat, daemon=True).start()
    next_check = 0
    failed_sha, retry_at = None, 0
    pr_retry = {}
    while True:
        try:
            flush_result(key)
            for saved in DATA.glob("receipt-*.json"):
                deliver(key, saved)
            now = time.monotonic()
            if now >= next_check:
                next_check = now + 120
                try:
                    sha = branch_head()
                    status["target"] = sha
                    if sha != active_sha() and (sha != failed_sha or now >= retry_at):
                        status["phase"] = "installing"
                        pulse()
                        print("새 버전 검사", sha, flush=True)
                        try:
                            install(sha)
                            failed_sha = None
                        except Exception as exc:
                            failed_sha, retry_at = sha, time.monotonic() + 1800
                            print("모델 갱신 실패", sha, str(exc), flush=True)
                    status["phase"] = "error" if failed_sha == sha else "ready"
                except (OSError, ValueError, subprocess.SubprocessError) as exc:
                    status["phase"] = "error"
                    print("Git 버전 조회 실패", str(exc), flush=True)
                pulse()
                try:
                    for number, candidate in trial_prs():
                        if (STORE / (candidate + ".json")).is_file() or now < pr_retry.get(candidate, 0):
                            continue
                        status["phase"] = "installing"
                        pulse()
                        try:
                            install(candidate, number)
                            status["phase"] = "error" if failed_sha else "ready"
                        except Exception:
                            pr_retry[candidate] = time.monotonic() + 1800
                            status["phase"] = "error"
                            raise
                        finally:
                            pulse()
                        break
                except Exception as exc:
                    print("시험 PR 확인 실패", str(exc), flush=True)
            reply = post(key, "claim", {"profileWorker": True})
            job = reply.get("job")
            if not job:
                time.sleep(18)
                continue
            phase = status["phase"]
            status["phase"] = "busy"
            pulse()
            print("사진 분석", job["id"], job["sha"], flush=True)
            def save_receipt(entry):
                path = DATA / ("receipt-" + entry["id"] + ".json")
                atomic_write(path, json.dumps(execute(entry), ensure_ascii=False))
                return path

            group = [job, *reply.get("siblings", [])]
            with ThreadPoolExecutor(max_workers=2) as pool:
                for path in pool.map(save_receipt, group):
                    deliver(key, path)
            status["phase"] = phase
            flush_result(key)
            pulse()
        except Exception as exc:
            print("연결 재시도", type(exc).__name__, str(exc), flush=True)
            time.sleep(20)


if __name__ == "__main__":
    import msvcrt
    DATA.mkdir(exist_ok=True)
    with (DATA / "vercel-worker.lock").open("a+b") as guard:
        guard.seek(0)
        try:
            msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            raise SystemExit("4060 연결 프로그램이 이미 실행 중입니다.")
        config = json.loads((HERE.parent / "4060-connection.json").read_text(encoding="utf-8-sig"))
        if not REFERENCE.is_file():
            raise SystemExit("기준 사진이 필요합니다. 01-install.cmd를 실행하세요.")
        serve(config["worker_key"])
