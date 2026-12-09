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
    page.set_default_timeout(6_000)
    unexpected, errors = [], []

    def offline(route):
        req, url = route.request, urlsplit(route.request.url)
        if url.netloc != ORIGIN or "/api/" in url.path or req.resource_type == "media":
            unexpected.append(req.url)
            route.abort()
        else:
            route.continue_()

    page.route("**/*", offline)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("window.audioObjects = 0; window.Audio = new Proxy(window.Audio, "
                         "{construct(target, args) {window.audioObjects++; return Reflect.construct(target, args)}})")
    page.goto(URL + ("?demo=0" if os.environ.get("RADIO_PAGES_PREVIEW") else "?demo=1"))
    root = page.locator(".radio-program-view")
    nav = page.get_by_role("navigation", name="音乐浏览")
    wave, timer = page.locator(".wave-bg span").nth(10), page.locator(".program-scrub small").first
    slider = page.get_by_role("slider", name="播放进度")
    chat = page.locator("[name=radio-message]")
    send = page.get_by_role("button", name="发送给主播")
    play = page.locator(".main-controls .primary")
    skip = page.get_by_role("button", name="跳过串词", exact=False)
    step = page.get_by_role("button", name="下一首", exact=True)
    tracks = page.locator(".unit-track strong")
    transcript = page.locator(".transcript")

    def shot(name):
        path = os.environ.get("RADIO_" + name + "_SCREENSHOT")
        if path:
            page.evaluate("document.fonts.ready")
            page.screenshot(path=path)

    def fresh():
        page.evaluate("localStorage.clear()")
        # A running public programme can save on pagehide. Navigate through
        # about:blank to discard the old context before clearing the sample.
        page.goto("about:blank")
        page.add_init_script("localStorage.clear()")
        page.goto(URL + ("?demo=0" if os.environ.get("RADIO_PAGES_PREVIEW") else "?demo=1"))
        expect(root).to_have_attribute("data-phase", "idle")

    sheet = page.locator(".sheet-content")
    scroller = page.locator(".station-list-section")

    def sheet_top():
        return sheet.bounding_box()["y"]

    def same_height(top):
        # Sample across the former spring transition, not just its first frame.
        delta = page.evaluate("""top => new Promise(resolve => {
          const started = performance.now(), sheet = document.querySelector('.sheet-content');
          let max = 0;
          function frame(now) {
            max = Math.max(max, Math.abs(sheet.getBoundingClientRect().top - top));
            if (now - started >= 350) resolve(max); else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        })""", top)
        assert delta <= 1, f"Sheet moved {delta}px on a tab switch or list swipe"

    expect(root).to_have_attribute("data-phase", "idle")
    expect(nav.get_by_role("button")).to_have_text(["电台","节目","搜歌"])
    expect(page.locator(".daily-radio-card li")).to_have_count(3)
    expect(page.locator(".scene")).to_have_count(2)
    expect(page.locator(".preview-badge")).to_have_text("静音演示")
    microphone = page.get_by_role("button", name="语音输入：按住说话，或轻点开始")
    keyboard = page.get_by_role("button", name="切换到键盘输入")
    expect(microphone).to_be_in_viewport()
    assert not page.evaluate("document.activeElement?.matches('input,textarea')")
    assert microphone.bounding_box()["y"] + microphone.bounding_box()["height"] <= H + 1
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
    shot("DISCOVER")
    page.emulate_media(reduced_motion="no-preference")
    fixed_top = sheet_top()
    assert abs(fixed_top - min(265, round(H * .31))) <= 1
    nav.get_by_role("button", name="节目", exact=True).tap()
    same_height(fixed_top)
    nav.get_by_role("button", name="电台", exact=True).tap()
    same_height(fixed_top)
    # Swipe the scrollable content, never the handle. At 320px the content
    # overflows and must move inside the stationary card.
    box = scroller.bounding_box()
    x, y = round(box["x"] + box["width"] * .55), round(box["y"] + box["height"] * .8)
    cdp = demo.new_cdp_session(page)
    cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
    for dy in (12, 35, 58, 83, 110):
        cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y-dy}]})
    cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    same_height(fixed_top)
    assert scroller.evaluate("el => el.scrollHeight <= el.clientHeight + 1 || el.scrollTop > 0")
    page.emulate_media(reduced_motion="reduce")
    # Exercise the visual-viewport path for overlay keyboards (Playwright
    # emulates touch but does not create the native OS keyboard).
    keyboard.tap()
    expect(chat).to_be_focused()
    viewport_h = H - 220
    page.evaluate("""h => {
      Object.defineProperty(visualViewport,'height',{value:h,configurable:true});
      visualViewport.dispatchEvent(new Event('resize'));
    }""", viewport_h)
    expect(nav).to_be_hidden()
    expect(chat).to_be_in_viewport()
    page.wait_for_function("(h) => document.querySelector('[name=radio-message]').getBoundingClientRect().bottom <= h + 1", arg=viewport_h)
    page.evaluate("""() => {
      delete visualViewport.height; document.activeElement.blur();
      visualViewport.dispatchEvent(new Event('resize'));
    }""")
    expect(nav).to_be_visible()

    page.get_by_role("button", name="开播今日电台", exact=True).tap()
    expect(root).to_have_attribute("data-phase", "host")
    expect(root).to_have_attribute("data-segment", "unit-1:host")
    assert abs(sheet_top() - fixed_top) <= 1
    expect(page.locator(".script-label")).to_contain_text("开场白")
    expect(transcript).to_contain_text("晴天")
    expect(tracks).to_have_count(3)
    expect(play).to_have_accessible_name("暂停")
    skip.tap()
    expect(root).to_have_attribute("data-segment", "unit-1:song")
    expect(skip).to_have_count(0)
    expect(page.locator(".station-name")).to_have_text("晴天")
    page.emulate_media(reduced_motion="no-preference")
    expect(wave).to_have_css("animation-play-state", "running")
    matrix = wave.evaluate("el => getComputedStyle(el).transform")
    page.wait_for_function("(m) => getComputedStyle(document.querySelectorAll('.wave-bg span')[10]).transform !== m", arg=matrix)
    play.tap()
    expect(play).to_have_accessible_name("播放")
    expect(wave).to_have_css("animation-play-state", "paused")
    slider.tap()
    position = int(slider.input_value())
    assert 370 < position < 630, position
    frozen = timer.text_content()
    page.wait_for_timeout(1100)
    assert timer.text_content() == frozen
    page.emulate_media(reduced_motion="reduce")
    expect(wave).to_have_css("animation-name", "none")
    play.tap()
    # A previous press well inside a song returns to its start; it does not
    # jump to another programme. Restore the scrubbed cursor for continuity.
    page.get_by_role("button", name="上一首", exact=True).tap()
    expect(timer).to_have_text("0:00")
    expect(root).to_have_attribute("data-segment", "unit-1:song")
    slider.tap()
    position = int(slider.input_value())

    original_next = tracks.nth(1).text_content()
    if not chat.is_visible(): keyboard.tap()
    chat.fill("后面想安静一点")
    send.tap()
    expect(page.locator(".chat-status .pending")).to_be_visible()
    expect(page.locator(".chat-status .updated")).to_be_visible()
    expect(root).to_have_attribute("data-segment", "unit-1:song")
    expect(play).to_have_accessible_name("暂停")
    expect(tracks.nth(1)).not_to_have_text(original_next)
    assert int(slider.input_value()) >= position
    replacement = tracks.nth(1).text_content()
    shot("PLAYING")
    step.tap()
    expect(root).to_have_attribute("data-segment", "unit-2:host")
    expect(transcript).to_contain_text(replacement)
    expect(transcript).to_contain_text("放轻")
    skip.tap()
    expect(page.locator(".station-name")).to_have_text(replacement)
    nav.get_by_role("button", name="搜歌").tap()
    expect(chat).to_have_count(0)
    query = page.get_by_role("searchbox", name="搜索关键词")
    expect(query).to_be_visible()
    source = page.get_by_role("button", name="音乐来源：网易云")
    source.tap()
    page.get_by_role("radio", name="QQ 音乐", exact=True).tap()
    query.fill("周杰伦")
    rows = page.locator(".track-result")
    expect(rows).to_have_count(2)
    shot("SEARCH")
    rows.filter(has_text="七里香").tap()
    expect(root).to_have_attribute("data-segment", "unit-2:song")
    expect(tracks.nth(2)).to_have_text("七里香")
    expect(microphone).to_be_visible()

    page.get_by_role("button", name="收起播放器").tap()
    expect(page.get_by_role("button", name="暂停", exact=True)).to_have_count(1)
    page.emulate_media(reduced_motion="no-preference")
    expect(page.locator(".ripple")).to_be_visible()
    page.get_by_role("button", name="暂停", exact=True).tap()
    expect(page.locator(".ripple")).to_have_count(0)
    page.get_by_role("button", name="播放", exact=True).tap()
    page.emulate_media(reduced_motion="reduce")
    expect(page.locator(".ripple")).to_be_hidden()
    page.get_by_role("button", name="上滑查看电台与节目").tap()

    step.tap()
    expect(root).to_have_attribute("data-segment", "unit-3:host")
    # Next from a host skips the entire unit, unlike skip-intro above.
    step.tap()
    expect(root).to_have_attribute("data-segment", "outro")
    # End naturally: no click on End, no accidental loop into a new show.
    slider.press("End")
    expect(root).to_have_attribute("data-phase","ended")
    expect(page.get_by_role("button", name="重听本期")).to_be_visible()
    page.wait_for_timeout(700)
    expect(page.locator(".topbar .status")).to_have_text("本期已结束")
    page.get_by_role("button", name="重听本期").tap()
    expect(root).to_have_attribute("data-segment", "unit-1:host")

    nav.get_by_role("button", name="电台", exact=True).tap()
    page.get_by_role("button", name="下班路上", exact=True).tap()
    expect(transcript).to_contain_text("下班")
    skip.tap()
    expect(page.locator(".station-name")).to_have_text("稻香")
    fresh()
    keyboard.tap()
    chat.fill("想听有劲的歌，去跑步")
    send.tap()
    expect(root).to_have_attribute("data-segment", "unit-1:host")
    expect(transcript).to_contain_text("节拍")
    assert page.evaluate("document.documentElement.scrollWidth === innerWidth")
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

print("PASS: all programme entries; offline sheet, wave motion, transport and continuity during request, active search insertion and completion"
      + ("" if os.environ.get("RADIO_PAGES_PREVIEW") else "; normal provider IME/search regression"))
