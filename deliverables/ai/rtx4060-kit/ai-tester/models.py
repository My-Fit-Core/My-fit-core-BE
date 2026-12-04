"""실험 모델은 실행 시점에 하나씩 적재한다."""

import base64
import io
import time
from PIL import Image, ImageDraw

MODELS = {
    "detect": "valentinafevu/yolos-fashionpedia",
    "segment": "facebook/sam2.1-hiera-tiny",
    "fashion": "patrickjohncyh/fashion-clip",
    "marqo": "Marqo/marqo-fashionSigLIP",
}
REVISIONS = dict(
    detect="0cfdb77c01cfbf0838b940ecff9c572f84c9d4f4",
    segment="de431c4043854a71d8101e17995dfe596bf101a5",
    fashion="7e3ba62ce16b379a1ab479346b66f192e76f51b7",
    marqo="c56244cc94f92419e8369fa71efdaf403b124ce8",
)
PARTS = set(
    "hood collar lapel epaulette sleeve pocket neckline buckle zipper applique bead bow flower fringe ribbon rivet ruffle sequin tassel".split()
)
LABELS = {
    "종류": ["jacket", "shirt", "pants", "dress", "shoe", "bag"],
    "무늬": ["solid", "striped", "checked", "floral"],
    "외관": ["denim", "leather-like", "knitted", "satin-like"],
}

# 대분류·소분류는 AI 설정 기준이다. 제안 후보는 별도 실험에서만 사용한다.
CANDIDATE_SETS = {
    "AI 소분류 · 12월 2일": {
        "상의 소분류": ["tshirt", "shirt", "blouse", "knit", "hoodie", "sweatshirt", "sleeveless", "inner_tshirt", "sleeveless_inner"],
        "하의 소분류": ["jeans", "slacks", "shorts", "mini_skirt", "midi_skirt", "long_skirt"],
        "원피스 소분류": ["mini_dress", "long_dress"],
        "아우터 소분류": ["jacket", "blazer", "coat", "cardigan", "padding"],
        "신발 소분류": ["sneakers", "flats", "loafers", "heels", "boots", "sandals"],
        "가방 소분류": ["shoulder_bag", "tote_bag", "backpack", "crossbody_bag"],
        "액세서리 소분류": ["hat", "scarf", "jewelry"],
    },
    "가방·모자·액세서리 · 제안 비교": {
        "가방 후보": ["shoulder_bag", "tote_bag", "backpack", "crossbody_bag", "mini_bag", "bucket_bag", "waist_bag", "clutch"],
        "모자 후보": ["baseball_cap", "bucket_hat", "beanie", "beret", "wide_brim_hat"],
        "액세서리 후보": ["scarf", "muffler", "belt", "leg_warmers", "tights", "socks", "eyewear", "jewelry"],
    },
}


def candidate_prompt(word, group):
    if any(group in groups for groups in CANDIDATE_SETS.values()):
        names = {
            "knit": "knit top", "sleeveless": "sleeveless top",
            "inner_tshirt": "layering T-shirt", "sleeveless_inner": "sleeveless undershirt",
            "padding": "padded coat", "muffler": "warm winter scarf", "clutch": "clutch bag",
        }
        return "a product photo of " + names.get(word, word.replace("_", " "))
    return "a photo of a " + word + " garment"


def png(image):
    buf = io.BytesIO()
    image.save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


def decode_mask(value, size):
    raw = base64.b64decode(value, validate=True)
    with Image.open(io.BytesIO(raw)) as src:
        if src.format != "PNG" or src.size != size:
            raise ValueError("원본과 같은 크기의 PNG 마스크가 필요합니다.")
        return src.convert("L").point(lambda p: 255 if p >= 128 else 0)


class Engine:
    def __init__(self, mode):
        self.mode = mode
        self.loaded = None
        self.model = self.processor = None
        self.revisions = {}
        self.used = set()
        self.loads = []
        self.device = "cuda"
        self.features = None

    def load(self, kind):
        started = time.perf_counter()
        self.used.add(kind)
        if self.loaded == kind:
            self.loads.append(dict(model=kind, cached=True, seconds=0))
            return
        import gc
        import torch
        from huggingface_hub import snapshot_download
        from pathlib import Path

        if self.device == "cuda" and not torch.cuda.is_available():
            raise RuntimeError("CUDA 장치를 사용할 수 없습니다.")
        self.loaded = self.model = self.processor = self.features = None
        gc.collect()
        torch.cuda.empty_cache()
        weights = {
            "detect": "pytorch_model.bin",
            "segment": "model.safetensors",
            "fashion": "model.safetensors",
            "marqo": "open_clip_model.safetensors",
        }
        path = snapshot_download(
            MODELS[kind],
            revision=REVISIONS[kind],
            allow_patterns=["*.json", "*.txt", "*.model", weights[kind]],
            ignore_patterns=["onnx/*"],
        )
        self.revisions[kind] = Path(path).name
        if kind == "marqo":
            import open_clip

            # local-dir: loads the pinned OpenCLIP config and preprocessing.
            name = "local-dir:" + str(path)
            self.model, _, self.processor = open_clip.create_model_and_transforms(name)
            self.tokenizer = open_clip.get_tokenizer(name)
        else:
            from transformers import (
                AutoImageProcessor,
                AutoModelForObjectDetection,
                AutoProcessor,
                CLIPModel,
                Sam2Model,
                Sam2Processor,
            )

            if kind == "detect":
                self.processor = AutoImageProcessor.from_pretrained(path)
                self.model = AutoModelForObjectDetection.from_pretrained(path)
            else:
                processor_cls = Sam2Processor if kind == "segment" else AutoProcessor
                self.processor = processor_cls.from_pretrained(path)
                cls = Sam2Model if kind == "segment" else CLIPModel
                self.model = cls.from_pretrained(path)
        self.model.to("cuda").eval()
        self.loaded = kind
        self.loads.append(
            dict(
                model=kind,
                cached=False,
                seconds=round(time.perf_counter() - started, 4),
            )
        )

    def detect(self, img, threshold, parts):
        w, h = img.size
        if self.mode == "demo":
            return [("예제 의류", [w // 6, h // 8, 5 * w // 6, 7 * h // 8], None)]
        import torch

        self.load("detect")
        with torch.inference_mode():
            data = self.processor(images=img, return_tensors="pt").to("cuda")
            output = self.model(**data)
            res = self.processor.post_process_object_detection(
                output, threshold=threshold, target_sizes=[(h, w)]
            )[0]
        rows = []
        for box, idx, score in zip(res["boxes"], res["labels"], res["scores"]):
            label = self.model.config.id2label[int(idx)]
            if parts or label not in PARTS:
                x, y, X, Y = box.tolist()
                rect = [
                    max(0, int(x)),
                    max(0, int(y)),
                    min(w, int(X + 1)),
                    min(h, int(Y + 1)),
                ]
                if rect[2] > rect[0] and rect[3] > rect[1]:
                    rows.append((label, rect, float(score)))
        return rows

    def segment(self, img, box, points, key):
        if self.mode == "demo":
            mask = Image.new("L", img.size)
            draw = ImageDraw.Draw(mask)
            draw.rectangle(box, fill=255)
            r = max(4, min(img.size) // 14)
            for x, y, keep in points:
                draw.ellipse((x - r, y - r, x + r, y + r), fill=255 if keep else 0)
            return mask
        import torch

        self.load("segment")
        prompts = {"input_boxes": [[box]]}
        if points:
            prompts.update(
                input_points=[[[p[:2] for p in points]]],
                input_labels=[[[p[2] for p in points]]],
            )
        with torch.inference_mode():
            data = self.processor(images=img, return_tensors="pt", **prompts).to("cuda")
            pixels = data.pop("pixel_values")
            original = data.pop("original_sizes")
            if not self.features or self.features[0] != key:
                self.features = (key, self.model.get_image_embeddings(pixels))
            output = self.model(
                image_embeddings=self.features[1], multimask_output=False, **data
            )
            masks = self.processor.post_process_masks(
                output.pred_masks.cpu(),
                original.cpu() if hasattr(original, "cpu") else original,
            )[0]
            return Image.fromarray(
                masks.reshape(-1, img.height, img.width)[0].numpy().astype("uint8")
                * 255
            )

    def tags(self, img, box, mask, kind, groups):
        crop = img.crop(box)
        if mask:
            crop = Image.composite(
                crop, Image.new("RGB", crop.size, "white"), mask.crop(box)
            )
        if self.mode == "demo":
            return {}, []
        import torch

        self.load(kind)
        ranks = {}
        with torch.inference_mode():
            if kind == "marqo":
                vec = self.model.encode_image(
                    self.processor(crop).unsqueeze(0).to("cuda")
                )
            else:
                pixels = self.processor(
                    images=crop, return_tensors="pt"
                ).pixel_values.to("cuda")
                vec = self.model.get_image_features(pixel_values=pixels)
            vec = torch.nn.functional.normalize(vec, dim=-1)
            for group, words in groups.items():
                prompts = [candidate_prompt(word, group) for word in words]
                if kind == "marqo":
                    feat = self.model.encode_text(self.tokenizer(prompts).to("cuda"))
                else:
                    tokens = self.processor(
                        text=prompts, padding=True, return_tensors="pt"
                    ).to("cuda")
                    feat = self.model.get_text_features(**tokens)
                scores = (vec @ torch.nn.functional.normalize(feat, dim=-1).T)[
                    0
                ].tolist()
                ranks[group] = sorted(zip(words, scores), key=lambda r: -r[1])[:3]
        return ranks, vec[0].tolist()
