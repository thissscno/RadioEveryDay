# Radio Every Day

Vue 3 沉浸式电台播放器。可以从网易云歌单选曲，也可以在网易云、QQ 音乐、酷狗中搜索，按需取得播放地址和歌词。播放器不需要网易云账号，不再展示官方扫码/手机号登录。没有配置音乐服务时，仍可使用内置网络电台。

## 本地启动

要求 Node.js **20.19+（20.x）或 22.12+**。新启动流程不需要 Docker 或 NeteaseCloudMusicApi。

```bash
cd radio-every-day
npm ci
cp .env.music.example .env.music.local
```

在 **`.env.music.local`** 中将 `CHKSZ_API_KEY` 填为你自己的服务端密钥（Windows 可直接复制并重命名文件）。也可以通过部署平台的 Secret 注入同名环境变量。**不要**加 `VITE_` 前缀，不要把密钥放到源码、前端设置、静态站构建变量、浏览器请求或 Git。示例文件只保留空值；换密钥后重启代理。

分别在该目录打开两个终端：

```bash
# 终端一：本地 Node 音乐代理，仅监听 127.0.0.1:8787
npm run music:server

# 终端二：前端开发服务器
npm run dev
```

打开 Vite 输出地址下的 `/RadioEveryDay/`。本地构建预览使用 `npm run build` 后执行 `npm run preview`；需要第三方音源时让音乐代理继续运行。不填密钥也可以启动代理，此时它返回 HTTP 503，不向上游发请求。

## 接口和配额

前端只请求当前站点根路径 **`/api/music/`**；Vite 的开发、预览服务器原样转发给本地代理。代理只向指定的 HTTPS 服务发送请求，只在服务端附加 `apikey`。浏览器从歌曲响应里的媒体地址直接播放，代理不是任意 URL 转发器。

| 路径（前缀 `/api/music/`） | 浏览器 GET 参数 | 上游接口 |
| --- | --- | --- |
| `netease/playlist` | `id` | `163_playlist` |
| `netease/track` | `id`、可选 `level`（默认 `standard`） | `163_music` |
| `netease/search` | `keyword`、可选 `limit`、`offset` | `163_search` |
| `netease/lyric` | `id` | `163_lyric` |
| `qq/search` | `keyword`、可选 `limit` | `qq_music`（`msg`、`num`） |
| `qq/track` | `mid`、可选 `size`（默认 `128k`） | `qq_music` |
| `kugou/search` | `keyword`、可选 `limit` | `kugou_music`（`msg`；在本地裁剪结果，不传 `num`） |
| `kugou/track` | `id`、可选 `size`（默认 `128k`） | `kugou_music` |

- 搜索条数 `limit` 为 1–50（默认 20），网易搜索 `offset` 为 0–10000（默认 0）。音质仅是请求值，实际可用性、码率、链接有效期及歌词取决于具体音源。
- 成功响应保留文档中的数据结构，只透传所需字段，不透传诊断信息。失败响应为非 2xx 的 `{"code":数字,"message":"说明"}`。503 通常是未配密钥；429 表示限流；502/504 表示上游拒绝、返回异常或超时。
- 单进程每分钟最多 60 次上游请求，同时最多 12 个，12 秒超时，单次上游响应不超过 4 MiB。这些是本地保护，不代表服务商配额。不要打开带完整上游请求 URL 的调试日志，查询串含密钥。

## 部署

`npm run build` 生成 `dist/`。**纯 GitHub Pages 不能运行 Node 代理**；只发布 `dist/` 时，第三方曲库不可用，内置电台仍可使用。不要为适配 Pages 而把密钥放进构建产物。

完整部署：将 `dist/` 放到 Web 服务的 `/RadioEveryDay/` 下，单独运行 `npm run music:server`，并在**同一站点的根路径**代理 `/api/music/`。例如同机 Nginx（放入已启用 HTTPS 的站点，先准备好自己的 htpasswd 密码文件，或换成等效的 VPN / SSO 访问控制）：

```nginx
# 放在 server 块内，先认证整个个人站点，再代理 API。
auth_basic "Private radio";
auth_basic_user_file /etc/nginx/radio.htpasswd;
location ^~ /api/music/ {
    # 没有结尾 /，保留完整 /api/music/... 路径。
    proxy_pass http://127.0.0.1:8787;
    proxy_set_header Host 127.0.0.1:8787;
    proxy_set_header Authorization "";
    proxy_set_header Cookie "";
    proxy_read_timeout 15s;
}
location /RadioEveryDay/ {
    # root 目录下的 RadioEveryDay 文件夹内放置 dist/ 的内容。
    try_files $uri $uri/ /RadioEveryDay/index.html;
}
```

**隐藏密钥不等于限制谁能消费配额。** 不要将未认证的代理公开；服务内限流是共享额度，不是用户鉴权。保留回环监听，不将 8787 映射到公网。旧的 `docker-compose.yml` 只供回看历史实现，新版本不使用其中的服务。

## 验证

```bash
npm test
npm run build
```

代理契约测试使用本地模拟响应，不需要真实密钥，不调用第三方。真实音质、地区可用性、媒体能否解码仍需用自己的环境试听。HTTPS 页面可能无法播放仅提供 HTTP 或已失效的流地址。

想调整内置电台或网易云歌单，请编辑 `src/data/stations.js` 或 `src/data/neteaseSources.js`。
