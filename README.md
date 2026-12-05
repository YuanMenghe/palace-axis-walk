# 御道 · 紫禁城中轴慢行

**在线体验**：[https://yuanmenghe.github.io/palace-axis-walk/](https://yuanmenghe.github.io/palace-axis-walk/)

> 本项目使用 **MiniMax M4** 开发制作。

浏览器里的 3D 第一人称慢节奏游览游戏：从午门走到神武门，沿途是内金水桥、太和门、太和殿三台与三大殿、乾清门、后三宫、御花园。昼夜约 15 分钟循环，四季约 5 分钟一换，7 件故宫文物散落在路边，可看可不开。

## 预览

| | |
|---|---|
| ![起始界面](shots/f10_title.png) | ![太和殿](shots/f03_taihe.png) |
| ![太和殿内](shots/f05_interior.png) | ![乾清宫黄昏](shots/f06_qianqing_dusk.png) |
| ![御花园秋景](shots/f07_garden_autumn.png) | ![冬雪中轴](shots/f08_winter.png) |
| ![宫灯夜景](shots/f09_night.png) | ![中轴舆图](shots/f11_map.png) |

## 怎么玩

直接打开上方 [GitHub Pages 在线地址](https://yuanmenghe.github.io/palace-axis-walk/)即可游玩；也可本地构建后双击 `dist/index.html`，用 Chrome / Edge / Firefox / Safari 离线打开（单文件自包含）。

- 桌面：点击画面锁定视角；WASD 或方向键行走，Shift 略快；E 或点击查看文物；M 或 Tab 打开舆图；Esc 暂停。
- 手机：左半屏按住拖动行走，右半屏拖动转向；走到光晕处点提示查看。
- 舆图（右上角图标或 M 键）：点图上的圆点或下方地名，直接前往该处，不必从午门重走。
- 右上角齿轮：手动拖动时辰、选季节、锁定当前状态、切画质、调音量。

默认从午后开始，走到后段正好黄昏亮灯。走到神武门前会弹出结束卡，可以继续漫步或重开。

中轴线可以一路走通：太和门、太和殿、中和殿、保和殿、乾清门、乾清宫、交泰殿、坤宁宫、坤宁门、天一门、钦安殿、承光门、顺贞门的明间前后都开着，殿内只有柱网和宝座。

## 目录

| 路径 | 内容 |
|---|---|
| `dist/index.html` | 构建产物，单文件（由 GitHub Actions 自动构建部署） |
| `src/` | 源码（Three.js r187） |
| `assets/textures/` | CC0 PBR 贴图与来源清单 `CREDITS.md` |
| `assets/models/` | 预计算的雕塑网格（铜狮、铜鹤、铜龟） |
| `shots/` | 场景预览截图 |
| `tools/` | 贴图下载、模型预计算、无头截图、路线测试 |
| `docs/facts.md` | 文物、匾额、建筑数字的史实核查表与出处 |
| `.github/workflows/deploy.yml` | GitHub Pages 自动构建与部署工作流 |

## 重新构建

```powershell
npm install
node tools/fetch-assets.mjs      # 下载 CC0 贴图（已存在则跳过）
node tools/gen-models.mjs        # 预计算雕塑网格（已存在可跳过）
node build.mjs                   # 输出 dist/index.html
```

调试用参数：`node build.mjs --dev`（不压缩）、`--no-assets`（不内嵌贴图，验证程序化备用贴图）、`--no-relics`（跳过文物模型）。

自检脚本（需要本机 Chrome）：

```powershell
node tools/shot.mjs '[{"name":"a","pos":[0,30],"yaw":0,"pitch":0.1,"time":14,"season":0}]' --gpu   # 指定机位截图
node tools/shot.mjs '[{"name":"route","runFile":"tools/route.js","timeout":200000}]' --gpu --log    # 自动走完全程
node build.mjs --preview=a; node tools/shot.mjs '[{"name":"v","model":"vase"}]' --page=preview-a --gpu   # 单看一件文物
```

## 做法说明

- 建筑、器物全部程序化建模：举折屋面与瓦垄、斗拱、椽子、隔扇窗棂、须弥座、栏杆螭首、匾额彩画。贴图用 Poly Haven / ambientCG 的 CC0 素材，彩画、匾额、裂纹、花石子路、珐琅纹样等用 Canvas 绘制。每套贴图都有程序化备用图。
- 瓦顶按需求用低饱和琉璃青，不是实景的明黄。
- 匾额用外檐殿名匾的真实文字（午門、太和殿、乾清宮……）。「建極綏猷」「正大光明」等是殿内匾，写在地点提示里。为统一观感，所有匾额都挂在正面前檐的额枋上；实景中重檐殿宇的匾额悬于两檐之间（见 `docs/facts.md` 任务 B）。
- 文物为真实藏品，介绍卡文字原创撰写，年代、尺寸等以 `docs/facts.md` 的核查结果为准。模型按实物特征程序化制作，不是扫描件。
- 声音全部用 WebAudio 实时合成，没有音频文件。

## 已知局限

- 没有在真实手机上测过，只做了触屏视口模拟。
- 殿内只有柱网、额枋和一张宝座，没有陈设；实景中钦安殿后无门、承光门常闭，游戏为让中轴线走通而敞开（见 `docs/facts.md` B11、B12）。
- 钦安殿殿名匾的形式未查到出处，按其余殿宇的通例做成竖匾。
- 雨雪不落进殿内、廊下和券洞（按屋顶高度图遮挡），殿内地面不积雪、不湿；浮尘不受影响。
- 内廷匾额实际是满汉合璧，这里只写了汉字。
- 铜壶滴漏的模型不含外面的方亭，座架布局是推断的；铜狮、铜鹤、铜龟是风格化的程序雕塑。
- 实景距离做了压缩：全程步行约 560 米，默认速度约 5–6 分钟走完。
