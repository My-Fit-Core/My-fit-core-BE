"""고정한 AI 팀 분석 코드를 별도 Python 환경에서 실행한다."""

import argparse
import base64
from contextlib import ExitStack
from functools import wraps
import io
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time

STORE = Path(__file__).resolve().parent / "data" / "team-releases"
CATEGORIES = {
    "top": "상의", "bottom": "하의", "dress": "원피스", "outerwear": "아우터",
    "shoes": "신발", "bag": "가방", "accessory": "액세서리",
}


def checkout_sha(repo):
    def git(*args):
        return subprocess.check_output(["git", "-C", repo, *args], text=True).strip()

    if git("status", "--porcelain"):
        raise ValueError("팀 모델은 변경 파일이 없는 전용 작업본을 사용하세요.")
    return git("rev-parse", "HEAD")


def active_sha():
    try:
        sha = (STORE / "active").read_text().strip()
    except FileNotFoundError:
        return None
    if not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("팀 모델 버전 기록을 확인하세요.")
    return sha


def atomic_write(path, value):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as f:
        f.write(value.encode("utf-8"))
    try:
        os.replace(f.name, path)
    finally:
        Path(f.name).unlink(missing_ok=True)


def infer_release(config, photo, cancel=None, profile=None):
    repo = Path(config["repo"])
    if checkout_sha(repo) != config["sha"]:
        raise ValueError("등록한 팀 모델 커밋과 작업본이 다릅니다.")
    with tempfile.TemporaryDirectory() as tmp:
        out = Path(tmp) / "result.json"
        with subprocess.Popen(
            [config["python"], "-I", __file__, "infer", str(photo.resolve()), str(out), *([profile] if profile else [])],
            cwd=repo, stdin=subprocess.PIPE,
        ) as child:
            try:
                for _ in range(20 * 60):
                    try:
                        child.wait(timeout=1)
                        break
                    except subprocess.TimeoutExpired:
                        if cancel:
                            cancel()
                else:
                    raise RuntimeError("팀 모델의 분석 시간이 20분을 초과했습니다.")
            finally:
                if child.poll() is None:
                    child.kill()
                    child.wait()
            if child.returncode or not out.exists():
                raise RuntimeError("팀 모델 실행에 실패했습니다. 서버 로그를 확인하세요.")
        result = json.loads(out.read_text(encoding="utf-8"))
        if not result["items"]:
            raise ValueError(" / ".join(result["errors"]) or "옷을 찾지 못했습니다.")
        return result


def run_registered(sha, photo, cancel, profile=None):
    if not re.fullmatch("[a-f0-9]{40}", sha):
        raise ValueError("팀 모델 커밋을 확인하세요.")
    config = json.loads((STORE / f"{sha}.json").read_text(encoding="utf-8"))
    if profile and profile not in config.get("profiles", []):
        raise ValueError("등록되지 않은 모델 구성입니다.")
    return infer_release(config, photo, cancel, profile)


def register(repo, python, photo, pr=0):
    repo, python = repo.resolve(strict=True), python.resolve(strict=True)
    sha = checkout_sha(repo)
    config = dict(repo=str(repo), python=str(python), sha=sha)
    result = infer_release(config, photo)
    if result["errors"]:
        raise ValueError("팀 모델 시험 실패 · " + " / ".join(result["errors"]))
    config["model"] = result["model"]
    config["profiles"] = []
    if (repo / "app/pipeline/siglip.py").is_file():
        for profile in ("A", "B", "AB"):
            try:
                sample = infer_release(config, photo, profile=profile)
                if not sample["errors"] and sample["items"]:
                    config["profiles"].append(profile)
            except (RuntimeError, ValueError) as exc:
                print(f"{profile} 기준 사진 검사 실패 · {exc}", flush=True)
    if pr:
        config["pr"] = pr
    STORE.mkdir(parents=True, exist_ok=True)
    atomic_write(STORE / f"{sha}.json", json.dumps(config, ensure_ascii=False))
    if not pr:
        atomic_write(STORE / "active", sha)
    print(f"팀 모델 등록 완료 · {sha} · {result['device']} · {len(result['items'])}벌")


def analyze_photo(photo, run_analysis, request_class, max_items):
    from PIL import Image, ImageOps

    with Image.open(photo) as src:
        image = ImageOps.exif_transpose(src).convert("RGB")
    size = image.size
    image.thumbnail((2048, 2048))
    prepared = io.BytesIO()
    image.save(prepared, "PNG")
    targets = [dict(client_item_key=str(i), upload_url=str(i)) for i in range(max_items)]
    req = request_class(job_id="tester", image_url="source", callback_url="local", items=targets)
    cutouts = {}
    result = run_analysis(req, lambda _: prepared.getvalue(), cutouts.__setitem__)
    items = []
    for item in result.items:
        box = [round(v * length) for v, length in zip(item.bbox, size * 2)]
        x, y, right, bottom = box
        if not (0 <= x < right <= size[0] and 0 <= y < bottom <= size[1]):
            raise ValueError("팀 모델의 검출 좌표를 확인하세요.")
        with Image.open(io.BytesIO(cutouts[item.client_item_key])) as cutout:
            alpha = cutout.getchannel("A").resize((right - x, bottom - y), Image.Resampling.NEAREST)
        if not alpha.getbbox():
            raise ValueError("팀 모델이 빈 누끼를 반환했습니다.")
        mask = Image.new("L", size)
        mask.paste(alpha, (x, y))
        buf = io.BytesIO()
        mask.save(buf, "PNG")
        items.append(dict(
            box=box, mask=base64.b64encode(buf.getvalue()).decode("ascii"),
            category=CATEGORIES.get(item.category, ""),
            prediction=item.model_dump(exclude={"embedding", "cutout_path", "client_item_key"}),
        ))
    return dict(items=items, model=result.model_version, errors=[e.message for e in result.errors])


PROFILE_NAMES = {"A": "FashionCLIP", "B": "Marqo-FashionSigLIP", "AB": "Marqo-FashionSigLIP + FashionCLIP"}


def tag_profile(profile, image, bbox, mask, category=None, subcategories=None):
    """같은 검출 결과와 판정 문장에 선택한 인코더를 적용한다."""
    from app.pipeline import tagging as t

    styles, categories, attrs = t._load_configs()
    crop = t.crop_item(image, bbox, mask)
    if profile in ("A", "AB"):
        model, processor = t.load_tagger()
        clip = t._Scorer(t._encode_image(model, processor, crop), float(model.logit_scale.detach().exp()))
    if profile in ("B", "AB"):
        from app.pipeline import siglip
        sig = t._Scorer(siglip.encode_image(crop), siglip.scale(), siglip.text_feats)
    scorer = clip if profile == "A" else sig
    style_scorer = sig if profile == "B" else clip
    if profile == "B":
        # 서비스 보정값은 FashionCLIP용이다. B는 같은 문장에 보정 전 점수를 사용한다.
        styles = {**styles, "independent_score": {**styles["independent_score"], "calibration": {}}}
    sub = attrs.get("subcategory", {})
    candidates = t._category_candidates(scorer, categories, category, sub.get("prompts"), sub.get("ai_skip", ()), subcategories)
    cat = category or candidates[0]["category"]
    name = candidates[0]["subcategory"]
    return t.TagResult(category=cat, subcategory=name, category_candidates=candidates,
                       style_scores=t._style_scores(style_scorer, styles), embedding=scorer.img.reshape(-1).tolist(),
                       model_version=t.MODEL_VERSION if profile == "A" else t.SIGLIP_VERSION,
                       **t._attributes(scorer, attrs, cat, name))


def measure_photo(analyze, loaders, synchronize):
    """한 사진에서 처음 호출하는 검출·태깅 로더의 시간만 따로 센다."""
    loading = 0.0
    observed = False

    def timed(loader):
        @wraps(loader)
        def call(*args, **kwargs):
            nonlocal loading, observed
            observed = True
            if loader.cache_info().currsize:
                return loader(*args, **kwargs)
            synchronize()
            start = time.perf_counter()
            try:
                return loader(*args, **kwargs)
            finally:
                synchronize()
                loading += time.perf_counter() - start
        return call

    with ExitStack() as stack:
        for module, name in loaders:
            loader = getattr(module, name, None)
            if hasattr(loader, "cache_info"):
                stack.callback(setattr, module, name, loader)
                setattr(module, name, timed(loader))
        synchronize()
        start = time.perf_counter()
        result = analyze()
        synchronize()
        elapsed = time.perf_counter() - start
    if observed:
        result.update(load_seconds=round(loading, 4), analysis_seconds=round(elapsed - loading, 4))
    return result


def infer(photo, out, profile=None):
    # 부모 워커가 종료되면 파이프가 닫힌다. GPU 자식도 함께 종료한다.
    def watch_parent():
        os.read(sys.stdin.fileno(), 1)
        os._exit(1)

    threading.Thread(target=watch_parent, daemon=True).start()
    sys.path.insert(0, str(Path.cwd()))
    import torch
    from app.pipeline.analyze import run_analysis
    from app.schemas import AnalyzeRequest, MAX_ITEMS

    if not torch.cuda.is_available():
        raise RuntimeError("팀 모델 환경에서 CUDA를 사용할 수 없습니다.")
    analyze = run_analysis
    if profile:
        from functools import partial
        analyze = partial(run_analysis, tag=partial(tag_profile, profile))
    from app.pipeline import detection, tagging
    from importlib.util import find_spec
    loaders = [(detection, "load_detector"), (detection, "load_accessory_detector"), (tagging, "load_tagger")]
    if find_spec("app.pipeline.siglip"):
        from app.pipeline import siglip
        loaders.append((siglip, "load"))
    result = measure_photo(lambda: analyze_photo(photo, analyze, AnalyzeRequest, MAX_ITEMS),
                           loaders, torch.cuda.synchronize)
    if profile:
        result["model"] = PROFILE_NAMES[profile]
    result.update(device=torch.cuda.get_device_name(0), peak=torch.cuda.max_memory_allocated())
    if result["items"] and not result["peak"]:
        raise RuntimeError("팀 모델의 CUDA 메모리 사용을 확인하지 못했습니다.")
    out.write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    commands = parser.add_subparsers(dest="command", required=True)
    setup = commands.add_parser("register")
    setup.add_argument("--pr", type=int, default=0)
    for name in ("repo", "python", "photo"):
        setup.add_argument(name, type=Path)
    runner = commands.add_parser("infer")
    for name in ("photo", "out"):
        runner.add_argument(name, type=Path)
    runner.add_argument("profile", nargs="?", choices=PROFILE_NAMES)
    args = parser.parse_args()
    if args.command == "register":
        register(args.repo, args.python, args.photo, args.pr)
    else:
        infer(args.photo, args.out, args.profile)
