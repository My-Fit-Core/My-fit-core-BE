"""실제 시험 화면에서 같은 사진을 접수하고 화면에 표시된 결과의 시간을 기록한다."""
import argparse
import csv
import hashlib
import json
import math
import statistics
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PORTAL = "https://mafico-demo.vercel.app/?view=model"
DEFAULT_SHA = "bb39d5eb12394d5194ec85ecad774cf8a3ffa33e"
PROFILES = ("A", "B", "AB")
METRICS = ("perceived_ms", "queue_ms", "submit_ms", "result_ms", "seconds", "load_seconds", "analysis_seconds")
FIELDS = ("round", "profile", "state", "device", "actual", "id", "batch", "itemCount", *METRICS, "error")


def lab_frame(page):
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline:
        for frame in page.frames:
            if frame.locator("#trial #run").count():
                return frame
        page.wait_for_timeout(200)
    raise RuntimeError("시험 화면을 찾지 못했습니다. 팀 주소와 터널을 확인하세요.")


def run_round(page, frame, number, sha):
    frame.locator("#memo").fill(f"경로별 속도 비교 {number}")
    with page.expect_response(lambda r: urlsplit(r.url).path == "/api/lab" and
                              urlsplit(r.url).query == "action=submit", timeout=120000) as pending:
        frame.locator("#run").click()
    response = pending.value
    if not response.ok:
        raise RuntimeError(f"사진 접수 실패 HTTP {response.status}")
    batch = response.json()["batch"]
    deadline = time.monotonic() + 300
    rows = []
    while time.monotonic() < deadline:
        # 이미 화면이 받은 측정 응답을 사용한다. 측정을 위해 서버를 추가로 조회하지 않는다.
        rows = frame.evaluate("id => Object.values(window.benchmarkRows).filter(row => row.batch === id)", batch)
        if any(row.get("state") == "failed" for row in rows):
            break
        if len(rows) == 3 and all(row.get("perceived_ms") is not None for row in rows):
            break
        page.wait_for_timeout(150)
    found = {row["profile"]: row for row in rows}
    for profile in PROFILES:
        row = found.get(profile, {})
        error = row.get("error")
        if row.get("perceived_ms") is None:
            error = error or "결과 표시 시간 누락 또는 시간 초과"
        elif row.get("actual") != sha or row.get("slots") != 1 or row.get("parallel"):
            error = "모델 버전 또는 실행 조건 불일치"
        elif not any(label in str(row.get("device")).lower() for label in ("cuda", "4060", "gpu")):
            error = "GPU 실행을 확인할 수 없음"
        yield {**row, "round":number, "profile":profile, "batch":batch, "error":error}


def run(args):
    if not args.photo.is_file() or args.rounds < 1:
        raise ValueError("사진과 반복 횟수를 확인하세요.")
    args.out.mkdir(parents=True, exist_ok=False)
    meta = {"entry":args.url, "route":args.route, "sha":args.sha, "rounds":args.rounds,
            "photo":args.photo.name, "photo_sha256":hashlib.sha256(args.photo.read_bytes()).hexdigest(),
            "start_utc":datetime.now(timezone.utc).isoformat(), "order":list(PROFILES), "warmup_rounds":1}
    with sync_playwright() as pw, (args.out / "runs.csv").open("w", newline="", encoding="utf-8-sig") as out:
        browser = pw.chromium.launch(channel=args.browser)
        page = browser.new_page()
        page.add_init_script("""
          localStorage.setItem("lab.tour.1","done");
          window.benchmarkRows = {};
          const original = window.fetch;
          window.fetch = async (...args) => {
            const response = await original(...args);
            const url = new URL(response.url);
            const action = url.searchParams.get("action");
            if (url.pathname === "/api/lab" && response.ok && ["batch","observed","history"].includes(action)) {
              response.clone().json().then(value => {
                for (const row of [].concat(value)) {
                  const old = window.benchmarkRows[row.id];
                  if (row.perceived_ms != null || old?.perceived_ms == null) window.benchmarkRows[row.id] = row;
                }
              });
            }
            return response;
          };""")
        page.goto(args.url, wait_until="domcontentloaded")
        frame = lab_frame(page)
        state = frame.evaluate("""async () => (await fetch('/api/lab?action=status')).json()""")
        if (state.get("backend", "vercel") != args.route or not state.get("online")
                or not set(PROFILES).issubset(state.get("profiles", {}).get(args.sha, []))):
            raise RuntimeError("시험 경로, 4060 연결, 지정 버전의 A·B·A+B 등록 상태를 확인하세요.")
        meta.update(origin=frame.evaluate("location.origin"), browser=browser.version)
        (args.out / "conditions.json").write_text(json.dumps(meta, ensure_ascii=False, indent=2), encoding="utf-8")
        frame.locator("#model").select_option(args.sha)
        for profile in PROFILES:
            frame.locator(f'[name=profile][value="{profile}"]').check()
        assert not frame.locator("#parallel").is_checked()
        frame.locator("#photo").set_input_files(args.photo)
        writer = csv.DictWriter(out, fieldnames=FIELDS, extrasaction="ignore")
        writer.writeheader()
        history = []
        for number in range(args.rounds + 1):
            rows = list(run_round(page, frame, number, args.sha))
            writer.writerows(rows)
            out.flush()
            if any(row["error"] for row in rows):
                raise RuntimeError(f"{number}회에서 중단했습니다. runs.csv의 error를 확인하세요.")
            if number:
                history.extend(rows)
            print(f"{number}/{args.rounds}", flush=True)
        with (args.out / "summary.csv").open("w", newline="", encoding="utf-8-sig") as report:
            tab = csv.writer(report)
            tab.writerow(["profile", "metric", "count", "median", "p95"])
            for profile in PROFILES:
                for metric in METRICS:
                    values = sorted(r[metric] for r in history if r["profile"] == profile and r.get(metric) is not None)
                    tab.writerow([profile, metric, len(values), statistics.median(values) if values else "",
                                  values[math.ceil(.95*len(values))-1] if values else ""])
        browser.close()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--url", default=PORTAL)
    p.add_argument("--route", choices=("local","vercel"), default="local")
    p.add_argument("--sha", default=DEFAULT_SHA)
    p.add_argument("--photo", type=Path, default=Path(__file__).with_name("original.jpg"))
    p.add_argument("--rounds", type=int, default=20)
    p.add_argument("--browser", default="msedge")
    p.add_argument("--out", type=Path, required=True)
    run(p.parse_args())
