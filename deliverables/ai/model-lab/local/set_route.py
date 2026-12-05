"""현재 데모 배포본의 모델 시험 경로를 준비된 4060 공개 주소에 연결한다."""
import argparse
import json
import secrets
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

PATH = "/model-lab/index.html"


def configure(build, origin):
    url = urlsplit(origin)
    if url.scheme != "https" or not url.hostname or url.netloc != url.hostname or url.path not in ("", "/") or url.query or url.fragment:
        raise ValueError("시험실의 공개 HTTPS 주소를 입력하세요.")
    origin = f"https://{url.hostname}"
    req = urllib.request.Request(origin + "/api/lab?action=status", headers={"X-Lab-Browser": secrets.token_hex(32)})
    with urllib.request.urlopen(req, timeout=15) as response:
        state = json.load(response)
    if state.get("backend") != "local" or not state.get("online") or not state.get("canTest"):
        raise ValueError("4060 연결과 팀 접수 상태를 확인하세요.")
    if not any(set(state.get("profiles", {}).get(sha, [])) >= {"A", "B", "AB"} for sha in state.get("versions", [])):
        raise ValueError("같은 버전에 A, B, A+B를 등록하세요.")
    config = build / "vercel.json"
    if not (build / "model-lab/index.html").is_file() or not (build / "main.dart.js").is_file():
        raise ValueError("통합 데모 배포 폴더를 지정하세요.")
    data = json.loads(config.read_text(encoding="utf-8"))
    rules = data.setdefault("redirects", [])
    for existing in list(rules):
        if existing.get("source") == PATH and not existing.get("has"):
            if not existing.get("destination", "").endswith("/#local"):
                raise ValueError("같은 모델 경로에 다른 배포 규칙이 있습니다. 현재 배포 설정을 확인하세요.")
            rules.remove(existing)
    rule = {"source":PATH, "destination":origin + "/#local", "permanent":False}
    rules.insert(0, rule)
    config.write_text(json.dumps(data, indent=2, ensure_ascii=False)+"\n", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("build", type=Path)
    parser.add_argument("origin")
    args = parser.parse_args()
    configure(args.build, args.origin)
