"""실행 중인 로컬 모의 서버에서 모바일 검수 흐름을 시험한다."""

import json
import os
import zipfile
from playwright.sync_api import sync_playwright, expect


def main():
    base = os.environ.get("TESTER_URL", "http://127.0.0.1:8765")
    with sync_playwright() as p:
        browser = p.chromium.launch(
            channel=os.environ.get("TESTER_BROWSER", "msedge"),
            args=[
                "--use-fake-device-for-media-stream",
                "--use-fake-ui-for-media-stream",
            ],
        )
        context = browser.new_context(
            base_url=base,
            viewport={"width": 390, "height": 844},
            is_mobile=True,
            has_touch=True,
            permissions=["camera"],
        )
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto("/")
        expect(page.locator("#mode")).to_have_text("모의 추론")
        expect(page.locator(".card")).to_have_count(7)
        page.get_by_role("button", name="전체 흐름 · Marqo", exact=False).click()
        page.locator("summary").filter(has_text="실험 설정").click()
        page.locator("#candidateSet").select_option(label="가방·모자·액세서리 · 제안 비교")
        groups = json.loads(page.locator("#groups").input_value())
        assert [len(options) for options in groups.values()] == [8, 5, 8]
        page.locator("#shoot").click()
        page.wait_for_function("document.getElementById('video').videoWidth>0")
        page.locator("#snap").click()
        expect(page.locator("#photos button")).to_have_count(1)
        assert page.locator("#video").evaluate("v=>!v.srcObject")
        page.reload()
        expect(page.locator("#photos button")).to_have_count(1)
        assert json.loads(page.locator("#groups").input_value()) == groups
        page.locator("#run").click()
        expect(page.locator("#category")).to_be_visible()
        page.locator("#category").select_option("상의")
        expect(page.locator("#items button")).to_contain_text("상의")
        page.get_by_role("button", name="지우개", exact=True).click()
        editor = page.locator("#editor")
        editor.scroll_into_view_if_needed()
        bounds = editor.bounding_box()
        page.mouse.click(
            bounds["x"] + bounds["width"] / 2, bounds["y"] + bounds["height"] / 2
        )
        page.locator("#saveMask").click()
        page.wait_for_function("!document.getElementById('review').inert")
        page.reload()
        expect(page.locator("#category")).to_have_value("상의")
        page.get_by_role("button", name="속성 분석", exact=True).click()
        expect(page.locator("#category")).to_be_visible()
        page.get_by_role("button", name="검수 결과 저장", exact=True).click()
        expect(page.locator("#results h2")).to_have_text("검수 결과")
        assert page.evaluate(
            "document.documentElement.scrollWidth <= window.innerWidth"
        )
        with page.expect_download() as event:
            page.locator("#jobTools a").click()
        with zipfile.ZipFile(event.value.path()) as z:
            j = json.loads(z.read("experiment.json"))
            assert j["groups"] == groups
            item = j["items"][0]
            assert 0 < item["mask_iou"] < 1 and item["brush_count"] == 1
            assert item["id"] + "-auto.png" in z.namelist()
        page.locator("#jobTools select").select_option("P1")
        page.get_by_role("button", name="같은 입력으로 다시 실행").click()
        expect(page.locator("#experimentName")).to_have_text("전체 흐름 · FashionCLIP")
        expect(page.locator("#photos button")).to_have_count(1)
        assert not errors, errors
        print("모바일 촬영, 복구, 편집, 저장, ZIP, 조합 변경 통과")
        browser.close()


if __name__ == "__main__":
    main()
