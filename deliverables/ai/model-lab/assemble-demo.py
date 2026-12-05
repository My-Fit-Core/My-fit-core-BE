"""완성한 데모 배포 폴더에 팀 시험 화면과 모델 API를 추가한다."""
import argparse
import json
from pathlib import Path
import shutil

LAB = Path(__file__).resolve().parent
REPO = LAB.parents[2]
DEMO = "https://mafico-demo.vercel.app"
MODEL_HOST = "mafico-model-lab.vercel.app"
REVIEW_HOSTS = {"mafico-preview.vercel.app": "preview", "mafico-web-closet-review-a9d3f3e.vercel.app": "web-closet"}


def assemble(out):
    if not (out / "main.dart.js").is_file() or not (out / "api/review-recommend.py").is_file():
        raise ValueError("Flutter와 검토 API가 있는 데모 배포 폴더를 지정하세요.")
    for path in ("package.json", "package-lock.json"):
        target = out / path
        if target.exists() and target.read_bytes() != (LAB / path).read_bytes():
            raise ValueError(f"데모의 {path}에 모델 API 의존성을 먼저 통합하세요.")
        shutil.copy2(LAB / path, target)
    shutil.copy2(LAB / "api/lab.mjs", out / "api/lab.mjs")
    shutil.copytree(LAB / "shared", out / "shared", dirs_exist_ok=True)
    for source, route in [(LAB / "public", "model-lab"), (LAB / "review-sites/web-closet", "web-closet"),
                          (REPO / "backend/demo/frontend-preview/public", "preview")]:
        shutil.copytree(source, out / route, dirs_exist_ok=True)
    preview = out / "preview/index.html"
    preview.write_text(preview.read_text(encoding="utf-8").replace('href="/style.css"', 'href="/preview/style.css"')
                       .replace('src="/app.js"', 'src="/preview/app.js"'), encoding="utf-8")
    for directory in ("web-closet", "web-closet/closet-next"):
        page = out / directory / "index.html"
        html = page.read_text(encoding="utf-8")
        page.write_text(html.replace("<head>", f'<head><base href="/{directory}/">', 1), encoding="utf-8")
    index = out / "model-lab/index.html"
    index.write_text(index.read_text(encoding="utf-8").replace('"/lab.css"', '"/model-lab/lab.css"')
                     .replace('"/lab.js"', '"/model-lab/lab.js"')
                     .replace('"./trial-menu.js"', '"/model-lab/trial-menu.js"'), encoding="utf-8")

    for route, current, host in [
        ("web-closet", "closet", ".closet .mast"),
        ("web-closet/closet-next", "closet-next", ".brand"),
        ("preview", "preview", "#main > header"),
    ]:
        page = out / route / "index.html"
        script = (f'<script type="module" src="/model-lab/trial-menu.js" '
                  f'data-current="{current}" data-trial-host="{host}"></script>')
        html = page.read_text(encoding="utf-8")
        page.write_text(html.replace("</head>", script + "</head>"), encoding="utf-8")

    # 앱의 기존 검토 탭 옆에서 확장 프로그램 시험 화면으로 이동한다.
    shell = out / "review-swagger.js"
    source = shell.read_text(encoding="utf-8")
    marker = "apiTab.after(modelTab);"
    if "web-closet/index.html" not in source and marker in source:
        nav = """
  const closet = document.createElement('button');
  closet.type = 'button';
  closet.textContent = '웹 옷장';
  closet.onclick = () => location.assign('/web-closet/index.html');
  modelTab.after(closet);"""
        shell.write_text(source.replace(marker, marker + nav, 1), encoding="utf-8")

    cfg_file = out / "vercel.json"
    cfg = json.loads(cfg_file.read_text(encoding="utf-8"))
    cfg["outputDirectory"] = "."
    cfg["functions"]["api/lab.mjs"] = {"excludeFiles":"{assets/**,canvaskit/**,icons/**,download/**,spec/**,review_engine/**,web-closet/**,preview/**,model-lab/**,main.dart.js}"}
    redirects = [{"source":"/", "has":[{"type":"host","value":MODEL_HOST}],
                  "destination":"/model-lab/index.html","permanent":False}]
    for host, route in REVIEW_HOSTS.items():
        for source, suffix in [("/", "index.html"), ("/:path+", ":path+")]:
            redirects.append({"source":source, "has":[{"type":"host","value":host}],
                              "destination":f"{DEMO}/{route}/{suffix}","permanent":False})
    rewrites = []
    for filename in ("lab.js","lab.css","metrics.mjs","tour.js"):
        rewrites.append({"source":"/"+filename,"has":[{"type":"host","value":MODEL_HOST}],
                         "destination":"/model-lab/"+filename})
    for route in ("model-lab","web-closet","preview","web-closet/closet-next"):
        rewrites.append({"source":"/"+route,"destination":"/"+route+"/index.html"})
    for rule in cfg["rewrites"]:
        if "(?!api/" in rule["source"] and "model-lab" not in rule["source"]:
            rule["source"] = rule["source"].replace("(?!api/", "(?!model-lab/|web-closet/|preview/|api/")
    for key, new in [("rewrites",rewrites),("redirects",redirects)]:
        cfg[key] = new + [rule for rule in cfg[key] if rule not in new]
    preview_headers = json.loads((REPO / "backend/demo/frontend-preview/vercel.json").read_text(encoding="utf-8"))["headers"][0]["headers"]
    rule = {"source":"/preview/:path*","headers":preview_headers}
    if rule not in cfg["headers"]:
        cfg["headers"].append(rule)
    cfg_file.write_text(json.dumps(cfg,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("out", type=Path)
    assemble(parser.parse_args().out.resolve())
