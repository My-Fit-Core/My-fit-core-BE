"""팀 저장소의 실제 분석 계약과 테스터의 마스크 좌표를 GPU 없이 대조한다."""

import base64
import io
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace

from PIL import Image
import team_model


def main(repo):
    import numpy as np

    sys.path.insert(0, str(repo.resolve()))
    from app.pipeline.analyze import run_analysis
    from app.schemas import AnalyzeRequest, MAX_ITEMS

    def detect(image, max_items):
        assert image.size == (2048, 1024)
        mask = np.zeros((1024, 2048), dtype=bool)
        mask[128:768, 256:1024] = True
        mask[256:384, 512:640] = False
        return [SimpleNamespace(bbox=(256, 128, 1024, 768), mask=mask,
                                df2_class="long_sleeved_dress")]

    def tag(*args, category, **kwargs):
        return SimpleNamespace(category=category, subcategory="long_dress", pattern="solid",
                               category_candidates=[], style_scores=[], fit=None,
                               off_shoulder=None, sleeve=None, material=None, details=[], embedding=None)

    def analyze(req, fetch, upload):
        return run_analysis(req, fetch, upload, detect=detect, tag=tag, colors=lambda *_: [])

    with tempfile.TemporaryDirectory() as tmp:
        photo = Path(tmp) / "dress.jpg"
        Image.new("RGB", (4096, 2048), "navy").save(photo)
        result = team_model.analyze_photo(photo, analyze, AnalyzeRequest, MAX_ITEMS)
    assert not result["errors"], result["errors"]
    item, = result["items"]
    assert item["category"] == "원피스" and item["prediction"]["subcategory"] == "long_dress"
    assert item["box"] == [512, 256, 2048, 1536]
    with Image.open(io.BytesIO(base64.b64decode(item["mask"]))) as mask:
        assert mask.size == (4096, 2048) and list(mask.getbbox()) == item["box"]
        assert mask.getpixel((1050, 540)) == 0
    print("팀 분석 계약, 원피스 분류, 원본 마스크 좌표 확인")


if __name__ == "__main__":
    main(Path(sys.argv[1]))
