# 雪夜暖屋 · 给肥肥的圣诞小屋

给肥肥的互动圣诞礼物：**Blender 参数化建模 → glTF(.glb) → Three.js 可探索的雪夜木屋**。
20 个相框（12 张真实照片 + 8 张留白占位）、16 封带图案的情书（落款 zsc）、6 个可拆礼盒、14 个礼盒、
会唱歌的唱片机（手动播放）、小狗与小猫、12 个隐藏铃铛、6 幕约 40 秒的文字烟花秀（带音效）、
以及可以**第一人称 / 第三人称走出去玩**的「小人漫游」模式（扔雪球、滑冰、雪橇、烤火、望远镜、铃铛墙、许愿树、邮筒明信片……）。

整个文件夹分两部分：

- **根目录 = 网站本体**（可直接部署到 GitHub Pages，纯静态、无后端、离线可用）
- **`modeling/` = 建模与设计资料**（Blender 工程、参数化建模脚本、渲染图、概念图、参考图、两版设计方案）

---

## 一、本地预览

直接双击 `index.html` 不行（ES Module 与 fetch 需要 http 协议），在本目录起一个静态服务器即可：

```bash
cd ~/Desktop/圣诞快乐
python3 -m http.server 8765
# 浏览器打开 http://localhost:8765
```

手机和电脑在同一个 Wi-Fi 下时，手机浏览器打开 `http://<电脑的局域网IP>:8765` 也能直接看（带触屏摇杆与「互动 / 扔雪球」按钮）。

---

## 二、部署到 GitHub Pages（免费、约 3 分钟）

### 方式 A：网页上传（不用装 Git）

1. 登录 GitHub → 右上角 `+` → **New repository**，名字例如 `christmas-house`，选 **Public**，不要勾选任何初始化文件，点 **Create repository**。
2. 在新仓库页面点 **uploading an existing file**。
3. 把 `圣诞快乐` 文件夹里的**全部内容**（`index.html`、`config.json`、`photos.json`、`js/`、`assets/`、`vendor/`、`photos/`、`music/`、`notes/`、`.nojekyll`、`README.md`，以及 `modeling/`）拖进上传区。
   - 注意：要拖文件夹**里面的内容**，而不是把 `圣诞快乐` 整个文件夹拖进去，否则首页会变成 `/圣诞快乐/index.html`。
   - `.nojekyll` 是隐藏文件，macOS 访达里按 `⌘ + Shift + .` 可显示；如果漏传了也没关系，但传上更好。
4. 底部填一句提交说明，点 **Commit changes**，等上传完成。
5. 仓库顶部 **Settings → Pages**：`Source` 选 **Deploy from a branch**，`Branch` 选 **main**、目录选 **/(root)**，点 **Save**。
6. 等 1~2 分钟，页面顶部会出现网址：`https://<你的用户名>.github.io/christmas-house/`。
   - 如果样式/模型没加载出来，强刷一次（`⌘ + Shift + R`）。

### 方式 B：命令行（装了 Git 的话）

```bash
cd ~/Desktop/圣诞快乐
git init
git add -A
git commit -m "Christmas house gift 2.0"
git branch -M main
git remote add origin https://github.com/<你的用户名>/christmas-house.git
git push -u origin main
```

然后同样在仓库 **Settings → Pages** 里把 `main` 分支的 `/(root)` 设为发布源。
（`modeling/` 里的 `.blend` 和图片有 45MB 左右，只是资料，不影响网页运行；不想传也可以加 `.gitignore` 忽略它。）

> 其他静态托管（Vercel / Netlify / 对象存储 / 自建 Nginx）同理：把根目录整个上传即可。
> 部署在**子路径**下（如 `https://xxx.github.io/christmas-house/`）也没问题，所有资源都是相对路径。

---

## 三、目录结构

```
圣诞快乐/
├── index.html              入口页面（全部 UI、弹层与样式）
├── config.json             标题、开场白、8 个机位、8/14/20 三封进度信、终章长信、雪人/小狗/小猫台词、提示语
├── photos.json             20 个相框槽位：照片文件、比例、位置、配文、是否留白
├── .nojekyll               告诉 GitHub Pages 原样发布（不要用 Jekyll 处理）
├── README.md               本说明
│
├── assets/
│   ├── exterior.glb        外观 + 整座院子（房子、门廊、栅栏、雪松、雪人、冰场、雪坡、雪橇、大圣诞树、集市、铃铛墙、篝火、冰屋、天文台、许愿树、发射架…）约 7.5 MB
│   └── interior.glb        室内（客厅/餐厅厨房/卧室/书房/阁楼、家具、小狗、小猫、唱片机、礼盒、相框与信封锚点）约 3.6 MB
├── photos/                 20 个槽位：01_rot…12 为真实照片，13.jpg…20.jpg 为留白占位图（见 photos/README.txt）
├── music/
│   ├── playlist.json       4 首歌（标题/歌手/时长/封面配色/歌词卡三句）
│   └── README.txt
├── notes/
│   └── notes.json          16 封信（标题、地点、信封图案、正文；落款 zsc）
├── js/
│   ├── main.js             场景、8 个机位、相框/邮册、礼盒、唱片机面板、烟花控制、铃铛、愿望、明信片、终章、宠物、主循环
│   ├── roam.js             小人漫游：第一/第三人称、键鼠/触屏摇杆、攀爬、雪球、冰面惯性、雪橇、烤火、望远镜、交互提示
│   ├── outdoor.js          户外环境：月亮、极光、圣诞老人夜航、脚印、呼吸白雾、粒子池、大圣诞树逐层点亮、篝火火焰
│   ├── fireworks.js        烟花引擎：牡丹/金柳/环形/双环/爱心/棕榈/十字花/频闪/文字烟花 + 喷泉 + 屋檐瀑布 + 闪光
│   ├── patterns.js         程序化贴图：16 种信封纹样、信纸抬头、愿望牌
│   ├── audio.js            环境音（风+壁炉）、播放列表、播放闪避、音效（铃声/爆炸/发射/噼啪/狗叫/猫叫/冰刀/雪橇…）
│   └── colliders.js        漫游碰撞盒（export_collision.py 自动生成）
├── vendor/three/           本地化的 Three.js r170 及所需 addons（离线可用）
│
└── modeling/               建模与设计资料（不参与网页运行）
    ├── winter_house.blend   Blender 5.3 工程（约 3150 个对象，程序化材质）
    ├── scripts/
    │   ├── build_house.py      参数化建模脚本（房屋主体 + 调用 build_v2 生成 2.0 的家具/宠物/户外内容）
    │   ├── build_v2.py         2.0 新增内容：室内装饰与家具、小狗小猫、礼盒、铃铛、整座院子
    │   ├── export_glb.py       压平材质、合并网格、导出 exterior.glb / interior.glb
    │   └── export_collision.py 导出漫游碰撞盒 → ../js/colliders.js
    ├── renders/            6 张 Blender 渲染图（外观×2、客厅、餐厅、卧室、阁楼）
    ├── concept/            10 张前期概念图
    ├── reference/          参考图与拆分参考
    ├── 设计方案.html        1.0 设计方案
    └── 设计方案-2.0.html    2.0 设计方案（顶部有「定稿说明 · 最终执行版」）
```

---

## 四、能玩什么

### 导览模式（8 个机位）
- 底部导航：屋外 / 前院 / 客厅 / 餐厅厨房 / 卧室 / 书房 / 阁楼 / 后院；拖动环视、滚轮或双指缩放，范围限制在房间内。
- 右上角：漫游、唱片机、烟花、邮册、明信片、声音。

### 场景里的交互点
- **20 个相框** `PhotoAnchor_01…20`：点击放大成拍立得；12 张真实照片 + 8 张带编号的留白占位卡（把同名文件放进 `photos/` 即可替换）。发现一张灯笼 +1。
- **16 封信** `NoteAnchor_01…16`：墙上的信封带 16 种纹样，点击展开信纸（抬头、逐段浮现、邮戳、艺术字落款 zsc）；右上角「邮册」可一次看全并标出未读。
- **6 个可拆礼盒**：拆丝带 → 盒盖弹开 → 弹出礼物卡：
  - G01 愿望券 · G02《小熊》歌词卡（自动开始放这首歌）· G03 热可可券（壁炉火更旺 + 桌上出现冒热气的可可）
  - G04 今晚早点睡（卧室灯光变暗、床头星星灯亮起）· G05 星星命名卡「肥肥星」（望远镜里能看到）· G06 雪球 +3 发小烟花（在雪橇上）
- **唱片机**（客厅边柜）：点击打开播放器面板；**手动点播放才开始**，唱片旋转、进度可拖、上/下一首、歌词卡轮播，播放时环境音自动压低。
- **烟花按钮**（客厅楼梯边墙）/ 右上角「烟花」面板：整场 6 幕约 40 秒演出、快捷文字「肥肥 / 圣诞快乐 / LOVE / 我喜欢你 / 平安喜乐 / 新年快乐 / 万事顺意 / 一起看雪」、自定义文字、循环文字、放几发小烟花、停下。
- **壁炉** 添柴、**圣诞树顶星**、**床头灯**、**雪人**、**阁楼圆窗**许愿、**小狗 / 小猫**（点一下有台词）、**邮册**、**明信片**（下载 PNG）。
- **12 个隐藏铃铛**：散落在屋内外，走近自动拾取并叮一声；集齐 12 个触发极光增亮 + 「肥肥」文字烟花彩蛋。
- **进度**：8 张 / 14 张各触发一封信；20 张触发终章：全屋熄灯 → 镜头拉到屋外 → 完整烟花秀 → 长信 + 你的愿望。

### 小人漫游（第一人称 / 第三人称）

进入房子后，右上角点 **「漫游 小人」**（或开场页的「或者，让小人替你走进去 →」），从门廊开始自己走：

| 操作 | 电脑 | 手机 / 平板 |
|---|---|---|
| 移动 | `W A S D` 或方向键（`Shift` 快走） | 左半屏拖动（出现虚拟摇杆） |
| 环视 | 鼠标（点击画面锁定指针；未锁定按住拖动也可以） | 右半屏拖动 |
| 互动 | `E` 或鼠标左键 | 右下角「互动」按钮（有目标时发亮） |
| 扔雪球 | `F` | 右下角「扔雪球」按钮 |
| 切换第一 / 第三人称 | `V` | 顶部「视角」按钮 |
| 退出漫游 | `Esc`（指针未锁定时）或顶部「退出漫游」 | 顶部「退出漫游」 |

屋里：前门走近自动开，楼梯上二楼，木梯爬阁楼，走廊尽头是圆窗小屋；相框、信封、礼盒、唱片机、烟花按钮、壁炉、树顶星、床头灯、宠物都能对准互动。

院子里（全部可玩）：
- **扔雪球**：3 个雪堆补弹，3 个靶子 + 雪人可打中；打中靶子会有铃声 / 小烟花 / 雪人悄悄话。
- **冰场**：独立惯性物理，滑行转向变「溜」；东侧入口可进出，围栏边会被挡住。
- **雪坡雪橇**：走到坡顶互动，自动沿雪道滑下。
- **篝火取暖**：靠近有暖光遮罩 + 小人呵气搓手动画。
- **天文台望远镜**：圆形镜筒视野，微调方向看「肥肥星」、极光和月亮。
- **铃铛墙** 12 音、**许愿树**挂愿望牌（存本地）、**大圣诞树**逐层点亮、**邮筒**写明信片、**雪橇旁礼盒**。
- **氛围**：脚印、呼吸白雾、极光、月亮、约每 3 分钟一次的圣诞老人雪橇夜航（远处会有铃铛声）。

---

## 五、可替换素材（不用改代码）

| 想改什么 | 改哪里 |
|---|---|
| 20 张照片 | 覆盖 `photos/13.jpg…20.jpg` 即可替换留白占位；映射与位置见 `photos/README.txt` / `photos.json` |
| 照片配文 | `photos.json` → 每个槽位的 `caption` |
| 16 封信 | `notes/notes.json`（`id` 对应 `NoteAnchor_01…16`，`pattern` 决定信封纹样，`sign` 为落款） |
| 三封进度信 + 终章长信 | `config.json` → `progress` / `finale` |
| 开场白 / 宠物台词 / 提示 | `config.json` → `intro` / `dogLines` / `catLines` / `hints` |
| 背景音乐 | 把 mp3 放进 `music/`，在 `music/playlist.json` 的 `tracks` 里加一行（含 `lines` 歌词卡） |

---

## 六、重新生成模型 / 碰撞盒（可选，需要 Blender 5.3）

`modeling/scripts/` 里是整套参数化管线，改完脚本后在 `modeling/` 目录下依次运行：

```bash
cd ~/Desktop/圣诞快乐/modeling
BLENDER=/Applications/Blender.app/Contents/MacOS/Blender

# 1) 从零重建整栋房子（含 2.0 的家具/宠物/院子，约 1 分钟），保存 winter_house.blend
$BLENDER -b --python-expr "import sys; sys.path.insert(0, 'scripts'); import build_house, bpy; build_house.main(); bpy.ops.wm.save_as_mainfile(filepath='winter_house.blend')"

# 2) 导出网页用的两个 glb（覆盖 ../assets/exterior.glb、../assets/interior.glb）
$BLENDER -b winter_house.blend --python scripts/export_glb.py

# 3) 导出漫游碰撞盒（覆盖 ../js/colliders.js）
$BLENDER -b winter_house.blend --python scripts/export_collision.py
```

> 导出脚本会自动识别目录：在 `modeling/` 里运行时输出到 `../assets/` 与 `../js/colliders.js`；
> 在原工程目录（`scripts/` + `gift-house/`）里运行时输出到 `gift-house/assets` 与 `gift-house/js`。

---

## 七、常见问题

- **照片没显示？** 12 张已就位；13–20 号是留白占位卡，覆盖同名文件即可替换。
- **没有声音？** 浏览器要求先有一次点击才能播放音频；点过「走进去」后右上角「声音」要是「开」。音乐不会自动播放，要在唱片机面板点播放。
- **部署后打开是 404？** 确认仓库根目录直接有 `index.html`（不是 `圣诞快乐/index.html`），且 Pages 的发布分支/目录是 `main` + `/(root)`。
- **更新后页面没变？** GitHub Pages 有缓存，等 1~2 分钟并强刷（`⌘ + Shift + R`）。
- **手机上有点卡？** 已针对手机降低渲染分辨率、粒子数与视野范围；关闭其他标签页，或用电脑浏览器体验更流畅。
