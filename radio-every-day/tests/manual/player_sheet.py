"""Mobile Chromium smoke test for sheet gestures. Requires Python Playwright and Vite."""
import io
import os
import re
import wave
from math import floor
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("RADIO_TEST_URL", "http://127.0.0.1:5173/RadioEveryDay/")
ORIGIN = urlsplit(URL)
W, H = 390, 844
OPEN = min(265, floor(H * .31 + .5))
SHUT = H - 96
CLOSE = '[aria-label="收起播放器"]'
EXPAND = '[aria-label="展开播放器"]'
CARD = ".player-card"
SHEET = ".sheet-content"
HERO = ".hero-section .hero"
WAVE = ".hero-section .wave-bg"
CENTER = ".hero-section .center-player"

buf = io.BytesIO()
with wave.open(buf, "wb") as sound:
    sound.setparams((1, 1, 8_000, 0, "NONE", "not compressed"))
    sound.writeframes(bytes([128]) * 8_000 * 12)
AUDIO = buf.getvalue()
COVER = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#538278"/></svg>'


def fixtures(route):
    req = route.request
    url = urlsplit(req.url)
    if url.path.startswith("/api/music/netease/"):
        candidate = {"id": 12, "name": "Local test track", "artists": ["Local singer"],
                     "album": "Local album", "picUrl": ORIGIN._replace(path="/__cover.svg", query="", fragment="").geturl()}
        if url.path.endswith("/search"):
            return route.fulfill(json={"code": 200, "data": [candidate]})
        if url.path.endswith("/lyric"):
            return route.fulfill(json={"code": 200, "data": {"lrc": "[00:00.00]Local lyric"}})
        if url.path.endswith("/track"):
            candidate["url"] = ORIGIN._replace(path="/__audio.wav", query="", fragment="").geturl()
            return route.fulfill(json={"code": 200, "data": candidate})
        return route.fulfill(status=503, json={"code": 503, "message": "mock fallback"})
    if url.path == "/__audio.wav" or req.resource_type == "media":
        # Chrome requests the starting range for media.
        if req.headers.get("range") == "bytes=0-":
            return route.fulfill(status=206, headers={
                "content-range": f"bytes 0-{len(AUDIO)-1}/{len(AUDIO)}",
                "accept-ranges": "bytes",
            }, content_type="audio/wav", body=AUDIO)
        return route.fulfill(content_type="audio/wav", body=AUDIO)
    if url.path == "/__cover.svg" or req.resource_type == "image" and url.netloc != ORIGIN.netloc:
        return route.fulfill(content_type="image/svg+xml", body=COVER)
    if (url.scheme, url.netloc) == (ORIGIN.scheme, ORIGIN.netloc):
        return route.continue_()
    return route.abort()


class Touch:
    def __init__(self, context, page):
        self.cdp = context.new_cdp_session(page)

    def touch(self, type_, x=None, y=None):
        points = [] if x is None else [{"x": x, "y": y, "id": 1}]
        self.cdp.send("Input.dispatchTouchEvent", {"type": type_, "touchPoints": points})

    def down(self, x, y):
        self.touch("touchStart", x, y)

    def move(self, x, y):
        self.touch("touchMove", x, y)

    def end(self):
        self.touch("touchEnd")

    def cancel(self):
        self.touch("touchCancel")


def center(locator):
    box = locator.bounding_box()
    assert box, f"No visible hit target: {locator}"
    return round(box["x"] + box["width"] / 2), round(box["y"] + box["height"] / 2)


def is_closed(page):
    return page.locator(CARD).evaluate("el => el.classList.contains('collapsed')")


def state(page, closed, compact=False):
    handle = page.locator(EXPAND if closed else CLOSE)
    expect(handle).to_be_visible()
    expect(handle).to_have_attribute("aria-expanded", "false" if closed else "true")
    page.wait_for_function(
        "([sheet, card, expected, closed]) => "
        "Math.abs(document.querySelector(sheet).getBoundingClientRect().top - expected) < 1 "
        "&& document.querySelector(card).classList.contains('collapsed') === closed",
        arg=[SHEET, CARD, SHUT if closed else (round(H * .135) if compact else OPEN), closed],
    )


def drag(context, page, close=True, distance=34, linger=250, cancel=False, midpoint=False):
    finger = Touch(context, page)
    x, start = center(page.locator(CLOSE if close else EXPAND))
    sign = 1 if close else -1
    finger.down(x, start)
    for amount in (min(10, distance), round(distance * .5), distance):
        finger.move(x, start + sign * amount)
    if midpoint:
        page.wait_for_function(
            "([s, lo, hi]) => { const top = document.querySelector(s).getBoundingClientRect().top; "
            "return top > lo && top < hi; }",
            arg=[SHEET, OPEN + 4, SHUT - 4],
        )
        assert is_closed(page) != close, "Drag committed before release"
        assert page.locator(HERO).evaluate("el => el.clientHeight") == H, "Hero layout changed mid-drag"
    if linger:
        # Ruin fling momentum on purpose so this exercises distance-only snapping.
        page.wait_for_timeout(linger)
    finger.cancel() if cancel else finger.end()


def mobile_case(browser, reduced=False):
    context = browser.new_context(viewport={"width": W, "height": H}, is_mobile=True, has_touch=True,
                                  device_scale_factor=1, reduced_motion="reduce" if reduced else "no-preference")
    page = context.new_page()
    page.set_default_timeout(5_000)
    page.route("**/*", fixtures)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(URL)
    expect(page.get_by_text("在线歌单暂不可用", exact=False)).to_be_visible()
    state(page, False)
    assert abs(page.locator(HERO).evaluate("el => el.clientHeight") - H) < 1
    assert page.locator(WAVE).evaluate("el => getComputedStyle(el).top") == "147px"

    if reduced:
        assert page.locator(WAVE + " span").first.evaluate("el => getComputedStyle(el).animationName") == "none"
        page.locator(CLOSE).tap()
        state(page, True)
        assert page.locator(CENTER).evaluate("el => getComputedStyle(el).opacity") == "1"
        assert page.locator(CENTER).evaluate("el => getComputedStyle(el).transitionDuration") == "0s"
        page.locator(".center-play-btn").tap()
        expect(page.get_by_text("Playing", exact=True)).to_be_visible()
        assert page.locator(".ripple").evaluate("el => getComputedStyle(el).display") == "none"
        page.locator(EXPAND).tap()
        state(page, False)
        assert page.locator(CENTER).evaluate("el => getComputedStyle(el).opacity") == "0"
        assert page.locator(WAVE + " span").first.evaluate("el => getComputedStyle(el).animationName") == "none"
    else:
        drag(context, page, distance=38, midpoint=True)
        state(page, False)
        drag(context, page, distance=300, cancel=True, midpoint=True)
        state(page, False)
        drag(context, page, distance=300, midpoint=True)
        state(page, True)
        assert page.locator(WAVE).evaluate("el => getComputedStyle(el).top") == "147px"
        assert abs(page.locator(HERO).evaluate("el => el.clientHeight") - H) < 1
        expect(page.locator(".center-play-btn")).to_be_visible()
        drag(context, page, close=False, distance=300, midpoint=True)
        state(page, False)
        drag(context, page, distance=68, linger=0, midpoint=False)
        state(page, True)
        drag(context, page, close=False, distance=68, linger=0, midpoint=False)
        state(page, False)

        page.locator(CLOSE).focus()
        page.keyboard.press("Enter")
        state(page, True)
        expect(page.locator(EXPAND)).to_be_focused()
        page.keyboard.press("Space")
        state(page, False)
        expect(page.locator(CLOSE)).to_be_focused()

        finger = Touch(context, page)
        finger.down(90, H - 65)
        for dy in (30, 66, 105, 160, 225):
            finger.move(90, H - 65 - dy)
        finger.end()
        # A vertical swipe in the discovery list compacts the header; the card
        # itself stays expanded. Swipes on the drag handle are tested above.
        state(page, False, compact=True)
        expect(page.locator(".sheet-header")).to_have_class(re.compile("compact"))
        assert not is_closed(page), "List scrolling collapsed the sheet"

        search_tab = page.get_by_role("button", name="搜歌", exact=True)
        search_tab.tap()
        expect(search_tab).to_have_attribute("aria-pressed", "true")
        query = page.get_by_role("searchbox", name="搜索关键词")
        query.fill("Local")
        query.press("Enter")
        page.get_by_role("button", name="Local test track", exact=False).tap()
        expect(page.get_by_role("heading", name="Local test track", level=2)).to_be_visible()
        expect(page.get_by_role("button", name="暂停", exact=True)).to_be_visible()
        assert not is_closed(page), "Search selection collapsed the sheet"
        page.get_by_role("button", name="同步歌词", exact=True).tap()
        lyrics = page.get_by_role("dialog", name="同步歌词")
        expect(lyrics.get_by_text("Local lyric", exact=True)).to_be_visible()
        page.keyboard.press("Escape")
        expect(lyrics).to_have_count(0)
        page.get_by_role("button", name="播放队列", exact=True).tap()
        queue = page.get_by_role("dialog", name="播放队列")
        expect(queue.locator(".queue-item[aria-current=true]")).to_contain_text("Local test track")
        queue.get_by_role("button", name="关闭", exact=True).tap()
        expect(queue).to_have_count(0)
        page.locator(".main-controls").get_by_role("button", name="暂停", exact=True).tap()
        expect(page.locator(".main-controls").get_by_role("button", name="播放", exact=True)).to_be_visible()
        assert not is_closed(page), "Playback control collapsed the sheet"
        page.locator(CLOSE).tap()
        state(page, True)
        assert page.locator(".collapsed-mini-player button").count() == 1
        expect(page.get_by_role("button", name="上滑找歌与切台")).to_be_visible()
        page.locator(".center-play-btn").tap()
        expect(page.get_by_text("Playing", exact=True)).to_be_visible()
        assert is_closed(page), "Immersive playback unexpectedly expanded the sheet"
        page.emulate_media(reduced_motion="reduce")
        assert page.locator(".ripple").evaluate("el => getComputedStyle(el).animationName") == "none"
        state(page, True)
        page.emulate_media(reduced_motion="no-preference")
        assert page.locator(".ripple").evaluate("el => getComputedStyle(el).animationName") != "none"

    assert errors == [], errors
    context.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        executable = os.environ.get("CHROMIUM_BIN")
        browser = playwright.chromium.launch(executable_path=executable, args=["--no-sandbox"])
        mobile_case(browser)
        mobile_case(browser, reduced=True)
        browser.close()
    print("PASS: mobile drag, cancel, fling, snaps, keyboard, scrolling, search, controls, and reduced motion")
