# Radio EveryDay · 私人内测节目服务

**手机离线版不依赖本服务。** 不配置任何账号或密钥，App 内已有 4 个节目样例、4 首原创短器乐和 8 段普通话合成主持串词，可以实际播放。日报样例不是当日新闻，合成示例也不冒充 Fish Audio。在线模式不是登录/付费/多租户商用系统。

## 本地运行（Node 22+，无第三方 npm 依赖）

从仓库根目录执行：

    cd mobile-service
    npm test
    npm start

默认只监听 127.0.0.1:8787，且不访问任何上游。终端可直接验证：

    curl http://127.0.0.1:8787/v1/health
    curl -H 'Content-Type: application/json' -d '{"mode":"scene","scene":"深夜独处"}' http://127.0.0.1:8787/v1/episodes

服务器依赖同一仓库的 mobile/assets/program/*.json 和 radio-every-day/server/provider.mjs；请保留相对位置。本机 localhost 不是手机能访问的地址；在线真机使用你控制的、提供可信 TLS 证书的 HTTPS 域名，不要关闭 ATS/Android Transport Security。

## 启用私人在线服务

1. 在你控制的主机上复制 .env.example 为 .env，限制文件权限。部署 HTTPS 反向代理，并让 Node 继续仅监听 loopback。PUBLIC_BASE_URL 形如 https://radio.example.org（没有路径）。公网不要暴露未受保护的实例。
2. 设置 ENABLE_PROVIDERS=1、MOBILE_ACCESS_TOKEN（至少 32 字符的随机值，仅供单个私人测试者且可撤销）、DAILY_PROVIDER_CALL_LIMIT（明确自行设定，例如 30；按**每次上游模型/合成/歌曲搜索或解析**扣一次，不是每个节目一次）。BUDGET_FILE 放在有写权限的持久卷。
3. 节目生成：设置 LLM_BASE_URL（含 /v1 的 HTTPS 基址，不含 /chat/completions）、LLM_MODEL、LLM_API_KEY；FISH_AUDIO_KEY 和 PUBLIC_BASE_URL。可选 FISH_VOICE_ID 指定有权使用的音色；留空使用 Fish 默认音色。后端使用兼容 chat/completions 的推理端口，对返回 JSON 作长度和结构校验；Fish 输入为主持文字。模型与 Fish 未齐时节目会明确退回离线样例，模型单独配置可做文字对话。
4. 新闻：确认用途符合 AIHOT 使用条款后设 ENABLE_AIHOT=1；只从固定 /api/v1/dailies/latest 取报，保留日期和出处。无当日报则标明最新可用日期；完全失败使用离线样刊。日报输入按中国时区日切和 ETag 缓存，生成批次短时共享；个性调整不覆盖公共日报。
5. 音乐：仅拥有使用和分发授权时设置服务端 CHKSZ_API_KEY，MUSIC_PROVIDER 取 netease、qq 或 kugou；请从服务商处轮换此前在对话中出现的密钥。未配置时使用内置原创曲，不会把供应商 key 发送给 App。媒体链接只接收允许域名下的 HTTPS 地址。新增 CDN 必须由部署者通过 MEDIA_HOST_SUFFIXES 明确审核、替换域名列表；无法验证、搜索错配、超时均降级为标明来源的原创曲，不假装播放原作。
6. 在服务目录执行 node --env-file=.env index.mjs。反向代理 /v1，允许可信 App 客户端请求。客户端 API 鉴权为 Authorization: Bearer <私人访问令牌>。不要把任何访问令牌写入代码、构建常量、商店发行包或日志。当前方案仅限单用户私用内测；多用户分发前替换为真正的逐用户认证、单用户配额与撤销。
7. 上游不会自动测试或重试付费调用。要实测，请自愿设置服务商硬额度，单次手工生成节目；先核对节目实际音源、日期、播放时长和音色。调用次数**不是金额上限**。一次约用一个编排请求，最多六次歌曲请求及四次合成；另有实时聊天。Fish 免费档不代表 LLM 或音乐接口也免费。

### Fish 主持语音：仅用免费档

不设置 FISH_MODEL，或将它精确设置为 `s3-pro-free`。旧配置若写有 `FISH_MODEL=s3-pro`，请删除该行或替换为免费档，再重启服务。显式空值、拼错或其他模型名均停用在线节目，不向 Fish 发请求；文字聊天不依赖 Fish，仍可单独使用。

后端向 /v1/tts 显式发送 `model: s3-pro-free` 请求头、Bearer 鉴权和 JSON 请求体，使用 `latency: "normal"`。免费档受公平使用限制，不支持低延迟。若被限流或合成失败，节目退回随包示例，不自动重试、不切换付费档。[Fish 快速入门](https://docs.fish.audio/developer-guide/getting-started/quickstart)

## App 协议

- GET /v1/health → {ok,version,mode:"demo"|"configured"}，configured 表示启用配置，不代表已验证供应商可用性。
- POST /v1/episodes：{mode:"daily"|"scene"|"chat", scene?, prompt?}。chat 需要 prompt，scene 可传「下班路上」「深夜独处」。
- 响应结构见 ../mobile/assets/program/daily.json，均含 id、mode、title、isDemo、notice、sources、segments。kind=host|song；audio 为 asset:assets/audio/… 或 HTTPS。网络片段 durationMs=0 表示时长待播放器探测，不能据此视为已播放完。远端媒体地址可能过期；过期需重新生成。
- POST /v1/adjust：{episode:{id},currentSegmentId,prompt}。服务器只用自己发行的快照或内置样刊，忽略客户端自带的媒体和元数据；返回一份新的节目，保留当前片段及之前的 id、内容、顺序。客户端仍要校验网络等待期间游标未变，不能用旧结果打断当前播放。已明确排除的在册歌手/曲目记在该节目会话内，候选为空时收尾。
- POST /v1/chat：{message,topic?,history?:[{role:"user"|"assistant",content}]} → {reply,isDemo}。仅处理轮流文字对话；录音/转写由 App 在征得用户同意后处理。此服务不收原始麦克风数据，不提供全双工通话。
- GET 或 HEAD /v1/audio/<随机凭证>.mp3：只读取当次生成后的内存副本，支持字节范围，永远不会触发付费新合成。URL 本身是短期播放凭证，不要转发，配置代理日志过滤该路径，私发音频不能共享到第三方。

## 边界与维护

- 节目请求输入 48 KiB、聊天文本 500 字符，按连接来源 IP 每分钟 24 个且全局同时最多 4 个；不信任 X-Forwarded-For。单进程 + 单私人用户是设计前提，反向代理后的用户共用配额。外部调用均有超时、响应大小上限，拒绝重定向转移凭据。
- 生成节目和合成音频只存在内存，快照和音频最长约 6 小时（重启更早失效）；48 MB 合成缓存满时回到样例。访问原始数据、会话提示、媒体凭证和上游诊断不写日志。预算文件只记录中国日期和计数，异常退出遗留下的 .lock 会使供应商调用关闭；确认不存在运行中的进程再清理。多实例应使用共享原子预算存储；不应以本实现直接承载商用流量。
- 文字/主持稿在启用时会发往所选模型、Fish Audio；告知试听者，按需删除诊断，高敏数据不要输入。不要把服务部署为允许陌生人使用你的接口消费的开放代理。
- 上架及公开分发前核查 AIHOT、音乐提供方、音色和内容的条款。匿名访问、付费 API Key 或可获取的 URL，并不等于获得内容再分发权。
- 离线音频为该项目原创程序化旋律，加上项目原创中文播报稿的 eSpeak NG 合成，不使用商业录音、采样或真人音色克隆。生成脚本 scripts/generate-demo.py 可复现（FFmpeg、NumPy、eSpeak NG Mandarin 仅构建素材时需要，App 不捆绑这些工具）。不要用样例音色衡量 Fish Audio 质量。

资料：[AIHOT 接口与使用规则](https://aihot.news/agent?tab=api) · [Fish Audio TTS](https://docs.fish.audio/api-reference/endpoint/openapi-v1/text-to-speech)
