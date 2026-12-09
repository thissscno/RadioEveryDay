"""Discovery/intent and silent simulated playback regression. Requires Playwright and local Vite."""
import os
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("RADIO_TEST_URL", "http://127.0.0.1:5173/RadioEveryDay/")
ORIGIN = urlsplit(URL).netloc
W, H = int(os.environ.get("RADIO_TEST_WIDTH", 390)), int(os.environ.get("RADIO_TEST_HEIGHT", 844))


def context(browser):
    return browser.new_context(viewport={"width": W, "height": H}, is_mobile=True,
                               has_touch=True, reduced_motion="reduce")


def open_search(page):
    nav = page.get_by_role("navigation", name="音乐浏览")
    expect(nav.get_by_role("button")).to_have_text(["电台", "搜歌"])
    nav.get_by_role("button", name="搜歌").tap()
    expect(page.locator(".sheet-header.compact")).to_be_visible()
    query = page.get_by_role("searchbox", name="搜索关键词")
    expect(query).to_be_visible()
    assert page.locator(".query").bounding_box()["height"] <= 56
    assert page.locator(".sheet-content").bounding_box()["y"] < H * .17
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    return query


def silent(browser):
    demo = context(browser)
    page = demo.new_page()
    page.set_default_timeout(5_000)
    unexpected, errors = [], []

    def offline(route):
        req = route.request
        url = urlsplit(req.url)
        if url.netloc != ORIGIN or url.path.startswith("/api/") or req.resource_type == "media":
            unexpected.append(req.url)
            route.abort()
        else:
            route.continue_()

    page.route("**/*", offline)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("window.audioObjects = 0; window.Audio = new Proxy(window.Audio, "
                         "{construct(target, args) {window.audioObjects++; return Reflect.construct(target, args)}})")
    page.goto(URL + ("?demo=0" if os.environ.get("RADIO_PAGES_PREVIEW") else "?demo=1"))
    expect(page.locator(".station-name")).to_have_text("晴天")
    expect(page.locator(".preview-badge")).to_have_text("静音演示")
    play = page.locator(".main-controls .primary")
    wave = page.locator(".wave-bg span").nth(10)
    timer = page.locator(".time-row span").first
    slider = page.get_by_role("slider", name="播放进度")
    expect(play).to_be_enabled()
    expect(play).to_have_accessible_name("播放")
    expect(timer).to_have_text("0:00")
    expect(page.locator(".time-row span").last).to_have_text("4:29")
    page.emulate_media(reduced_motion="no-preference")
    expect(wave).to_have_css("animation-play-state", "paused")
    play.tap()
    expect(play).to_have_accessible_name("暂停")
    expect(page.locator(".topbar .status")).to_have_text("Playing")
    expect(wave).to_have_css("animation-play-state", "running")
    # Verify visible motion, not merely a toggled CSS class or changing timer.
    matrix = wave.evaluate("el => getComputedStyle(el).transform")
    page.wait_for_function("(m) => getComputedStyle(document.querySelectorAll('.wave-bg span')[10]).transform !== m", arg=matrix)
    expect(timer).not_to_have_text("0:00")
    play.tap()
    expect(play).to_have_accessible_name("播放")
    expect(wave).to_have_css("animation-play-state", "paused")
    frozen = [timer.text_content(), wave.evaluate("el => getComputedStyle(el).transform")]
    page.wait_for_timeout(1100)
    assert frozen == [timer.text_content(), wave.evaluate("el => getComputedStyle(el).transform")]

    # Scrub the actual touch control to the middle. Pausing and scrubbing must
    # not silently resume playback; changing tracks keeps the same transport state.
    slider.tap()
    scrubbed = timer.text_content()
    assert scrubbed.startswith("2:"), scrubbed
    expect(play).to_have_accessible_name("播放")
    page.get_by_role("button", name="下一首", exact=True).tap()
    expect(page.locator(".station-name")).to_have_text("七里香")
    expect(timer).to_have_text("0:00")
    expect(play).to_have_accessible_name("播放")
    play.tap()
    page.get_by_role("button", name="上一首", exact=True).tap()
    expect(page.locator(".station-name")).to_have_text("晴天")
    expect(play).to_have_accessible_name("暂停")
    expect(timer).not_to_have_text("0:00")
    if os.environ.get("RADIO_PLAYING_SCREENSHOT"):
        page.screenshot(path=os.environ["RADIO_PLAYING_SCREENSHOT"])
    # Reduced motion stops artwork animation, not the timer/transport.
    page.emulate_media(reduced_motion="reduce")
    expect(wave).to_have_css("animation-name", "none")
    play.tap()
    expect(page.locator(".topbar .time")).to_have_count(0)
    expect(page.get_by_role("region", name="直播电台")).to_be_visible()
    expect(page.get_by_role("region", name="精选歌单")).to_be_visible()

    # Initially P1 height; browsing should give the results most of this space back.
    full_y = page.locator(".sheet-content").bounding_box()["y"]
    query = open_search(page)
    browse_y = page.locator(".sheet-content").bounding_box()["y"]
    assert full_y - browse_y > H * .10
    rows = page.locator(".track-result")
    expect(rows).to_have_count(4)

    source = page.get_by_role("button", name="音乐来源：网易云", exact=True)
    source.tap()
    radio = page.get_by_role("radio", name="QQ 音乐", exact=True)
    expect(radio).to_be_visible()
    radio.tap()
    source = page.get_by_role("button", name="音乐来源：QQ 音乐", exact=True)
    expect(source).to_have_attribute("aria-expanded", "false")
    source.press("ArrowDown")
    expect(radio).to_be_checked()
    radio.press("ArrowRight")
    expect(page.get_by_role("radio", name="酷狗", exact=True)).to_be_checked()
    page.keyboard.press("Escape")
    expect(page.get_by_role("button", name="音乐来源：酷狗", exact=True)).to_be_focused()

    query.fill("周杰伦")
    expect(rows).to_have_count(2)   # No submit button or Enter needed.
    query.press("Enter")
    expect(query).not_to_be_focused()
    expect(rows).to_have_count(2)
    if os.environ.get("RADIO_SEARCH_SCREENSHOT"):
        page.screenshot(path=os.environ["RADIO_SEARCH_SCREENSHOT"])

    page.get_by_role("button", name="清空搜索").tap()
    expect(query).to_be_focused()
    expect(rows).to_have_count(4)
    query.press("Tab")
    if os.environ.get("RADIO_DISCOVER_SCREENSHOT"):
        page.screenshot(path=os.environ["RADIO_DISCOVER_SCREENSHOT"])
    page.get_by_role("button", name="七里香", exact=False).tap()
    expect(page.locator("h2.station-name")).to_have_text("七里香")
    page.get_by_role("button", name="播放队列", exact=True).tap()
    dialog = page.get_by_role("dialog", name="播放队列")
    expect(dialog).to_be_visible()
    dialog.get_by_role("button", name="十年", exact=False).tap()
    if dialog.is_visible():
        dialog.get_by_role("button", name="关闭").tap()
    expect(page.locator("h2.station-name")).to_have_text("十年")
    page.get_by_role("button", name="收起播放器").tap()
    expect(page.locator("h1")).to_have_text("十年")
    center_button = page.locator(".center-play-btn")
    expect(center_button).to_be_enabled()
    expect(center_button).to_have_accessible_name("暂停")
    expect(page.locator(".topbar .time")).to_be_visible()
    page.emulate_media(reduced_motion="no-preference")
    expect(page.locator(".ripple")).to_be_visible()
    expect(page.locator(".up-next .next-title")).to_have_text(["旅行的意义", "晴天"])
    expect(page.locator(".collapsed-mini-player").get_by_role("button")).to_have_count(1)
    expect(page.get_by_role("button", name="上滑找歌与切台")).to_be_visible()
    center_button.tap()
    expect(center_button).to_have_accessible_name("播放")
    expect(page.locator(".ripple")).to_have_count(0)
    expect(wave).to_have_css("animation-play-state", "paused")
    center_button.tap()
    expect(page.locator(".ripple")).to_be_visible()
    page.emulate_media(reduced_motion="reduce")
    expect(page.locator(".ripple")).to_be_hidden()
    page.get_by_role("button", name="上滑找歌与切台").tap()
    page.get_by_role("navigation").get_by_role("button", name="电台").tap()
    page.get_by_role("region", name="直播电台").get_by_role("button").first.tap()
    expect(page.get_by_role("button", name="播放队列")).to_have_count(0)
    expect(page.get_by_role("button", name="同步歌词")).to_have_count(0)
    expect(page.get_by_role("button", name="下一个电台")).to_be_visible()
    expect(page.get_by_role("slider", name="播放进度")).to_have_count(0)
    expect(play).to_have_accessible_name("暂停")
    expect(page.locator("audio, video")).to_have_count(0)
    assert page.evaluate("window.audioObjects") == 0
    assert not unexpected, unexpected
    assert not errors, errors
    demo.close()


def normal(browser):
    ctx = context(browser)
    page = ctx.new_page()
    page.set_default_timeout(5_000)
    requests, errors = [], []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def mock(route):
        url = urlsplit(route.request.url)
        if url.netloc != ORIGIN:
            return route.abort()
        if not url.path.startswith("/api/music/"):
            return route.continue_()
        if not url.path.endswith("/search"):
            return route.fulfill(status=503, json={"code": 503, "message": "Synthetic offline provider"})
        provider, term = url.path.split("/")[-2], parse_qs(url.query)["keyword"][0]
        requests.append((provider, term))
        track = {"id": 17, "mid": "qq_sample", "name": f"{provider} · {term}", "artists": "测试歌手"}
        route.fulfill(json={"code": 200, "data": [track], "list": [track]})

    page.route("**/*", mock)
    # The stale reply intentionally ignores AbortSignal. Only the newest job may render.
    page.add_init_script("""(() => {
        const fetch = window.fetch.bind(window);
        window.fetch = (url, ...args) => String(url).includes('keyword=old') ?
          new Promise(resolve => { window.finishOld = () => resolve(new Response(JSON.stringify(
              {code:200, data:[{id:1, name:'STALE'}]}),{headers:{'content-type':'application/json'}})); }) :
          fetch(url, ...args);
    })()""")
    page.goto(URL)
    expect(page.get_by_role("heading", name="Lofi Box", level=2)).to_be_visible()
    expect(page.get_by_text("在线歌单暂不可用", exact=False)).to_be_visible()
    query = open_search(page)
    rows = page.locator(".track-result")
    # Live IME must not emit half-composed text or treat a candidate key as submit.
    query.focus()
    query.evaluate("""el => {
      el.dispatchEvent(new CompositionEvent('compositionstart',{bubbles:true}));
      el.value='zhou'; el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true}));
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,isComposing:true}));
    }""")
    page.wait_for_timeout(480)
    assert not requests, requests
    query.evaluate("""el => {
      el.value='周杰伦';
      el.dispatchEvent(new CompositionEvent('compositionend',{bubbles:true,data:'周杰伦'}));
      el.dispatchEvent(new InputEvent('input',{bubbles:true}));
    }""")
    expect(rows).to_have_text(["01netease · 周杰伦测试歌手"])
    query.press("Enter")
    page.wait_for_timeout(450)
    assert requests == [("netease", "周杰伦")], requests

    query.fill("old")
    page.wait_for_function("typeof window.finishOld === 'function'")
    query.fill("new")
    query.press("Enter")
    expect(rows.first).to_contain_text("netease · new")
    page.evaluate("window.finishOld()")
    page.wait_for_timeout(450)
    expect(rows.first).to_contain_text("netease · new")
    page.get_by_role("button", name="音乐来源：网易云").tap()
    page.get_by_role("radio", name="QQ 音乐", exact=True).tap()
    expect(rows.first).to_contain_text("qq · new")
    assert requests == [("netease", "周杰伦"), ("netease", "new"), ("qq", "new")], requests
    assert not errors, errors
    ctx.close()


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"),
                                         args=["--no-sandbox"])
    silent(browser)
    if not os.environ.get("RADIO_PAGES_PREVIEW"):
        normal(browser)
    browser.close()

print("PASS: discovery tabs, compact browsing, source picker, simulated playback/seek/waves/paused/queue/live, zero preview network media/API or audio"
      + ("" if os.environ.get("RADIO_PAGES_PREVIEW") else "; IME/debounce, deduplication, stale reply and live source change"))
