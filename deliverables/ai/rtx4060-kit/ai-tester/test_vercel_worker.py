"""실제 GPU 설치 전에 자동 갱신과 결과 재전송 규칙을 검사한다."""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError

import vercel_worker as w


class StopLoop(BaseException):
    pass


class WorkerTest(unittest.TestCase):
    def check_update(self, existing, target, fail=False):
        phases = []
        installs = []

        def install(sha):
            installs.append(sha)
            if fail:
                raise ValueError("기준 사진 실패")

        def post(key, action, body):
            if action == "claim":
                raise StopLoop()
            phases.append((body["phase"], body["versions"]))
            return {}

        with (patch.object(w, "post", post), patch.object(w, "install", install),
              patch.object(w, "branch_head", return_value=target), patch.object(w, "trial_prs", return_value=[]),
              patch.object(w, "published_versions", return_value=[existing]),
              patch.object(w, "active_sha", return_value=existing),
              patch.object(w, "flush_result"), patch.object(w.threading, "Thread")):
            with self.assertRaises(StopLoop):
                w.serve("fixture")
        return installs, phases

    def test_merged_commit_installs_once(self):
        installs, phases = self.check_update("a"*40, "b"*40)
        self.assertEqual(installs, ["b"*40])
        self.assertEqual([phase for phase, _ in phases], ["installing", "ready"])

    def test_ready_commit_skips_install(self):
        installs, phases = self.check_update("a"*40, "a"*40)
        self.assertEqual(installs, [])
        self.assertEqual(phases[0][0], "ready")

    def test_pr_source_and_opt_in(self):
        pr = dict(draft=False, base={"ref":"develop"}, labels=[],
                  head={"repo":{"full_name":"My-Fit-Core/My-fit-core-ai"},"sha":"a"*40,"ref":"model-test/new"})
        self.assertTrue(w.eligible_pr(pr))
        pr["head"]["ref"] = "feature"
        self.assertFalse(w.eligible_pr(pr))
        pr["labels"] = [{"name":"model-test"}]
        self.assertTrue(w.eligible_pr(pr))
        pr["head"]["repo"] = {"full_name":"elsewhere/fork"}
        self.assertFalse(w.eligible_pr(pr))

    def test_pr_registration_preserves_active(self):
        import team_model
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            active = root / "active"
            active.write_text("a"*40)
            with (patch.object(team_model,"STORE",root), patch.object(team_model,"checkout_sha",return_value="b"*40),
                  patch.object(team_model,"infer_release",return_value={"errors":[],"model":"m1+m2","device":"fixture","items":[{}]})):
                team_model.register(root, root, root, pr=42)
            self.assertEqual(active.read_text(),"a"*40)
            record = json.loads((root / ("b"*40 + ".json")).read_text())
            self.assertEqual((record["pr"], record["model"]),(42,"m1+m2"))

    def test_failed_candidate_keeps_previous_version(self):
        installs, phases = self.check_update("a"*40, "b"*40, fail=True)
        self.assertEqual(installs, ["b"*40])
        self.assertEqual(phases[-1], ("error", ["a"*40]))

    def test_network_failure_preserves_receipt(self):
        with tempfile.TemporaryDirectory() as folder:
            pending = Path(folder) / "result.json"
            pending.write_text(json.dumps({"id":"test"}))
            with patch.object(w, "OUTBOX", pending):
                with patch.object(w, "post", side_effect=TimeoutError), self.assertRaises(TimeoutError):
                    w.flush_result("fixture")
                self.assertTrue(pending.exists())
                with patch.object(w, "post", return_value={"ok":True}):
                    w.flush_result("fixture")
                self.assertFalse(pending.exists())

    def test_expired_receipt_releases_worker(self):
        with tempfile.TemporaryDirectory() as folder:
            pending = Path(folder) / "result.json"
            pending.write_text(json.dumps({"id":"test"}))
            with (patch.object(w, "OUTBOX", pending),
                  patch.object(w, "post", side_effect=HTTPError("", 409, "expired", {}, None))):
                w.flush_result("fixture")
            self.assertFalse(pending.exists())


if __name__ == "__main__":
    unittest.main()
