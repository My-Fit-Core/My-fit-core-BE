"""격리한 시험 계정으로 배포한 웹과 4060 작업 형식을 검증한다."""
import argparse
import base64
import io
import json
import re
from pathlib import Path
import sys
import time
import urllib.error
import urllib.request
import uuid

from PIL import Image
from playwright.sync_api import expect, sync_playwright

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


def fixture_runner(sha, photo, cancel, profile=None):
    with Image.open(photo) as image:
        mask = Image.new("L", image.size, 255)
        box = [0, 0, image.width, image.height]
    return dict(items=[dict(category="시험 도형", mask=base64.b64encode(encoded(mask,"PNG")).decode(),
                            box=box, prediction={"source":"fixture"})], device="CPU 시험 대역", errors=[], peak=0, model="fixture", load_seconds=0.25, analysis_seconds=0.5)


def check(keys, chrome):
    a, b, gpu = (keys[k] for k in ("check-a", "check-b", "check-worker"))
    base, new = "a"*40, "b"*40
    denied(401, None, "history")
    denied(401, a, "claim", {})
    denied(401, gpu, "submit", {})
    api(gpu, "pulse", {"versions":[base,new],"target":new,"phase":"ready",
                       "profiles":{base:["A","B","AB"]}, "labels":{base:"기준 검증 조합",new:"PR #42 · 후보 검증 조합"}})
    stamp = "연결 검사 " + uuid.uuid4().hex[:8]
    photo = encoded(Image.new("RGB",(48,64),"#526685"),"JPEG")
    second = encoded(Image.new("RGB",(48,64),"#ffdda1"),"JPEG")
    before = api(None, "status")
    assert base not in before["versions"]
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=chrome, headless=True)
        page = browser.new_page(viewport={"width":390,"height":844})
        errors = []
        page.on("pageerror",lambda error: errors.append(str(error)))
        page.goto(ORIGIN + "/#invite=" + a)
        page.get_by_role("dialog").wait_for()
        assert page.locator("#guide-title").inner_text() == "4060 연결 확인"
        for _ in range(4):
            page.locator("#next").click()
        page.get_by_role("button",name="시작하기").click()
        page.reload()
        page.locator("#show-tour").click()
        page.keyboard.press("Escape")
        page.locator("#photo").set_input_files({"name":"fixture.jpg","mimeType":"image/jpeg","buffer":photo})
        page.get_by_label("fixture.jpg 소재 정답").select_option("linen")
        files = page.evaluate_handle("""bytes => {
          const transfer = new DataTransfer();
          transfer.items.add(new File([Uint8Array.from(bytes)], "second.jpg", {type:"image/jpeg"}));
          transfer.items.add(new File(["other"], "note.txt", {type:"text/plain"}));
          return transfer;
        }""", list(second))
        zone = page.locator(".drop")
        zone.dispatch_event("dragover", {"dataTransfer":files})
        assert "dragging" in zone.get_attribute("class").split()
        zone.dispatch_event("drop", {"dataTransfer":files})
        assert "dragging" not in zone.get_attribute("class").split()
        assert page.locator("#photo-count").inner_text() == "2장"
        assert "1개" in page.locator("#photo-feedback").inner_text()
        page.get_by_label("second.jpg 소재 정답").select_option("denim")
        page.locator("#model").select_option(base)
        assert page.locator("#worker").get_attribute("data-online") == "true"
        page.locator("#parallel").check()
        page.locator("#memo").fill(stamp)
        page.locator("#run").click()
        expect(page.locator("#batch option:checked")).to_contain_text(stamp, timeout=45000)
        expect(page.locator("#history tr")).to_have_count(6)
        expect(page.locator("#history .photo-cell")).to_have_count(2)
        rows = [j for j in api(a,"history") if j["memo"] == stamp]
        assert len(rows) == 6 and len({j["pair"] for j in rows}) == 2
        batch = rows[0]["batch"]
        assert all(j["batch"] == batch for j in rows)
        assert api(b, "batch&id="+batch) == []
        images = {}
        assert api(gpu,"claim",{})["job"] is None
        claimed = []
        for expected in (2, 1, 2, 1):
            group = api(gpu, "claim", {"profileWorker": True})
            jobs = [group["job"], *group["siblings"]]
            assert len(jobs) == expected
            claimed.extend(jobs)
        for job in claimed:
            entry = next(j for j in rows if j["id"] == job["id"])
            filename = entry["photoName"]
            side = entry["side"]
            assert job["sha"] == base and job["profile"] == side
            assert images.setdefault(filename, job["image"]) == job["image"]
            row = page.locator(f'#history tr[data-job="{job["id"]}"]')
            result = worker.execute(job,fixture_runner)
            material = "linen" if side == "A" else entry["truth"]
            result["result"]["items"][0]["prediction"]["material"] = material
            result["result"]["seconds"] = (1 if side == "A" else 2) + (2 if filename == "second.jpg" else 0)
            denied(422,gpu,"finish",{**result,"actual":("c"*40)})
            assert api(gpu,"finish",result)["ok"]
            assert api(gpu,"finish",result)["ok"]
            denied(404,b,"result&id="+job["id"])
            denied(404,b,"preview&id="+job["id"])
            expect(row.locator("small")).to_have_text("완료", timeout=45000)
            expect(row.locator(".perceived")).to_have_text(re.compile(r"^\d+\.\d{2}초$"), timeout=20000)
            expect(row.get_by_alt_text("시험 도형")).to_be_visible()
            if job != claimed[0]:
                row.get_by_role("button").click(timeout=40000)
            pane = page.locator("#result-body")
            expect(row).to_have_attribute("data-selected", "true", timeout=40000)
            assert row.locator("td").all_text_contents()[-6:-3] == ["—", f'{result["result"]["seconds"]:.2f}초', "1벌"]
            pane.get_by_alt_text("시험 도형").wait_for(timeout=40000)
            assert pane.get_by_alt_text("원본").count()==1
            assert pane.get_by_text("CPU 시험 대역",exact=False).count()
        assert len(set(images.values())) == 2
        page.locator("#aggregate summary").first.click()
        def cells(label):
            return page.locator("#metrics tr").filter(has_text=label).locator("td").all_text_contents()
        assert cells("모델 로딩 시간") == ["0.25초 · 2장"] * 3
        assert cells("사진 분석 시간") == ["0.50초 · 2장"] * 3
        assert cells("소재 Macro-F1") == ["0.333", "1.000", "1.000"]
        assert cells("사진당 처리 시간") == ["2.00초 · 2장","3.00초 · 2장","3.00초 · 2장"]
        assert cells("소재 판정률") == ["100%","100%","100%"]
        for _ in range(30):
            measured = api(a, "batch&id="+batch)
            if all(j.get("perceived_ms") is not None for j in measured):
                break
            time.sleep(1)
        for entry in measured:
            assert 0 <= entry["queue_ms"] <= entry["perceived_ms"]
            assert 0 <= entry["submit_ms"] <= entry["perceived_ms"]
            assert 0 <= entry["result_ms"] <= entry["perceived_ms"]
        repeated = dict(id=measured[0]["id"], perceived_ms=1, submit_ms=0, result_ms=0)
        denied(404,b,"observed",repeated)
        assert api(a,"observed",repeated)["perceived_ms"] == measured[0]["perceived_ms"]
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
