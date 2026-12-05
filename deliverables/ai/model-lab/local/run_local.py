"""기존 4060 설치 환경에서 시험 API와 워커를 실행한다."""
import argparse
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import sys
import time
import urllib.request

ROOT = Path(__file__).resolve().parent
ORIGIN = "http://127.0.0.1:18766"


def start(kit):
    import msvcrt

    node = shutil.which("node")
    if not node or subprocess.run([node, "-e", "require('node:sqlite')"], capture_output=True).returncode:
        raise SystemExit("Node.js 22.13 이상 LTS를 설치한 뒤 새 창에서 실행하세요.")
    gpu = subprocess.check_output(["nvidia-smi", "--query-gpu=name", "--format=csv,noheader"], text=True)
    if "4060" not in gpu:
        raise SystemExit("대상 RTX 4060을 확인하세요.")
    sys.path.insert(0, str(kit / "ai-tester"))
    import vercel_worker as worker

    if not worker.REFERENCE.is_file() or not worker.active_sha():
        raise SystemExit("기존 설치 폴더와 등록한 모델을 확인하세요.")
    # 기존 등록 모델과 기준 사진을 사용한다. Vercel에 보낼 결과 파일은 별도로 유지한다.
    data = worker.DATA
    with (data / "vercel-worker.lock").open("a+b") as guard:
        guard.seek(0)
        try:
            msvcrt.locking(guard.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            raise SystemExit("기존 4060 연결 창에서 Ctrl+C를 누른 뒤 다시 실행하세요.")
        worker.DATA = data / "local-lab"
        worker.DATA.mkdir(exist_ok=True)
        worker.OUTBOX = worker.DATA / "pending-result.json"
        worker.SERVICE = ORIGIN + "/api/lab?action="
        key = secrets.token_urlsafe(48)
        env = {**os.environ, "LOCAL_WORKER_KEY": key, "LOCAL_LAB_DB": str(worker.DATA / "lab.sqlite"),
               "LOCAL_LAB_PORT": "18766"}
        server = subprocess.Popen([node, str(ROOT / "server.mjs")], env=env)
        try:
            for _ in range(50):
                if server.poll() is not None:
                    raise SystemExit("로컬 시험 API가 종료됐습니다. 포트 18766 사용 여부를 확인하세요.")
                try:
                    request = urllib.request.Request(ORIGIN + "/worker/ready", headers={"Authorization":"Bearer " + key})
                    with urllib.request.urlopen(request, timeout=1):
                        break
                except OSError:
                    time.sleep(.15)
            else:
                raise SystemExit("로컬 시험 API 시작 시간을 초과했습니다.")

            class WorkerClock:
                def __getattr__(self, name):
                    return getattr(time, name)

                def sleep(self, seconds):
                    if seconds != 18:
                        return time.sleep(seconds)
                    request = urllib.request.Request(ORIGIN + "/worker/wait", headers={"Authorization":"Bearer " + key})
                    with urllib.request.urlopen(request, timeout=25) as response:
                        response.read()

            worker.time = WorkerClock()
            print("로컬 시험실", ORIGIN, flush=True)
            worker.serve(key)
        finally:
            server.terminate()
            server.wait()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("kit", type=Path)
    start(parser.parse_args().kit.resolve())
