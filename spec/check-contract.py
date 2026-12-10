"""팀 OpenAPI와 배포용 문서 사본을 대조한다. 저장소 루트에서 실행한다."""
import json
import re
import zipfile
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parent


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def require(condition, message):
    if not condition:
        raise ValueError(message)


def check_api():
    source = read("contracts/openapi.yaml")
    spec = json.loads(source.split("\n", 1)[1])
    reference = read("contracts/api-reference.html")
    embedded = re.search(r'<script id="spec" type="application/json">(.*?)</script>', reference, re.S)
    require(embedded and json.loads(embedded[1]) == spec, "검색용 HTML과 OpenAPI가 다릅니다.")
    require('url: "./openapi.yaml"' in read("contracts/swagger.html"), "Swagger UI의 명세 경로를 확인하세요.")
    lines = source.splitlines()
    operations = {(method.upper(), path): operation["operationId"]
                  for path, entry in spec["paths"].items()
                  for method, operation in entry.items() if isinstance(operation, dict) and "operationId" in operation}
    rows = re.findall(r'\*\*(\w+)\*\* \[`([^`]+)`\]\(contracts/openapi.yaml#L(\d+)\)', read("API.md"))
    seen = set()
    for method, url, anchor in rows:
        path = url.removeprefix("/api/v1") if url.startswith("/api/v1/") else url.removeprefix("/api")
        key = (method, path)
        require(key in operations and f'"{operations[key]}"' in lines[int(anchor) - 1], f"API 표의 링크 오류: {url}")
        seen.add(key)
    require(seen == set(operations) and len(rows) == len(seen), "API 표의 요청 수 또는 경로를 확인하세요.")
    return len(seen)


def check_diagrams():
    gallery = read("diagrams/index.html")
    for path in (ROOT / "diagrams/assets").glob("*.svg"):
        svg = path.read_text(encoding="utf-8").strip()
        ElementTree.fromstring(svg)
        require(svg in gallery, f"HTML과 확대용 SVG가 다릅니다: {path.name}")
    for kind in ["PNG", "SVG"]:
        directory = ROOT / "diagrams" / kind
        files = {path.name: path for path in directory.glob(f"*.{kind.lower()}")}
        with zipfile.ZipFile(next(directory.parent.glob(f"*{kind}.zip"))) as archive:
            require(set(archive.namelist()) == set(files), f"{kind} ZIP의 목록이 다릅니다.")
            for name, path in files.items():
                require(archive.read(name) == path.read_bytes(), f"ZIP의 파일이 다릅니다: {name}")


if __name__ == "__main__":
    count = check_api()
    check_diagrams()
    print(f"API {count}개, Swagger 경로, 검색용 HTML, 도면 HTML과 ZIP 검사를 통과했습니다.")
