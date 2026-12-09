"""Mobile integration tests with browser speech doubles; never opens a real microphone."""
import os
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

BASE = os.environ.get("RADIO_TEST_URL", "http://127.0.0.1:5173/RadioEveryDay/")
W, H = int(os.environ.get("RADIO_TEST_WIDTH", 390)), int(os.environ.get("RADIO_TEST_HEIGHT", 844))
MOCK = """
window.vlog = { starts:0, stops:0, aborts:0, speaks:[], active:false, live:false, late:null, spoken:null, denied:false };
class Recognition {
  start() {
    const v=window.vlog; if(v.active || v.spoken) throw Error('overlapping microphone/speech')
    v.last=this; v.late=this.onend; v.starts++; v.live=!this.continuous; v.active=true;
    this.onstart?.(); if(v.denied){v.active=false; this.onerror?.({error:'not-allowed'})}
  }
  stop(){window.vlog.stops++; this.end()}
  end(){window.vlog.active=false; this.onend?.()}
  abort(){window.vlog.aborts++; window.vlog.active=false}
  result(text, final=true){const alt=[{transcript:text}]; alt.isFinal=final; this.onresult?.({resultIndex:0,results:[alt]})}
}
Object.defineProperty(window,'SpeechRecognition',{value:Recognition,configurable:true});
Object.defineProperty(window,'SpeechSynthesisUtterance',{value:class {constructor(t){this.text=t}},configurable:true});
Object.defineProperty(window,'speechSynthesis',{value:{
  getVoices:()=>[{lang:'zh-CN',localService:true}],
  speak(u){if(vlog.active)throw Error('feedback: mic open while synthesizing'); vlog.spoken=u; vlog.speaks.push(u.text)},
  cancel(){vlog.spoken=null}
},configurable:true});
window.endReply=()=>{const u=vlog.spoken; vlog.spoken=null; u?.onend?.()}
"""
def run(browser):
    ctx=browser.new_context(viewport={"width":W,"height":H},is_mobile=True,has_touch=True,reduced_motion="reduce")
    ctx.add_init_script(MOCK)
    p=ctx.new_page(); p.set_default_timeout(4_500)
    external,errors=[],[]
    def guard(route):
        req=route.request; uri=urlsplit(req.url)
        if uri.netloc!=urlsplit(BASE).netloc or "/api/" in uri.path or req.resource_type=="media":
            external.append(req.url); route.abort()
        else: route.continue_()
    p.route("**/*",guard); p.on("pageerror",lambda err:errors.append(str(err)))
    p.goto(BASE+"?demo=1")
    role=lambda name:p.get_by_role("button",name=name,exact=True)
    mic=role("语音输入：按住说话，或轻点开始")
    stop=role("停止并发送语音"); key=role("切换到键盘输入"); to_voice=role("切换到语音输入")
    live=role("实时对话"); confirm_live=role("开启实时对话"); end_live=role("退出实时对话")
    textfield=p.locator("[name=radio-message]")
    root=p.locator(".radio-program-view"); sheet=p.locator(".sheet-content")
    top=lambda:sheet.bounding_box()["y"]
    def same_sheet(y): assert abs(top()-y)<=1, (top(),y)
    def clean_focus(): assert not p.evaluate("document.activeElement?.matches('textarea,input:not([type=range])')")
    def count(key): return p.evaluate("k => vlog[k]",key)
    def wait_active(value): p.wait_for_function("a=>vlog.active===a",arg=value)
    def result(text,final=True): p.evaluate("([t,f])=>vlog.last.result(t,f)",[text,final])
    def privacy():
        mic.tap()
        agree=role("同意并继续")
        if agree.count(): agree.tap()
    expect(mic).to_be_visible(); clean_focus()
    assert count("starts")==0 and not count("speaks")
    box=mic.bounding_box(); assert abs(box["x"]+box["width"]/2-W/2)<3,box
    initial_y=top()
    if os.environ.get("RADIO_VOICE_SCREENSHOT"): p.screenshot(path=os.environ["RADIO_VOICE_SCREENSHOT"])
    privacy(); clean_focus(); assert count("starts")==0
    role("开播今日电台").tap(); expect(root).to_have_attribute("data-phase","host")
    p.get_by_role("button",name="跳过串词").tap()
    segment=root.get_attribute("data-segment"); play=p.locator(".main-controls .primary")
    slider= p.get_by_role("slider", name="播放进度")
    expect(play).to_have_accessible_name("暂停")
    mic.tap(); wait_active(True); result("想安静",False)
    expect(p.get_by_text("想安静",exact=False).last).to_be_visible()
    same_sheet(initial_y); clean_focus(); expect(play).to_have_accessible_name("暂停")
    result("下一首想安静一点"); stop.tap(); wait_active(False)
    expect(p.locator(".chat-status .updated")).to_be_visible()
    expect(root).to_have_attribute("data-segment",segment); expect(play).to_have_accessible_name("暂停")
    assert not count("speaks")
    # A long press ends automatically on release, with no duplicate synthetic click.
    coords=mic.bounding_box(); x=coords["x"]+coords["width"]/2; y=coords["y"]+coords["height"]/2
    cdp=ctx.new_cdp_session(p)
    cdp.send("Input.dispatchTouchEvent",{"type":"touchStart","touchPoints":[{"x":x,"y":y}]})
    wait_active(True); p.wait_for_timeout(420); result("下一首想跑步"); same_sheet(initial_y)
    starts=count("starts"); cdp.send("Input.dispatchTouchEvent",{"type":"touchEnd","touchPoints":[]})
    wait_active(False); p.wait_for_timeout(100); assert count("starts")==starts; clean_focus()
    expect(play).to_have_accessible_name("暂停")
    # A permission error is final, not a retry loop or an involuntary keyboard focus.
    p.evaluate("vlog.denied=true"); mic.tap(); wait_active(False)
    expect(p.get_by_text("没有麦克风权限",exact=False).last).to_be_visible()
    starts=count("starts"); p.wait_for_timeout(180); assert count("starts")==starts
    key.tap(); expect(textfield).to_be_focused(); to_voice.tap(); clean_focus(); p.evaluate("vlog.denied=false")
    # Confirm is a separate user action: the underlying program must still be playing.
    live.tap(); expect(confirm_live).to_be_visible(); expect(play).to_have_accessible_name("暂停")
    assert count("starts")==starts
    confirm_live.tap(); wait_active(True); expect(play).to_have_accessible_name("播放")
    assert count("live"); old=int(slider.input_value())
    result("这首是什么歌"); p.evaluate("vlog.last.end()")
    p.wait_for_function("vlog.spoken!=null"); assert not count("active"); assert "晴天" in count("speaks")[-1]
    p.wait_for_timeout(500); assert int(slider.input_value())==old
    p.evaluate("endReply()"); wait_active(True)
    end_live.tap(); wait_active(False); expect(play).to_have_accessible_name("暂停")
    expect(root).to_have_attribute("data-segment",segment); assert 0<=int(slider.input_value())-old<80
    # Already-paused program stays paused; cancelling while speaking never restarts the mic.
    play.tap(); expect(play).to_have_accessible_name("播放")
    live.tap(); confirm_live.tap(); wait_active(True)
    result("你好吗"); p.evaluate("vlog.last.end()"); p.wait_for_function("vlog.spoken!=null"); starts=count("starts")
    end_live.tap(); p.evaluate("endReply()"); wait_active(False)
    expect(play).to_have_accessible_name("播放"); assert count("starts")==starts
    # Unconfirmed interim only is an editable draft and must never auto-send.
    mic.tap(); wait_active(True); result("这是草稿",False); stop.tap(); wait_active(False)
    key.tap(); expect(textfield).to_have_value("这是草稿"); to_voice.tap()
    # Cancel on collapse + search; no callbacks from an earlier session can submit.
    mic.tap(); wait_active(True); role("收起播放器").tap(); wait_active(False)
    role("上滑查看电台与节目").tap()
    mic.tap(); wait_active(True); role("搜歌").tap(); wait_active(False)
    role("节目").tap(); role("实时对话").tap(); confirm_live.tap(); wait_active(True)
    p.evaluate("Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'))")
    wait_active(False); expect(play).to_have_accessible_name("播放")
    p.evaluate("delete document.hidden")
    assert not errors,errors; assert not external,external
    # No raw transcripts in preview storage.
    assert not p.evaluate("JSON.stringify(localStorage).includes('这是草稿')")
    ctx.close()

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"),args=["--no-sandbox"])
    run(browser); browser.close()
print(f"PASS: {W}×{H} real pointer gestures, consent and fallback, realtime turn taking/resume, and geometry")
