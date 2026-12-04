"""격리한 시험 계정으로 배포한 웹과 4060 작업 형식을 검증한다."""
import argparse
import base64
import io
import json
from pathlib import Path
import sys
import time
import urllib.error
import urllib.request
import uuid

from PIL import Image
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "rtx4060-kit" / "ai-tester"))
import vercel_worker as worker

ORIGIN = worker.SERVICE.split("/api/")[0]


def api(key, action, data=None):
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    body = json.dumps(data).encode() if data is not None else None
    with urllib.request.urlopen(urllib.request.Request(worker.SERVICE + action, data=body, headers=headers), timeout=45) as r:
        return json.load(r)


def denied(code, key, action, data=None):
    try:
        api(key, action, data)
    except urllib.error.HTTPError as exc:
        assert exc.code == code, (action, exc.code)
    else:
        raise AssertionError(action)


def encoded(image, fmt):
    stream = io.BytesIO()
    image.save(stream, format=fmt)
    return stream.getvalue()


def fixture_runner(sha, photo, cancel):
    with Image.open(photo) as image:
        mask = Image.new("L", image.size, 255)
        box = [0, 0, image.width, image.height]
    return dict(items=[dict(category="시험 도형", mask=base64.b64encode(encoded(mask,"PNG")).decode(),
                            box=box, prediction={"source":"fixture"})], device="CPU 시험 대역", errors=[], peak=0, model="fixture")


def check(keys, chrome):
    a, b, gpu = (keys[k] for k in ("check-a", "check-b", "check-worker"))
    base, new = "a"*40, "b"*40
    denied(401, None, "history")
    denied(401, a, "claim", {})
    denied(401, gpu, "submit", {})
    api(gpu, "pulse", {"versions":[base,new],"target":new,"phase":"ready",
                       "labels":{base:"기준 검증 조합",new:"PR #42 · 후보 검증 조합"}})
    stamp = "연결 검사 " + uuid.uuid4().hex[:8]
    photo = encoded(Image.new("RGB",(48,64),"#526685"),"JPEG")
    before = api(None, "status")
    assert base not in before["versions"]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=chrome, headless=True)
        page = browser.new_page(viewport={"width":390,"height":844})
        errors = []
        page.on("pageerror",lambda error: errors.append(str(error)))
        page.goto(ORIGIN + "/#invite=" + a)
        page.locator("#photo").set_input_files({"name":"fixture.jpg","mimeType":"image/jpeg","buffer":photo})
        page.locator("#model").select_option(base)
        page.locator("#compare").select_option(new)
        page.locator("#memo").fill(stamp)
        page.locator("#run").click()
        page.locator("article").filter(has_text=stamp).nth(1).wait_for(timeout=45000)
        rows = [j for j in api(a,"history") if j["memo"] == stamp]
        assert len(rows) == 2 and rows[0]["pair"] == rows[1]["pair"]
        first_image = None
        for sha, side in [(base,"A 기준"),(new,"B 후보")]:
            row=page.locator("article").filter(has_text=stamp).filter(has_text=side)
            job=api(gpu,"claim",{})["job"]
            assert job and job["sha"] == sha
            if first_image is None:
                first_image=job["image"]
            else:
                assert first_image == job["image"]
            result=worker.execute(job,fixture_runner)
            denied(422,gpu,"finish",{**result,"actual":("c"*40)})
            assert api(gpu,"finish",result)["ok"]
            assert api(gpu,"finish",result)["ok"]
            denied(404,b,"result&id="+job["id"])
            page.locator("#refresh").click()
            row.get_by_role("button",name="결과 보기").click(timeout=40000)
            row.get_by_alt_text("시험 도형").wait_for(timeout=30000)
            assert row.get_by_alt_text("원본").count()==1
            assert row.get_by_text("CPU 시험 대역",exact=False).count()
        assert not errors, errors
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        browser.close()
    others=api(b,"history")
    assert all(not j["memo"].startswith(stamp) for j in others)
    print("배포 주소에서 두 버전의 접수, 작업 수신, 결과 비교, 중복 완료, 권한 분리, 모바일 화면을 확인했습니다.")


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("keys",type=Path)
    p.add_argument("chrome")
    args=p.parse_args()
    check(json.loads(args.keys.read_text(encoding="utf-8")),args.chrome)
