"""Offline preview smoke test. Requires Python Playwright and local Vite."""
import os
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("RADIO_TEST_URL", "http://127.0.0.1:5173/RadioEveryDay/")
ORIGIN = urlsplit(URL).netloc


def context(browser):
    return browser.new_context(viewport={"width": int(os.environ.get("RADIO_TEST_WIDTH", 390)),
                                         "height": int(os.environ.get("RADIO_TEST_HEIGHT", 844))}, is_mobile=True,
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
    expect(page.locator(".main-controls .round-btn").nth(1)).to_be_disabled()
    page.get_by_role("button", name="搜歌").tap()
    for name in ["网易云", "QQ 音乐", "酷狗"]:
        expect(page.get_by_role("radio", name=name, exact=True)).to_be_visible()
    expect(page.locator("select")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    thumb = page.locator(".source-thumb")
    expect(thumb).to_have_count(1)
    assert thumb.evaluate("(el) => getComputedStyle(el).transitionDuration") == "0s"
    first_position = thumb.bounding_box()["x"]
    page.get_by_role("radio", name="QQ 音乐", exact=True).tap()
    expect(page.get_by_role("radio", name="QQ 音乐", exact=True)).to_be_checked()
    middle_position = thumb.bounding_box()["x"]
    assert middle_position > first_position + 30
    page.get_by_role("radio", name="QQ 音乐", exact=True).press("ArrowRight")
    expect(page.get_by_role("radio", name="酷狗", exact=True)).to_be_checked()
    assert thumb.bounding_box()["x"] > middle_position + 30
    query = page.get_by_role("searchbox", name="搜索关键词")
    query.fill("周杰伦")
    query.press("Enter")
    expect(page.get_by_role("button", name="七里香", exact=False)).to_be_visible()
    if os.environ.get("RADIO_SEARCH_SCREENSHOT"):
        page.screenshot(path=os.environ["RADIO_SEARCH_SCREENSHOT"])
    page.get_by_role("button", name="七里香", exact=False).tap()
    expect(page.locator("h2.station-name")).to_have_text("七里香")
    page.get_by_role("button", name="队列").tap()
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
    navigation = page.get_by_role("navigation", name="音乐浏览")
    expect(navigation.get_by_role("button")).to_have_text(["电台", "队列", "搜歌", "歌词"])
    current_tab = navigation.get_by_role("button", name="搜歌")
    current_tab.tap()
    expect(current_tab).to_have_attribute("aria-pressed", "true")
    query = page.get_by_role("searchbox", name="搜索关键词")
    filters = page.get_by_role("group", name="音乐来源")
    expect(filters.get_by_role("radio", name="网易云")).to_be_checked()
    expect(query).to_be_visible()
    tab_box, query_box, filter_box = [item.bounding_box() for item in [current_tab, query, filters]]
    assert tab_box["y"] + tab_box["height"] <= query_box["y"]
    assert query_box["y"] + query_box["height"] <= filter_box["y"]
    if os.environ.get("RADIO_HIERARCHY_SCREENSHOT"):
        page.screenshot(path=os.environ["RADIO_HIERARCHY_SCREENSHOT"])
    assert paths and set(paths) == {"/api/music/netease/playlist"}
    normal.close()
    browser.close()

print("PASS: demo metadata, touch/keyboard source picker, silent search and zero API/media/external requests; normal player unchanged")
