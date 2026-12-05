"""집 GPU에서 모델 가중치와 이미지 처리 경로를 확인한다."""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageOps

from models import Engine, LABELS


def main():
    import torch

    parser = argparse.ArgumentParser()
    parser.add_argument("photo", nargs="?", type=Path)
    args = parser.parse_args()
    if not torch.cuda.is_available():
        raise SystemExit(
            "CUDA 장치를 찾을 수 없습니다. PyTorch 설치와 드라이버를 확인하세요."
        )
    device = torch.cuda.get_device_properties(0)
    print(
        f"{device.name} · {device.total_memory / 2**30:.1f} GiB · CUDA {torch.version.cuda}",
        flush=True,
    )
    if args.photo:
        with Image.open(args.photo) as src:
            img = ImageOps.exif_transpose(src).convert("RGB")
    else:
        img = Image.new("RGB", (256, 256), "white")
        ImageDraw.Draw(img).rectangle((64, 32, 192, 224), fill="navy")
    engine = Engine("cuda")
    rows = engine.detect(img, 0.5, False)
    box = rows[0][1] if rows else [0, 0, img.width, img.height]
    print(f"YOLOS 검출 {len(rows)}개", flush=True)
    mask = engine.segment(img, box, [], "smoke")
    assert mask.size == img.size
    mask = engine.segment(img, box, [[img.width // 2, img.height // 2, 1]], "smoke")
    print("SAM 박스와 점 입력 정상", flush=True)
    for kind in ("fashion", "marqo"):
        ranks, vec = engine.tags(img, box, mask, kind, LABELS)
        assert (
            len(vec) and all(ranks.values()) and abs(sum(v * v for v in vec) - 1) < 0.01
        )
        print(kind, len(vec), engine.revisions[kind], flush=True)
    print("모델 4개의 실행을 확인했습니다.")


if __name__ == "__main__":
    main()
