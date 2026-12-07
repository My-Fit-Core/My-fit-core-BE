"""개발 확장에서 클릭한 한 벌을 팀 YOLO 모델로 분리한다."""
import argparse
import base64
import binascii
import io
import json
import math
from http.server import BaseHTTPRequestHandler, HTTPServer
from http.client import HTTPConnection, HTTPException
from pathlib import Path
import re
import sys
import time

from PIL import Image, UnidentifiedImageError

LABELS = {
    "short_sleeved_shirt": "반소매 상의", "long_sleeved_shirt": "긴소매 상의",
    "short_sleeved_outwear": "반소매 아우터", "long_sleeved_outwear": "긴소매 아우터",
    "vest": "민소매 상의", "sling": "끈 상의", "shorts": "반바지", "trousers": "바지",
    "skirt": "치마", "short_sleeved_dress": "반소매 원피스", "long_sleeved_dress": "긴소매 원피스",
    "vest_dress": "민소매 원피스", "sling_dress": "끈 원피스",
}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--ai-root", required=True, type=Path)
    parser.add_argument("--extension-id", required=True)
    args = parser.parse_args()
    if not re.fullmatch("[a-p]{32}", args.extension_id):
        parser.error("Chrome 확장 ID를 확인하세요.")
    source = args.ai_root.resolve()
    if not (source / "app/pipeline/detection.py").is_file():
        parser.error("AI 저장소의 경로를 확인하세요.")
    sys.path.insert(0, str(source))
    from app.pipeline.detection import detect, load_detector
    load_detector()
    origin = "chrome-extension://" + args.extension_id

    class Handler(BaseHTTPRequestHandler):
        def reply(self, status, data=None):
            self.send_response(status)
            if self.headers.get("Origin") == origin:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Access-Control-Allow-Methods", "POST")
                self.send_header("Access-Control-Allow-Headers", "Content-Type, Authorization")
                self.send_header("Access-Control-Allow-Private-Network", "true")
                self.send_header("Vary", "Origin")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            if data is not None:
                self.wfile.write(json.dumps(data, ensure_ascii=False).encode())

        def allowed(self):
            if self.headers.get("Origin") != origin:
                self.reply(403, {"error": "허용한 확장에서 요청하세요."})
                return False
            if self.path != "/cutout":
                self.reply(404, {"error": "경로를 확인하세요."})
                return False
            return True

        def do_OPTIONS(self):
            if self.allowed():
                self.reply(204)

        def do_POST(self):
            if not self.allowed():
                return
            authorization = self.headers.get("Authorization", "")
            if not re.fullmatch(r"Bearer \S+", authorization, re.IGNORECASE):
                return self.reply(401, {"error":"먼저 로그인하세요."})
            connection = HTTPConnection("127.0.0.1", 3000, timeout=8)
            try:
                connection.request("GET", "/api/web-closet-session", headers={"Authorization":authorization})
                response = connection.getresponse()
                if response.status in (401,403):
                    return self.reply(401, {"error":"먼저 로그인하세요."})
                if response.status != 200 or not json.load(response).get("id"):
                    return self.reply(503, {"error":"계정을 확인하지 못했습니다."})
            except (HTTPException, OSError, ValueError, AttributeError):
                return self.reply(503, {"error":"계정 확인 서버에 연결하지 못했습니다."})
            finally:
                connection.close()
            if self.headers.get_content_type() != "application/json":
                return self.reply(415, {"error": "사진 요청 형식을 확인하세요."})
            try:
                size = int(self.headers.get("Content-Length", 0))
                if not 0 < size <= 3_000_000:
                    return self.reply(413, {"error": "사진 크기를 확인하세요."})
                body = json.loads(self.rfile.read(size))
                point = body["point"]
                x, y = point["x"], point["y"]
                if not all(type(v) in (float,int) and math.isfinite(v) and 0 <= v < 1 for v in (x, y)):
                    raise ValueError("point")
                header, encoded = body["image"].split(",", 1)
                if header not in {"data:image/png;base64","data:image/jpeg;base64","data:image/webp;base64"}:
                    raise ValueError("image")
                raw = base64.b64decode(encoded, validate=True)
                with Image.open(io.BytesIO(raw)) as img:
                    if img.width * img.height > 16_000_000:
                        raise ValueError("size")
                    rgb = img.convert("RGB")
            except (AttributeError, KeyError, TypeError, ValueError, OSError, binascii.Error, UnidentifiedImageError, Image.DecompressionBombError):
                return self.reply(400, {"error": "원본 사진과 클릭 위치를 확인하세요."})
            started = time.perf_counter()
            try:
                px, py = round(x * (rgb.width-1)), round(y * (rgb.height-1))
                garment = next((item for item in detect(rgb) if item.mask[py, px]), None)
                elapsed = round((time.perf_counter()-started)*1000)
                if garment is None:
                    return self.reply(422, {"error": "누른 위치에서 옷을 찾지 못했습니다. 원본에서 옷을 다시 누르세요."})
                rgb.putalpha(Image.fromarray(garment.mask.astype("uint8")*255))
                output = io.BytesIO()
                rgb.save(output, format="WEBP", quality=90)
                image = base64.b64encode(output.getvalue()).decode("ascii")
            except Exception:
                return self.reply(500, {"error":"팀 모델이 사진을 처리하지 못했습니다."})
            self.reply(200, {"image":"data:image/webp;base64,"+image, "category":garment.df2_class,
                             "label":LABELS.get(garment.df2_class, garment.df2_class), "inference_ms":elapsed})

    with HTTPServer(("127.0.0.1",4180), Handler) as server:
        print("팀 누끼 서버가 127.0.0.1:4180에서 대기합니다.", flush=True)
        server.serve_forever()


if __name__ == "__main__":
    main()
