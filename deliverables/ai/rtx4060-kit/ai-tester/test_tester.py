"""모의 추론을 사용하는 테스터 회귀 시험. httpx가 필요하다."""

import io
import tempfile
import threading
import time
import unittest
import uuid
import zipfile
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from PIL import Image
import app


class Tester(unittest.TestCase):
    def setUp(self):
        folder = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.object(app, "DATA", Path(folder)))
        self.enterContext(patch.object(app, "TEAM", True))
        self.enterContext(patch.object(app, "supervise", app.worker))
        self.client = self.enterContext(TestClient(app.app))
        self.client.headers.update(
            {"tailscale-user-login": "tester-a", "x-tester-request": "1"}
        )
        self.api = app.api
        img = Image.new("RGB", (32, 40), "navy")
        buf = io.BytesIO()
        img.save(buf, "PNG")
        self.photo = buf.getvalue()
        self.asset = self.upload()

    def upload(self):
        r = self.client.post(
            self.api + "/assets", files={"file": ("shirt.png", self.photo, "image/png")}
        )
        self.assertEqual(r.status_code, 200, r.text)
        return r.json()["id"]

    def start(self, combo="S2", assets=None, **kwargs):
        inputs = assets or [self.asset]
        body = dict(
            nonce=uuid.uuid4().hex,
            assets=inputs,
            combo=combo,
            boxes={a: [0, 0, 24, 32] for a in inputs},
        )
        return self.client.post(self.api + "/experiments", json=body | kwargs)

    def wait(self, key, state="review"):
        for _ in range(120):
            j = self.client.get(self.api + "/experiments/" + key).json()
            if j["state"] == state:
                return j
            if j["state"] == "failed":
                self.fail(j["error"])
            time.sleep(0.025)
        self.fail(j["state"])

    def act(self, key, action, **fields):
        return self.client.post(
            self.api + "/experiments/" + key + "/" + action, json=fields
        )

    def test_seven_combinations_and_zip(self):
        for combo in sorted(app.COMBOS):
            with self.subTest(combo=combo):
                key = self.start(combo).json()["id"]
                j = self.wait(key)
                i = j["items"][0]
                self.assertEqual(
                    self.act(
                        key, "edit", item=i["id"], revision=0, category="상의"
                    ).status_code,
                    200,
                )
                if combo.startswith("P"):
                    self.assertEqual(self.act(key, "finalize").status_code, 409)
                    self.act(key, "classify")
                    self.wait(key)
                self.assertEqual(self.act(key, "finalize").status_code, 200)
                self.assertEqual(self.act(key, "finalize").status_code, 200)
                zipdata = self.client.get(self.api + "/experiments/" + key + "/export")
                with zipfile.ZipFile(io.BytesIO(zipdata.content)) as z:
                    self.assertIn("experiment.json", z.namelist())
                    if combo[0] in "SP":
                        with Image.open(z.open(i["id"] + ".png")) as out:
                            self.assertEqual(out.mode, "RGBA")

    def test_personal_and_shared_access(self):
        key = self.start().json()["id"]
        i = self.wait(key)["items"][0]
        self.act(key, "edit", item=i["id"], revision=0, category="상의")
        self.act(key, "finalize")
        route = self.api + "/experiments/" + key
        h = {"tailscale-user-login": "tester-b"}
        for path in [route, route + "/export", self.api + "/assets/" + self.asset]:
            self.assertEqual(self.client.get(path, headers=h).status_code, 404)
        self.act(key, "share", shared=True)
        self.assertEqual(self.client.get(route + "/export", headers=h).status_code, 200)
        self.assertEqual(
            self.client.post(route + "/delete", headers=h, json={}).status_code, 404
        )
        self.act(key, "share", shared=False)
        self.assertEqual(self.client.get(route + "/export", headers=h).status_code, 404)
        self.assertEqual(
            self.client.get(route, headers={"tailscale-user-login": ""}).status_code,
            401,
        )

    def test_team_release_review_export_and_version(self):
        self.assertEqual(self.start("T1").status_code, 409)
        self.assertNotIn("T1", self.client.get(self.api + "/capabilities").json()["combos"])
        sha = "a" * 40
        self.enterContext(patch.object(app, "active_team_sha", return_value=sha))
        mask = app.png(Image.new("L", (32, 40), 255))
        output = dict(model="team-test", peak=123, errors=["두 번째 옷 태깅 실패"],
                      items=[dict(box=[0, 0, 32, 40], mask=mask, category="원피스",
                                  prediction=dict(category="dress", subcategory="long_dress"))])
        run = self.enterContext(patch.object(app.team_model, "run_registered", return_value=output))
        self.assertIn("T1", self.client.get(self.api + "/capabilities").json()["combos"])
        key = self.start("T1").json()["id"]
        j = self.wait(key)
        self.assertEqual(run.call_args.args[0], sha)
        self.assertEqual((j["team_sha"], j["peak_vram_bytes"]), (sha, 123))
        self.assertEqual(j["team_warnings"], output["errors"])
        item = j["items"][0]
        self.assertEqual(item["category"], "원피스")
        self.assertEqual(self.act(key, "refine", item=item["id"], revision=0).status_code, 409)
        self.assertEqual(self.act(key, "edit", item=item["id"], revision=0,
                                  category="원피스", mask=mask).status_code, 200)
        self.assertEqual(self.act(key, "finalize").status_code, 200)
        data = self.client.get(self.api + "/experiments/" + key + "/export")
        with zipfile.ZipFile(io.BytesIO(data.content)) as archive:
            self.assertIn(item["id"] + ".png", archive.namelist())

    def test_team_registration_keeps_previous_version_on_partial_result(self):
        team = app.team_model
        store = app.DATA / "releases"
        self.enterContext(patch.object(team, "STORE", store))
        self.enterContext(patch.object(team, "checkout_sha", side_effect=["a" * 40, "b" * 40]))
        output = dict(items=[{}], device="test", errors=[])
        self.enterContext(patch.object(team, "infer_release", side_effect=[
            output, output | {"errors": ["부분 실패"]},
        ]))
        team.register(app.DATA, Path(__file__), Path("photo.png"))
        with self.assertRaises(ValueError):
            team.register(app.DATA, Path(__file__), Path("photo.png"))
        self.assertEqual(team.active_sha(), "a" * 40)
        self.assertFalse((store / ("b" * 40 + ".json")).exists())

    def test_points_do_not_replace_saved_mask(self):
        key = self.start().json()["id"]
        i = self.wait(key)["items"][0]
        fields = dict(item=i["id"], revision=0)
        self.act(key, "refine", **fields, box=i["box"], points=[[10, 10, 0]])
        after = self.wait(key)["items"][0]
        self.assertNotEqual(i["auto"], after["candidate"])
        self.assertEqual(i["mask"], after["mask"])
        self.assertEqual(
            self.act(key, "edit", **fields, accept_candidate=True).status_code, 200
        )
        self.assertEqual(
            self.act(key, "edit", **fields, mask=i["auto"]).status_code, 409
        )

    def test_queue_lock_cancel_and_retry(self):
        entered = threading.Event()
        release = threading.Event()

        def detect(*_):
            entered.set()
            release.wait(5)
            return []

        with patch.object(app.engine, "detect", detect):
            key = self.start(nonce="repeat").json()["id"]
            self.assertTrue(entered.wait(3))
            self.assertEqual(self.start(nonce="repeat").json()["id"], key)
            self.assertEqual(self.start().status_code, 409)
            self.client.headers["tailscale-user-login"] = "tester-b"
            asset = self.upload()
            second = self.start(assets=[asset]).json()["id"]
            self.assertEqual(self.act(second, "cancel").status_code, 200)
            self.wait(second, "cancelled")
            self.client.headers["tailscale-user-login"] = "tester-a"
            self.act(key, "cancel")
            release.set()
            self.assertEqual(self.wait(key, "cancelled")["items"], [])
        self.wait(self.start().json()["id"])

    def test_bad_files_and_missing_detections(self):
        r = self.client.post(self.api + "/assets", files={"file": ("bad.heic", b"bad")})
        self.assertEqual(r.status_code, 422)
        self.assertEqual(self.start(threshold=4).status_code, 422)
        with patch.object(app.engine, "detect", return_value=[]):
            key = self.start().json()["id"]
            self.assertFalse(self.wait(key)["items"])
            self.assertEqual(self.act(key, "finalize").status_code, 422)
            self.assertEqual(
                self.act(key, "add", asset=self.asset, box=[0, 0, 20, 20]).status_code,
                200,
            )

    def test_rankings_and_identical_input(self):
        def save_run(combo, new_asset=False):
            key = self.start(
                combo, assets=[self.upload() if new_asset else self.asset]
            ).json()["id"]
            item = self.wait(key)["items"][0]
            self.act(key, "edit", item=item["id"], revision=0, category="상의")
            self.act(key, "finalize")
            with app.db(True) as conn:
                j = app.read_job(conn, key)
                j["models"]["fashion" if combo == "E1" else "marqo"] = (
                    "fixture-revision"
                )
                j["items"][0]["vector"] = [1.0, 0.0]
                app.save(conn, j)
            return key, item["id"]

        matching, _ = save_run("E1", True)
        save_run("E2")
        first, target = save_run("E1")
        root = self.api + "/experiments/" + first
        rows = self.client.get(root + "/similar/" + target).json()
        self.assertEqual([h["id"] for h in rows], [matching])
        self.assertEqual(len(self.client.get(root + "/comparison").json()), 3)

    def test_restart_marks_incomplete_job(self):
        key = self.start().json()["id"]
        self.wait(key)
        with app.db(True) as conn:
            j = app.read_job(conn, key)
            j["state"] = "running"
            app.save(conn, j)
        with TestClient(app.app):
            self.assertEqual(self.wait(key, "interrupted")["assets"], [self.asset])

    def test_two_photos_and_failure(self):
        key = self.start(assets=[self.asset, self.upload()]).json()["id"]
        self.assertEqual(len(self.wait(key)["items"]), 2)
        with patch.object(
            app.engine, "detect", side_effect=RuntimeError("out of memory")
        ):
            key = self.start().json()["id"]
            self.assertIn("out of memory", self.wait(key, "failed")["error"])
        self.wait(self.start().json()["id"])


if __name__ == "__main__":
    unittest.main()
