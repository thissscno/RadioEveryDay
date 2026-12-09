"""Offline preview smoke test. Requires Python Playwright and local Vite."""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("RADIO_TEST_URL", "http://127.0.0.1:5173/RadioEveryDay/")
ORIGIN = urlsplit(URL).netloc


def context(browser):
    return browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True,
                               has_touch=True, reduced_motion="reduce")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"),
                                         args=["--no-sandbox"])
    demo = context(browser)
    page = demo.new_page()
    unexpected = []
    errors = []

    def offline(route):
        request = route.request
        parsed = urlsplit(request.url)
        if parsed.netloc != ORIGIN or parsed.path.startswith("/api/") or request.resource_type == "media":
            unexpected.append(request.url)
            route.abort()
        else:
            route.continue_()

    page.route("**/*", offline)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("window.audioObjects = 0; window.Audio = new Proxy(window.Audio, "
                         "{construct(target, args) {window.audioObjects++; return Reflect.construct(target, args)}})")
    page.goto(URL + "?demo=1")
    expect(page.locator("h1")).to_have_text("晴天")
    expect(page.locator(".center-subtitle")).to_have_text("周杰伦 · 叶惠美")
    expect(page.locator(".preview-badge")).to_have_text("静音演示")
    expect(page.locator(".up-next .next-title")).to_have_text(["七里香", "十年"])
    expect(page.locator(".center-play-btn")).to_be_disabled()
    expect(page.locator(".mini-play-btn")).to_be_disabled()
    # Dispatch raw events as well as checking the disabled UI: the demo handler
    # must stay silent even if something calls it directly.
    for selector in [".mini-play-btn", ".center-play-btn"]:
        page.locator(selector).dispatch_event("click")
    page.locator(".mini-controls").get_by_role("button", name="next").tap()
    expect(page.locator("h1")).to_have_text("七里香")
    expect(page.locator(".center-subtitle")).to_have_text("周杰伦 · 七里香")
    expect(page.locator(".up-next .next-title")).to_have_text(["十年", "旅行的意义"])
    page.locator(".mini-controls").get_by_role("button", name="previous").tap()
    expect(page.locator("h1")).to_have_text("晴天")
    page.get_by_role("button", name="展开播放器").tap()
    expect(page.get_by_role("button", name="搜歌")).to_have_count(0)
    expect(page.locator(".main-controls .round-btn").nth(1)).to_be_disabled()
    page.get_by_role("button", name="3. 十年", exact=False).tap()
    expect(page.locator("h2.station-name")).to_have_text("十年")
    expect(page.locator(".station-meta")).to_have_text("陈奕迅 · 黑.白.灰")
    page.get_by_role("button", name="收起播放器").tap()
    expect(page.locator("h1")).to_have_text("十年")
    expect(page.locator(".up-next .next-title")).to_have_text(["旅行的意义", "晴天"])
    assert page.evaluate("window.audioObjects") == 0
    assert not unexpected, unexpected
    assert not errors, errors
    demo.close()

    normal = context(browser)
    page = normal.new_page()
    paths = []

    def mock_normal(route):
        path = urlsplit(route.request.url).path
        if path.startswith("/api/music/"):
            paths.append(path)
            route.fulfill(status=503, json={"code": 503, "message": "Synthetic offline provider"})
        elif urlsplit(route.request.url).netloc == ORIGIN:
            route.continue_()
        else:
            route.abort()

    page.route("**/*", mock_normal)
    page.goto(URL)
    expect(page.get_by_role("heading", name="Lofi Box", level=2)).to_be_visible()
    expect(page.get_by_role("button", name="搜歌")).to_be_visible()
    expect(page.locator(".main-controls .round-btn").nth(1)).to_be_enabled()
    expect(page.get_by_text("在线歌单暂不可用", exact=False)).to_be_visible()
    assert paths and set(paths) == {"/api/music/netease/playlist"}
    normal.close()
    browser.close()

print("PASS: demo metadata, controls and zero API/media/external requests; normal player unchanged")
