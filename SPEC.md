# Kitchen — 项目唯一规格与状态文档

> 本文档是本项目的唯一文档。任何需求、架构、进度变更都原地更新本文件，严禁新建其他 Markdown、交接文档、日期快照文档。
> 临时测试脚本与截图一律放服务器 `/tmp` 并在用完后删除，严禁落本地 Windows 工作区或留在项目目录。

## 1. 基本信息
- 服务器：阿里云香港轻量 `8.210.189.79`（Alibaba Cloud Linux 4，2 核，1.6GB 内存 + 4GB Swap，剩余内存约 850MB，磁盘剩余约 28GB）
- 项目根目录（服务器）：`/srv/kitchen`
- GitHub 仓库（公开）：`https://github.com/ZIzi821/Kitchen.git`
- 后端运行栈：Node 24（`/usr/bin/node`，内置 `node:sqlite` 模块 `DatabaseSync`），零第三方 npm 依赖，不使用 `node_modules`
- 数据库与上传数据：`/srv/kitchen/data/`（已 gitignore）
- 密钥与配置：`/srv/kitchen/.env`（已 gitignore，权限 600，含 `KITCHEN_PASSWORD`、`SESSION_SECRET`、`DEEPSEEK_API_KEY`）
- 运行方式：专用低权限系统用户运行（如 `kitchen`），systemd 服务 `kitchen.service` 守护自启
- 初始端口：仅监听 `127.0.0.1:18089`（绑定前检查未占用）
- 初始内测阶段仅监听 `127.0.0.1:18089`；HTTPS 上线阶段已新增 `0.0.0.0:9443` 并由用户在阿里云控制台放行 TCP `9443`，不动现有服务（Xray 22/443/8443/10443、Portal 2096/9181、relay-agent 9180、Xray API 10085、dsh 相关）

## 2. 用户硬性规矩（最高优先级）
1. 所有代码只写服务器 `/srv/kitchen`，本地 Windows 不留代码副本、不建本地项目目录（全程通过 SSH 操作服务器）
2. 文档永远只有 `/srv/kitchen/SPEC.md` 这一份，原地更新，绝不另建 README/交接/日期文档
3. 界面风格：极简、水滴般干净，像白纸/纯黑卡片；大面积留白或纯黑底、细线分隔、数字与英文食材名为主；只黑白灰 + 一种暖色表示临期；不要 AI 味重的花哨渐变/卡片阴影/图标堆砌
4. 界面文案零句号 `。`、零解释性文字、零防御性说明文案、零废话提示，按钮只用短词（如 `确认`、`吃掉`、`+`、`保存`）
5. 回复用户也保持简洁克制，别写长篇大论

## 3. 功能范围（明确剔除项：不做课表功能）
课表由用户的 Monash Study App 生态负责，本项目绝不做课表。只做三大模块：

### 模块 A：冰箱食材
- 手动入库极简五要素（界面无模板、无分类、无双名字框）：名字（单框 `f-name`，中英文皆可）+ 位置（冷藏/冷冻/常温）+ 数量 + 单位 + 保质天数；数据库 `category` 保留但由后端按内置清单或关键词自动推断
- 内置食材清单 `server/catalog.js`（392 种日常食材，每条含 `en/zh/category/location/days/unit/aliases`，零重名，覆盖肉禽蛋奶、水产、叶菜根茎瓜茄豆菌菇葱姜蒜、水果、米面粮油面点、豆制品、干货坚果、酱料酱菜罐头、冷冻半成品冰品）：`GET /api/catalog` 返回全表供前端输入时实时检索，`matchFood`/`matchFoodLocal` 按精确匹配优先、最长词包含匹配打分
- 自动天数：名字命中清单后自动带出默认位置、保质天数与单位（单位仅在未填或非手动改过时覆盖），`保质天数` 标签旁显示小灰字 `自动`（`.auto-tag`）；用户手动改天数立即隐藏 `自动`（`autoDays=false`）；手动点位置按钮带出该位置默认天数并显示 `自动`；提交时若命中清单，`name_en` 存清单标准英文名便于菜谱匹配，`name_zh` 存用户输入原名（英文输入则存清单中文名）
- 双门冰箱交互界面（Fridge 主页，`renderFridge`）：
  - Fridge 主页为用户真实厨房的极简 3D 感模型（`S.kitchenView`：`'all'` / `'fridge'` / `'island'`，顶部极简文字标签 `全景 / 冰箱 / 台面` 切换，按用户实拍图布局）：
  - `全景`（**等轴测矢量 SVG 实现**，`isoP`/`isoBox` 投影与 3 面多边形，画家算法按深度 `x+z` 从后往前排序，文字用 `matrix(...)` 贴在冰箱门上）：左侧烤箱高柜（内嵌烤箱黑窗在台面上方）→ 左侧台面与 L 拐角 → 水池与水龙头、黑色背板与黑色台面、白色吊柜 → 水池右侧银色双门冰箱（上冷冻下冷藏，标件数）→ 前景黑色岛台（正面白字 `台面 · N` 显示常温件数）→ 上方两盏黑色锥形吊灯（高于吊柜悬在白空里）与细线地面网格；`viewBox` 由 `isoBox2D` 收集全部投影顶点自动计算（永不裁切或偏移）；`.kitchen-cam-intro` 镜头推进只在冷启动播一次；直接点全景中的冰箱 `<g>` 或岛台 `<g>` 进入对应近景；纯黑白灰（灯带不画黄色，暖色仅用于临期）
  - `冰箱` 近景：3D 双门冰箱（宽 300 高 548，上门冷冻 176px 下门冷藏 336px，双面板带门架与内凹货架，门面数字居中），点门原地切 `.open` class 做 `rotateY(-108deg)` 3D 开合，门内货架陈列对应食材可点选编辑/删除，开着门点 `+` 预选该位置
  - `台面` 近景：黑色岛台面板 `.counter-board`（`rotateX(24deg)`），所有常温（`ambient`）食材以白卡片摆在台面上（名称、数量单位、剩余天数暖色临期），不再放在冰箱下方；点卡片直接编辑，在 `台面` 视图点 `+` 自动预选 `ambient` 常温位置与默认天数
- 排序：剩余天数从少到多，临期（3 天内）暖色标记、到期/过期置顶提示
- 操作：`+` 录入（手动或粘贴导入）、`吃掉`/划掉、修改数量

### 模块 B：家里调料
- 预设与形态分组：内置 `server/spice-catalog.js`（157 种中式常用调料，`en`/`zh` 零重复，`kind` 分 `bottle` 水类型（液体及瓶装酱膏）/ `shaker` 粉类（干粉、香辛料与干香草粒），含别名 `matchSpice` 匹配）；服务启动幂等补齐预设，已存在的行（按 `lower(name_en)` 或 `name_zh`）绝不改动，新预设以 `enabled = 0` 入库不污染主列表；Spices 主界面按 `粉类` / `水类型` 分组显示（带 `.group` 标题和数量），点行内细线图标切换 `kind` 时自动移入另一组并持久化；英文名为主、中文内联，用户可勾选启用或单名字框添加自定义（后端自动补中文名与形态）
- 状态 UI 改为两档极简切换 `有 / 无`（`.seg2` 80px 宽）：`有` 存 `OK`、`无` 存 `Out`，旧数据 `Low` 显示为 `有`；菜谱匹配仍按 `status !== 'Out'` 判定有货（`OK`/`Low` 均算有），不按克数管理
- 形态字段 `kind`：`bottle`（瓶装液体）/ `shaker`（撒罐粉料），行内细线轮廓图标区分，点图标切换；中文紧跟英文名后，整体字号偏大
- 删除与纠错：食材编辑弹层有 `删除`（与 `吃掉` 并列）；点 Spices 行内名称弹编辑层（可改英文名/中文名/形态 + `删除`），`+` 管理列表每行也有 `删除`；菜谱卡片操作区直接显示 `删除`，详情/编辑弹层也有 `删除`；所有 `删除` 均为原地二次确认（首次点变为 `确认删除` 3 秒有效）；后端 `PATCH /api/spices/:id` 支持改名（同步替换菜谱里的调料引用，重名返回 400）与 `DELETE /api/spices/:id`（删除并同步清掉菜谱中该调料引用）
- 用于菜谱匹配时判断调料齐不齐

### 模块 C：菜谱与智能推荐
- 自定义菜谱：菜名（英文或中英）、所需食材及用量、所需调料、简短步骤（纯文本，界面步骤里也不出现多余废话和句号）、耗时
- 自动匹配（确定性规则优先）：拿菜谱所需食材和调料与现有库存对比，分三组展示：
  1. 现在能做（食材调料全齐）
  2. 只差一点点（缺 1–2 样，列出缺的名字）
  3. 优先清库存（优先推荐消耗最快过期食材的菜，标注临期食材名）
- 「一键生成推荐菜谱」：调 DeepSeek 文本 API（`https://api.deepseek.com`，OpenAI 兼容格式），根据当前最快过期的食材 + 现有 `OK`/`Low` 调料生成几道候选菜谱写入推荐列表，打开 App 菜谱页即可看到，并附小红书搜索关键词
- 小红书边界：小红书无公开接口且反爬强，不做服务器爬虫；卡片上提供「去小红书搜」链接/深链（手机点击拉起小红书 App 或网页搜索对应关键词），用户看中后可把菜谱文字/链接存回自定义菜谱

## 4. 录入与 AI 流程
- 拍照识别主流程（用户无视觉 API Key）：朋友用 GPT 拍照识别英文包装/冰箱食材 → 页面提供「复制指令」按钮复制预设 prompt（要求只输出严格 JSON 数组，字段仅 `name`（中英文食材名）、`quantity`、`unit`、`location`（chilled/frozen/ambient）、`shelf_days`，不含 `category`）→ 用户把 GPT 返回的 JSON 粘回 App「粘贴导入」→ 后端 `normalizeItem` 按 392 项清单补全 `name_en/name_zh/location/shelf_days/unit/category`（未给 location/days 时用清单默认，未命中清单退回位置默认天数）→ 解析成极简确认列表（中文名优先显示、天数、勾选框）→ 点「确认」批量入库
- 兼容兜底：用户粘贴非标准文本时，若 `.env` 配置了 `DEEPSEEK_API_KEY`，可调用 DeepSeek 文本 API 辅助解析成标准 JSON
- DeepSeek API Key 限制：官方文字接口不能看图，图片识别不调用 DeepSeek；Key 由用户之后自行填入服务器 `/srv/kitchen/.env` 的 `DEEPSEEK_API_KEY=`，绝不写进代码或 Git
- 预留接口（供后续小爱音箱联动，本期只预留后端 API 路径并在 SPEC 记录）：
  - 查询快过期食材摘要接口（供语音 TTS 播报）
  - 触发按临期食材+调料生成推荐菜谱并写入推荐列表接口（语音触发后用户打开 App 即可看到）
- 调料粘贴导入（与食材并列、互不混淆）：
  - Spices 右上角 `+` 弹层分 `勾选` / `粘贴导入` 两个标签；`勾选` 顶部为自定义单名字输入 + `添加`（后端自动匹配中文名与 `kind`），下方为全量预设/自定义勾选列表（每行可二次确认 `删除`）
  - `粘贴导入`：`复制指令` 调 `/api/prompt` 取 `spicePrompt`（输出 JSON 对象或数组 `{"name":"调料名"}`，中英文皆可，不含句号），粘贴后 `解析` 调 `POST /api/import/parse`（`{mode:'spices', text}`，先提取 JSON 并做 `matchSpice` 去重与 `kind` 补全，非 JSON 走 DeepSeek 兜底，无 Key 返回 400 `请粘贴 JSON`）→ 生成带粉类/水类型图标与勾选框的确认列表 → `确认` 批量调 `POST /api/spices`（现支持单对象、`items` 数组或裸数组，已存在行只启用不改 `kind`/`status`，新行自动写入 `name_en/name_zh/kind`）批量启用/入库
- 已预留语音接口路径（需登录 Cookie 或 `Authorization: Bearer <SESSION_SECRET>`）：
  - `GET /api/voice/expiring`：返回 `{text, count, items}`，`text` 为 3 天内到期食材中文播报句
  - `POST /api/voice/generate`：触发 DeepSeek 生成并写入推荐列表，返回 `{text, count, ids}`（未配 Key 返回 503）

## 5. 登录与安全
- 共用一个访问密码（值在 `/srv/kitchen/.env` 的 `KITCHEN_PASSWORD`，公开文档与 Git 中绝不出现明文密码）
- 登录页只有密码框和进入按钮；登录成功后下发 HttpOnly Cookie（用 `SESSION_SECRET` 签名/随机会话），手机浏览器保持长期登录
- 对外暴露必须 HTTPS（已实现：lego 签 Let's Encrypt IP 证书，独立目录 `/var/lib/lego-kitchen` 与脚本 `deploy/kitchen-cert.sh`、独立 `kitchen-cert.timer`，不影响 portal；证书复制到 `/etc/kitchen/tls/` 属 `root:kitchen` 640，后端热加载免重启）；HTTPS 监听 `0.0.0.0:9443`，原 `127.0.0.1:18089` HTTP 保留供本机/SSH 隧道访问；待用户在阿里云轻量控制台防火墙手动放行 TCP `9443` 后，用 `https://8.210.189.79:9443` 访问，并确认 iOS Safari 和 Android Edge 可安装 PWA

## 6. PWA 与推送
- 必须有 `manifest.webmanifest`（`display: "standalone"`，名称 `Kitchen`）、简洁图标、Service Worker（保证可安装性与基础离线壳）、iOS `apple-mobile-web-app-capable` 等 meta
- iPhone 提示用户用 Safari「分享 → 添加到主屏幕」；Android 用户浏览器是 Edge（底部 `≡` 菜单里有「安装应用 / 添加到主屏幕」）
- 网页推送后续看实测（Android 走 FCM 在国内 ROM 可能不稳），第一版先保证 App 内数据实时拉取更新

## 7. 执行阶段与当前进度
- [x] 服务器安装 `git`，创建 `/srv/kitchen` 结构，初始化 git（branch main），写好 `.gitignore`、`.env`（600）和本 `SPEC.md`
- [x] 生成服务器 GitHub Deploy Key（`/root/.ssh/kitchen_deploy_ed25519`），配置服务器 git 凭据推送 `https://github.com/ZIzi821/Kitchen.git`（公开仓库但 Deploy Key 更省事，或检查服务器到 github.com 的 SSH 连通）
- [x] 后端 `server/`：内置 `node:sqlite` 建表 + HTTP 服务（零依赖），实现食材/调料/菜谱/推荐/导入 API 与密码登录 Cookie 校验
- [x] 前端 `public/`：极简 PWA（底部 3 标签：Fridge / Spices / Recipes，加号弹层录入与粘贴导入）
- [x] 创建低权限用户 `kitchen`，写 systemd `kitchen.service`（已 enable），监听 `127.0.0.1:18089` 启动并通过全部接口自测
- [x] 用无头浏览器在服务器 `/tmp` 截手机尺寸图（390×844@2x：登录/Fridge/粘贴导入/Spices/Recipes）检查极简风格和零句号，全部通过；截图与临时脚本/浏览器缓存看完即删，测试数据已清空，库内当前 0 食材 0 菜谱
- [x] 内测通过，配好 HTTPS（lego IP 证书 + 独立 timer 自动续期）与 `9443` 监听、登录限流（单 IP 10 分钟 10 次失败返回 429 `稍后再试`）与 HTTPS `Secure` Cookie
- [x] 阿里云轻量控制台防火墙已放行 TCP `9443`，外网实测 `https://8.210.189.79:9443` 返回 200、证书链系统默认信任（`ssl_verify_result=0`）、公网登录下发 `Secure` Cookie；手机添加到主屏幕待用户实机确认
- [ ] 用户提供 `DEEPSEEK_API_KEY` 填入 `.env` 后联调菜谱生成与非标准文本解析兜底
- [ ] 后续用户买小爱音箱后做固定口令桥接联动（先简单触发播报与菜谱生成，不一开始做小爱开放平台审核技能）

## 7.1 当前运行状态备注（原地更新）
- Git：Deploy Key `/root/.ssh/kitchen_deploy_ed25519` 已加官方指纹 known_hosts，SSH 别名 `github.com-kitchen` 验证通过并已 push `origin/main`
- 服务：`kitchen.service` active（`User=kitchen`，`Restart=on-failure`，开机自启已 enable），仅绑定 `127.0.0.1:18089`，未改防火墙、未动 Xray/Portal/dsh
- `.env` 属主改为 `kitchen:kitchen`、权限仍 `600`，供低权限服务进程读取；`DEEPSEEK_API_KEY` 当前仍为空，生成/文本兜底已做无 Key 友好降级
- HTTPS：`TLS_PORT=9443` 已写入 `.env`（权限属主不变），`kitchen.service` 同时监听 `127.0.0.1:18089` 与 `0.0.0.0:9443`；`kitchen-cert.timer` 每 12h 续期，`setSecureContext` 每分钟检测证书文件变更热加载
- 调料 UI 迭代：中文移到英文名后小灰字内联、全局字号上调约 1-2px、新增 `kind`（bottle/shaker）细线 SVG 图标可点击切换并持久化（390px 实测零溢出零重叠）；临时截图脚本与浏览器已清理
- 截图额外验证：服务器已装 Noto Sans CJK SC 字体供无头浏览器中文渲染；无头点击登录、模板粘贴解析入库、切标签、`生成` 无 Key 提示均通过，渲染文本零 `。` 零 JS 报错
- 已实测通过：未登录 401、密码登录 HttpOnly 30 天 Cookie、JSON 围栏解析、批量入库、临期/过期排序、数量修改、吃掉删除、三组匹配（现在能做/只差一点点/优先清库存）、`Out` 调料不计入齐套、菜谱步骤去句号、无 Key 友好报错、语音接口 Bearer 鉴权与播报文案
- 2026-12-30 录入时点位置按钮跳掉修复（SW v13）：根因是 `pointerdown` 点到非输入框（如 `冷冻` 按钮）和 `focusout` 移焦到 button 都会立刻清 `sheetTyping` 退出 `kb-open`，而软键盘仍开着，弹层从上半屏掉回底部落进键盘后；现改为弹层内部任意点击保持紧凑定位不动，`focusout` 只在焦点真正离开 `.sheet`（非 button 在弹层内）时退出，`kb-open` 自动回弹由键盘收起视口恢复、Enter、焦点出弹层或关闭弹层触发。jsdom 模拟输入 `猪肉` 后键盘未收时点 `冷冻`（切 frozen/默认 30 天/名称保留且弹层不退出 kb-open）与 Enter 回弹全过，未写测试数据到库，临时依赖已删
- 2026-12-31 全景厨房重做与真实浏览器截图验证（已 push，SW v22）：首版 CSS `matrix3d` 全景存在三重 bug——① CSS 选择器误写 `.kf-mat-x .f-y`（空格父子）而类在同一元素上，柜体无背景边框导致整片隐形；② 镜头透视误用 `f/(f+z)` 且平移方向反了把家具推到视口外；③ 墙面/地板巨平面中心深度靠前被 Chrome `preserve-3d` 排序画到柜子前面。修复过程改用本机 Chrome `--headless=new` + CDP（纯内存脚本，本地不留代码文件，临时截图用完即删）真实截图迭代，确认后弃用全景 CSS 3D 平面改为等轴测 SVG + 画家算法排序（冰箱近景仍用已验证的 CSS 3D 开门）。最终截图人工目视确认构图居中无裁切、烤箱窗/拐角/水池/冰箱标签/岛台常温字样/吊灯全部清晰，点全景冰箱进 `冰箱`、点全景岛台进 `台面` 均实测生效；界面零 `。`，用户数据零改动，本地与服务器 `/tmp` 临时文件全部清理
- 2026-12-31 厨房整体 3D 结构上线（已 push，SW v14）：参照用户两张厨房实拍图实现全景 L 厨房 + 冰箱近景 + 黑色岛台常温台面近景三视图；严格 jsdom（捕获 `jsdomError`）实测开场镜头动画仅一次、点全景冰箱进近景、双门开合与预选位置、台面常温卡片渲染（用户 `Maki`/`咖拉` 均常温直接显示在台面上）与点击编辑、`+` 预选常温 14 天、切回全景不重播动画、零 `。` 零错误；未写入任何测试食材，临时脚本与依赖已清理
- 2026-12-30 双门冰箱开场与开门动画（已 push，SW v12（后续升级为 3D 立体机身，门体加高为 176/336px，宽不变，SW v12）：严格 jsdom（捕获 `jsdomError` 与全局异常，`try/finally` 清理测试数据）实测开场动画仅冷启动播一次、上下门标签与数量准确、上门点击为同一 DOM 节点切 `.open` class（CSS 过渡可执行）、下门冷盘/临期暖色、门内点食材弹编辑且关门状态保持、门开时点 `+` 预选对应位置、`关上` 按钮、常温折叠展开；用户食材 id 29/33 全程未动，临时脚本与依赖已清理
- 2026-12-30 调料分组与调料批量导入（已 push，SW v10）：新增 `server/spice-catalog.js`（157 项）与 `spicePrompt`；`POST /api/spices` 支持批量与自动匹配形态/中文名；`/api/import/parse` 支持 `mode:'spices'`；Spices 按 `粉类`/`水类型` 分组，`+` 弹层双标签。API 与严格 jsdom（捕获 `jsdomError`）实测分组渲染、粘贴解析 3 项确认导入、`toggle-kind` 跨组持久化全过，测试后用户原 9 个启用项（含用户自加的 `Maki`）的 `status`/`kind`/`enabled` 与启动前完全一致，临时依赖与脚本已删除
- 2026-12-29 入库综合精简与清单上线（已 push）：
  - 修复 `kbShrinkSeen is not defined`：此前删声明时残留两行 `kbShrinkSeen` 读写（非严格模式写未声明变量挂全局、未赋值即读抛 ReferenceError），已彻底删除并 grep 确认零引用
  - 后端新增 `server/catalog.js`（392 项食材 + `matchFood`）与 `GET /api/catalog`；`IMPORT_PROMPT`、无 Key 提示文本、`/api/import/parse` 的 DeepSeek 兜底 system prompt、`app.js` 的 `FALLBACK_PROMPT` 全部改为新五字段 `name/quantity/unit/location/shelf_days`
  - 前端移除 `TEMPLATES` 下拉与分类下拉，手动入库只剩 名字/位置/数量/单位/保质天数；编辑食材弹层也合并为单个 `名字` 输入框（原名未改则保留原 `name_en/name_zh`）
  - 调料改两档 `有/无`；测试中顺手修正了 `normalizeItem` 误用 `hit.days`（`matchFood` 返回键为 `shelf_days`）导致清单默认天数未生效的问题
  - 验证：jsdom 开启 `virtualConsole` `jsdomError` + `uncaughtException`/`unhandledRejection` 严格拦截（此前默认 virtualConsole 吞掉事件回调异常导致漏报），实测自动天数与 `自动` 标签、手动改天数隐藏标签、纯中文/清单提交入库与二次删除、两档 `有/无` PATCH 与恢复、桌面鼠标零跳动、零 `。` 零错误；API 实测清单补全天数（全脂牛奶 7d、后腿肉 4d）与新 prompt 无 category；测试后用户自录的 2 条食材与原有调料状态完整保留，临时 jsdom 与脚本已清理
- 2026-12-29 内测 bug 修复（已 push）：
  - 位置点击清空名称：根因是 `manual-loc` 重绘整个 sheet 而输入只存在 DOM；改为 `saveManualForm()` 存 `S.manual` 草稿 + 位置按钮原地切 `.active` class 不重绘（顺带自动带出该位置默认天数），`手动/粘贴导入` 标签来回切换草稿也保留，提交成功或从主页点 `+` 才重置草稿
  - 键盘遮挡输入框（最终方案，SW v6）：根因之二为用户实测 Android 浏览器/输入法弹键盘时既不缩小 `visualViewport` 也不改 `innerHeight`，靠键盘高度事件永远无法触发；现改为「输入框 focusin 即标记 `sheetTyping`」驱动：给弹层加 `kb-open` 把 sheet 改为 `position: fixed` 并钉到屏幕上半部（若 vv/innerHeight 有缩小取实测值，否则按 `maxVVH * 0.56` 估算可见高度），只用内层 `.sheet-body.scrollTop` 把焦点输入框滚到可见区安全位置（禁用 `scrollIntoView` 防止 Safari 乱滚整页），focusin 后 30/150/350/650ms 多次校正，切输入框不退出，blur 离开输入框 260ms 后恢复底部弹层并清除 inline top/height 与 `--vv-h`；所有 `input/select/textarea` 强制 16px（防 iOS 自动放大）；viewport 保留 `interactive-widget=resizes-content`
  - 食材支持纯中文名保存：`name_en` 可留空只填中文名（placeholder `可单填`），前端与后端 `normalizeItem`/`PATCH` 均回退用中文名作 `name_en`，列表 `row-sub` 对相同中英文去重不重复显示；`f-name`/`f-zh` 框内 placeholder 已按要求清空（标签改为 `英文名`/`中文名`），SW 缓存升级至 `kitchen-shell-v7`
  - 键盘与中文入库验证：服务器 CDN 下载浏览器被限速至约 100KB/s，改用 npm 小包 `jsdom` 直接加载真实 `app.js` 对接真实后端（模拟完全不改变 `visualViewport`/`innerHeight` 的最坏键盘 + 内部滚动容器坐标模型），实测底部输入框滚至 `top:181 bottom:225`（估算键盘顶 `473` 上方）、切输入框保持 `kb-open`、blur 恢复底部弹层、纯中文 `纯中文测试菜` 入库无重复副标题、二次点击删除成功，用户自录 2 条食材未动；测试脚本与 jsdom 均已删除
  - 输入法 `˅` 收起不触发 blur 导致弹层卡在半屏顶部的修复（SW v7）：`kb-open` 时 `.backdrop` 强制 `inset:0` 铺满全屏不再露白底；进入/退出紧凑输入态改为纯事件驱动（只由 `focusin` 开启，`syncViewport` 内不再轮询 `activeElement` 防复活），捕获阶段 `pointerdown` 点到任何非输入框（位置按钮/模板/确认/关闭/遮罩）立即清 `sheetTyping` 恢复完整底部弹层并保留草稿；若浏览器上报过键盘缩放（`kbShrinkSeen`），`visualViewport` 高度恢复即视为键盘收起（覆盖输入法 `˅` 隐藏不 blur 场景）。jsdom 实测上述全部场景通过，用户 2 条食材未动，临时脚本与依赖已清理
  - 桌面误触紧凑模式与键盘自动回弹（SW v8）：新增 `touchMode`（初值取 `matchMedia('(pointer: coarse)')`，`pointerdown` 按 `pointerType` 为 mouse/touch 动态更新），桌面鼠标点击输入框永不进入紧凑模式、弹层零移动零滚动；普通弹层打开时不再隐藏 `.nav`（仅 `kb-open` 隐藏）；自动回弹不依赖 blur/外部点击——跟踪本次输入期间 `minVVH`，在 resize 事件中 `vhNow >= minVVH + 80 && vhNow >= maxVVH*0.88` 即判定键盘收起并自动恢复底部弹层（兼容 60fps 逐帧收起动画），输入框按 Enter 也立即 blur 并收起回弹。jsdom 双场景实测全过（桌面鼠标零跳动、手机底部输入框 152–196px 可见、无 blur 逐帧收起自动回弹、纯中文入库与二次删除、用户 2 条食材未动）
  - 验证：390×844@2x 无头 Chromium 全过（位置切换保留输入、跨标签草稿保留、食材/调料/菜谱二次确认删除、调料改名同步菜谱引用、模拟键盘视口压到 380px 时 sheet 底边 380px 且焦点输入框在 234–280px 可见区内、底栏隐藏、零 `。`、零 JS 报错）；测试期间用户自录的 `Maki` 数据全程未动；临时 Playwright/浏览器/截图与本地临时截图目录均已删除（截图测试新装系统库 `cups-libs`、`pango`）

## 8. 服务器既有隔离规则（勿破坏）
- `dsh` 用户（uid 991）受 `dsh-guard.service` nftables 限制，无法访问 tailnet 和 9180/9181/10085；本项目服务不要依赖 dsh 用户访问，也不要改动 `dsh-guard`、`xray-api-guard`
