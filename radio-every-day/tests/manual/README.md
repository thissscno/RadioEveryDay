# 播放器手势浏览器回归

在 `radio-every-day/` 运行 `npm run dev`。这个测试用的是可选的 Python Playwright，不需要在项目里安装 npm 依赖。首次使用可运行：

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
python3 -B tests/manual/player_sheet.py
```

Vite 端口不同可设置 `RADIO_TEST_URL=http://127.0.0.1:5187/RadioEveryDay/`；已经有 Chromium 可指定 `CHROMIUM_BIN`。不必启动音乐代理。测试拦截 API、封面和音频，使用本地模拟数据，不访问真实音乐服务或读取密钥。

回归覆盖移动 Chromium 下的手势中间位置、短拖回弹、长拖、快速轻扫、取消、键盘切换与焦点、原生列表滚动、选歌与播放控制，以及页面载入后切换系统减弱动态效果。本测试不代表 iOS Safari 真机手感。
