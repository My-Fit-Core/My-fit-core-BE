"""기존 GPU 모델 설치를 보존하는 전달용 업데이트 ZIP을 만든다."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

local = Path(__file__).resolve().parent
lab = local.parent
entries = {name:local/name for name in ("05-start-local.cmd", "06-open-tunnel.cmd")}
entries["00-LOCAL-START.md"] = local/"README.md"
for name in ("benchmark.py", "run_local.py", "server.mjs", "set_route.py"):
    entries["local-lab/local/"+name] = local/name
entries["local-lab/local/original.jpg"] = lab/"review-sites/web-closet/web-closet-assets/original.jpg"
for folder in ("shared", "public"):
    for path in (lab/folder).iterdir():
        if path.suffix in (".html", ".css", ".js", ".mjs"):
            entries["local-lab/"+folder+"/"+path.name] = path
with ZipFile(lab.parent/"MAFICO-4060-Local-Update.zip", "w") as package:
    for name, source in sorted(entries.items()):
        data = source.read_bytes()
        if name.endswith(".cmd"):
            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        package.writestr(ZipInfo(name), data, compress_type=ZIP_DEFLATED)
