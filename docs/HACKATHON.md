# VisionOps 黑客松提交包

[本地试用](http://localhost:5193/) · [技术说明与实验数据](http://localhost:5193/#method) · [本地运行](../README.md)

**最快试演**　如赛事允许提交 HTML 附件，打开 `VisionOps.html`，选择「试用样例」里的「设备铭牌与仪表」，即可按下方流程操作。浏览器在本机解码图片，四个案例和实验数据随文件提供。单文件版未保存草稿，关闭前请下载复核记录。

从源码生成这个文件可执行 `npm ci` 和 `npm run build:standalone`，然后打开 `dist-pilot/VisionOps.html`。需要本地草稿时运行 `npm run dev`，上方两个本机地址仅供本机试演。赛事要求公开链接时，仍需提供可公开访问的入口。

## 可直接提交的简介

**项目名**　VisionOps 照片质检工作台

**中文简介**　巡检复核员收到一批设备照片，怎么把需要补拍的几张找全，并告诉现场人员该拍清哪里？VisionOps 在浏览器内筛查暗光和模糊，支持框选铭牌或仪表，对比原图与增强预览。复核员逐张决定，给拍摄人导出带备注的补拍清单，给验收方留下整批复核记录。照片留在设备上，无需登录。

**English summary**　VisionOps helps inspection teams review batches of photos on their own devices. Reviewers can prioritize dark or potentially blurry shots, check a nameplate or gauge up close, and compare original and enhanced views. A CSV retake list tells the photographer what to reshoot. Once every photo has a decision, a separate report records the outcome for the entire batch. No account is required.

## 用户与任务

以设备巡检复核员为示例。他收到一批照片，需要检查每张图是否足以辨认目标细节。只发消息说「第三张看不清」容易引起再次确认。一条包含文件名和补拍要求的记录，例如「补拍铭牌，正对拍摄并补光」，可以直接交给拍摄人。现场照片的可用性由复核者结合交付要求判断。

**主流程**　导入照片 → 按需导入验收清单核对收图 → 对照逐图要求、质量提示和原图 → 人工确认并备注 → 交付首轮清单 → 对比交回照片并记录每轮结论。

## 80 秒现场演示

| 时间 | 屏幕动作 | 讲解要点 |
| --- | --- | --- |
| 0–10 秒 | 打开首页。 | 「巡检照片成批交过来时，我要找出看不清的关键细节，并告诉拍摄人哪张该怎么重拍。」 |
| 10–25 秒 | 点「试用样例」，打开「设备铭牌与仪表」，切到「有提示」。 | 「工作台按暗区和边缘响应提供提示。我可以直接定位到这张照片，再看具体指标。」 |
| 25–45 秒 | 选中一张偏暗图，拖动对比控件，点「标记补拍」并填备注。 | 「我看的是关键细节能不能辨认。这张我确认补拍，并注明要拍清的位置、角度或光线。」 |
| 45–65 秒 | 用「下一张待复核」逐张确认其余照片，按需要补拍并写明要求。全部完成后导出补拍清单和复核记录。 | 「中途导出的清单会写明还有几张没看。复核完成后，拍摄人只看补拍项，验收方能查到全部四张的决定。」 |
| 65–80 秒 | 打开技术说明，切换一个失败样例，指向原始实验数据。 | 「平滑物体和噪声都会影响清晰度指标。技术页展示这些边界、复现方式和实际测量结果。」 |

「设备铭牌与仪表」「户外设施巡检」「砌体外观验收」使用 12 张公开照片，「夜间仓储」使用 3 张合成图。[样例来源与许可](../public/demo/field-cases/sources.json) · [逐图演练任务](../src/features/trialTasks.ts)

### 评委追问「少收到一张怎么办」

1. 从 [设备样片目录](../public/demo/field-cases/) 选择 `equipment-01.webp` 和 `equipment-02.webp`。点「验收清单」→「选择 CSV」，打开[设备验收清单示例](设备验收清单示例.csv)，预览后点「应用清单」。
2. 第一张要求「电压与频率可读」，核对 V 和 Hz 两栏后确认可用。第二张按演练任务标记补拍，点「填入补拍建议」。应收三张、缺一张，即使两张都已复核，也只能导出部分补拍清单和收图差异。
3. 追加 `equipment-03.webp`，核对表盘刻度并确认可用，再导出复核记录，查看每张的验收要求与人工结论。上述任务和判断仅用于演练。
4. 回到第 2 张，点「补拍验收」，对比新旧照片，确认是否属于同一设备且整行型号都可辨认。可用 tony_duell 的[原始 JPEG](https://commons.wikimedia.org/wiki/File:Motor_Nameplate.jpg)模拟交回（[CC BY 2.0](https://creativecommons.org/licenses/by/2.0/)）。两张来自同一次拍摄，仅用于流程演练。选择「验收通过」后，首轮记录仍要求补拍，待办减少一项，补拍验收记录另存新结论。如果退回，验收意见会进入待办和任务卡。

### 评委追问「照片清楚就能交付吗」

打开「砌体外观验收」。四张照片来自不同地点，分别对应独立任务。在本次 Chromium 和 WebKit 演练中，整图均未触发偏暗或疑似模糊提示。按本例的交付要求，第 1 张能分辨灰缝，第 3 张能定位两处门洞。第 2 张缺少能定位墙段的环境全景，第 4 张能看到裂缝但没有同平面的比例尺。将第 2、4 张标为补拍，点「填入补拍建议」并按需修改，再打开图文补拍单。

验收要求与建议均为样例预设文字。用户自行导入的照片不套用它们。该演练检验交付信息是否充分，不能据此估算裂缝尺寸、推断原因或给出结构安全结论。前两张砖墙照片也用于公开实验，统计时不能当成额外独立样本。

安装下方所列浏览器依赖、构建单文件后运行 `node scripts/verify-trials.mjs`。脚本为检验下载，把各组首张标为补拍，其余标为可用。这里的固定选择仅用于工程测试。[四组断网验收记录](trial-check.json)

## 技术设计和证据

现场可以多演示一步。给偏暗铭牌框选型号，写下「正对铭牌补光，拍清型号和额定电压」。在「图文补拍单」里勾选「附上缩略图」，下载单张 PNG 给拍摄人，或用浏览器打印清单。框表示测量区域，具体动作由复核员填写。未勾选时导出只含文字，文件名和备注仍需核对分享权限。试用计时的交接标准仍按试用手册中的 CSV 流程执行。

| 实现 | 评委可以复核的内容 |
| --- | --- |
| React + TypeScript、浏览器原生解码与 Canvas | 查看批量读取和逐图分析。脚本先读取文件签名，再解码。计算使用长边最多 256 px 的样本，按用户选择生成增强预览。 [工作台](../src/pages/BatchPhotoWorkbench.tsx) · [图像处理](../src/features/photoProcessing.ts) |
| 暗区覆盖率、平均亮度、拉普拉斯方差 | 当前默认规则将亮度低于 48 的像素计入暗区，暗区达到 60% 提示偏暗，边缘方差低于 85 提示疑似模糊。若没有足够的相邻像素计算边缘方差，工作台显示「清晰度样本不足」，可扩大选区重测。 [测量规则](../src/features/photoQuality.ts) |
| 交接完整性 | 有待复核、读取失败或清单差异时，完整记录入口关闭。部分清单的文件名和每行都标明状态。CSV 保留测量范围，改判可用会排除旧补拍备注，可能触发公式的文件名与备注按文本处理。 [收图核对](../src/features/photoManifest.ts) · [清单生成](../src/features/photoRetakes.ts) · [导出回归测试](../src/pages/BatchPhotoWorkbench.test.tsx) |
| 可复现实验 | 54 个程序生成的受控样本组合曝光强度与方框模糊。另有局部高亮、平滑表面、模糊叠加噪声等边界样本。结果说明指标对受控退化的响应，实际误报、漏报和省时仍需现场测量。 [实验脚本](../scripts/benchmark-photo-quality.mjs) · [原始结果](../public/benchmark/photo-quality.json) |
| 公开照片实验 | 14 张公开照片各跑原图和 5 个受控退化版本，共 84 次浏览器测量。原图的疑似模糊提示为 0/14，施加 2 px 和 5 px 方框模糊后分别为 13/14 和 14/14。只将亮度缩至 0.28 倍也有 4/14 触发疑似模糊。样本没有现场可用性标签，数字用于解释算法行为。 [来源清单](../scripts/benchmark-public-photo-sources.json) · [实验脚本](../scripts/benchmark-public-photos.mjs) · [原始结果](../public/benchmark/photo-quality-real.json) |
| 原始完整系统案例 | 技术页列出已配准 RGB、红外和 16 位深度的固定融合，以及 Co-DETR + Swin-L 的异步任务链路。历史本机单样本记录里，融合图与参考图的最大像素差为 0，8 线程 CPU 模型计算用时 32.38 秒。模型精度及延迟分布需要独立真值与更多样本。 [完整版验收摘要](http://localhost:5193/#method) |
| 局部曝光实验 | 四张公开照片只修改框内亮度，整图与选区共 32 次测量。严重压暗时整图提示 0/4，选区提示 4/4。较轻两档未触发提示。框坐标与测量范围保留在本地草稿和补拍清单。 [复跑脚本](../scripts/benchmark-photo-regions.mjs) · [原始结果](../public/benchmark/photo-quality-regions.json) |
| 跨浏览器对照 | 离线工作台在三种引擎中分别导入相同的 8 张开放照片。只有模拟低照度的机件铭牌出现提示差异。Chromium 151 的清晰度为 61.8，提示偏暗和疑似模糊。Firefox 159 与 WebKit 27.2 分别为 156.6 和 178.7，仅提示偏暗。另在 4000 × 800 px 合成条纹图中，顶部全宽 1% 高度的选区缩至一行像素，三者均提示样本不足。高度扩大到 10% 后均可测量。 [复跑脚本](../scripts/benchmark-photo-engines.mjs) · [原始结果](../public/benchmark/photo-quality-engines.json) |

在仓库根目录用 Node.js 24 执行。

```powershell
npm ci
npm test
npm run build
node scripts/benchmark-photo-quality.mjs
node scripts/benchmark-photo-regions.mjs
node scripts/benchmark-public-photos.mjs
```

局部曝光和公开照片实验均需要 Chromium 或兼容浏览器。可以设置 `CHROMIUM_BIN` 指定可执行文件。局部实验使用随源码附带的四张照片。公开照片实验需要 `curl` 和网络以下载清单中固定的素材，并核对文件哈希。

跨浏览器对照还需 Playwright 和三种浏览器引擎。首次安装需要联网，脚本运行时将浏览器设为离线模式，通过工作台界面导入随源码提供的照片并框选合成条纹图。

```powershell
npm install --no-save --package-lock=false playwright
npx playwright install chromium firefox webkit
npm run build:standalone
node scripts/benchmark-photo-engines.mjs
```

脚本默认打开 `dist-pilot/VisionOps.html`，也可将其他单文件版 HTML 路径作为第一个参数。已单独安装 Playwright 时，可设置 `PLAYWRIGHT_DIR` 指向其 `node_modules/playwright` 目录。比较 `differentHints` 中的照片名和各引擎的 `stripes.passed`。窄选区检查未通过时脚本会以非零状态退出。

四个脚本均输出 JSON，对照结果位于 `public/benchmark/`。浏览器及其版本会影响解码和重采样，导致清晰度数值甚至提示不同。样本缺少现场可用性标签，不能用这些差异判断哪种引擎更准确。技术说明里的完整版指标来自有鉴权的独立环境。「进阶巡检」展示业务回放样例，可以用来讲异步任务和复核设计。

## 可复验的离线交接

按上面的步骤安装 Playwright 及三个浏览器引擎，运行以下命令。也可以把已取得的 HTML 路径作为最后一个参数传给脚本。

```powershell
npm run build:standalone
node scripts/verify-handover.mjs
node scripts/verify-manifest.mjs
node scripts/verify-followup.mjs
node scripts/verify-ocr.mjs
node scripts/verify-ocr.mjs --holdout
node scripts/verify-unreadable.mjs
node scripts/build-ocr-report.mjs VisionOps-OCR-Report.html
```

[清单演练脚本](../scripts/verify-manifest.mjs)在离线触屏视口下模拟上述缺件流程，核对差异、部分补拍清单和补齐后的整批记录。[三种浏览器的收图核对结果](manifest-check.json)

[补拍演练脚本](../scripts/verify-followup.mjs)使用不同公开样片代替交回文件，核对重复原图拦截、退回、再次交回、通过及四次下载结果。[三种浏览器的补拍验收结果](followup-check.json)。同一任务里的重复检查只比较字节，不判断照片是否真实新拍、是否同一设备。

[脚本](../scripts/verify-handover.mjs)在断网模式下选入四张[设备样片](../public/demo/field-cases/sources.json)，记录两条补拍要求。逐个比较 CSV 与页面数据，解码增强图和 PNG 任务卡，核对尺寸、亮度和测量框颜色。图片校验未使用文字识别。再将前两张不同照片以同名副本导入，只将第二张交付给拍摄人。虚构的「东区 2 号泵」和「西区 1 号泵」仅用于检查两张图的标识是否混淆。

[原始运行报告](handover-check.json)记录被测 HTML 的 SHA-256、引擎版本、视口和下载结果。每种引擎实际下载八份文件。WebKit 在 Windows 上模拟 390 × 844 触屏视口。报告只说明本机测试通过，手机真机、目标用户反馈和工作效率仍待验证。

## 现场试用与记录

现场试用待开展。请实际会收图或交付照片的人处理两批各 8 张的授权照片。同一人用两种工具各做一轮，按预先标注的交付要求核对用时、漏补、误退和备注可执行性。交叉顺序、计时和数据留存见 [试用手册](PILOT.md) · [空白记录模板](pilot-results-template.csv)。

## 单行文字识别

在「设备铭牌与仪表」第一张点「识别文字」，框住 MS 711-2 一行。亦可按左、上、宽、高依次输入 27.40、47.48、17.29、8.72。点「识别选中单行」，对照原图、填写字段名称后确认。「导出读数表」仅含已确认的字段，独立于首轮复核和补拍记录。

本地 Worker 使用 Tesseract LSTM 英文整数模型，单行模式 PSM 7。处理副本按亮度直方图的第 2 至 98 百分位拉伸，深色底翻转，外加白边。对照区保留原图颜色。识别结果仅作候选，引擎置信分不是正确概率。详见[引擎](../src/features/ocrEngine.ts)、[预处理](../src/features/photoReadings.ts)、[许可](../scripts/ocr-NOTICE.txt)。

三张[公开样片](../public/demo/field-cases/sources.json)共 14 个人工框选且事先转写的字段，电机铭牌 8 个、模拟低照度铭牌 3 个、压力表 3 个。无法人工确认的失焦样片未纳入。三引擎各测同一组字段，合计 42 次，不能视为 42 个独立样本。按 NFKC 规范化、忽略大小写和空白，比较完整字符串，空结果也进入分母。

| 引擎 | 完整匹配 | 空结果 | 达到预填门槛 |
| --- | ---: | ---: | ---: |
| Chromium | 11/14 | 1 | 8 |
| Firefox | 12/14 | 1 | 10 |
| WebKit | 12/14 | 1 | 10 |

三引擎都把 BRAKE PIPE 中的 I 误读成竖线，最高误读分为 84。基于同组观察把预填门槛设为 85，低分时保留候选并留空输入框。高分仍需人工确认。低照度电压 110 首次框选漏掉首位，核对原始 JPEG 后扩展该框，修正后三引擎都未读出。保留[原选区与结果](ocr-before-crop-fix.json)以便复核。统计仅使用[修正后的标注](../scripts/benchmark-ocr-lines.json)和[最终结果](ocr-check.json)。这些测试衡量给定区域的英文与数字识别，不能外推至整张铭牌、中文或现场收图效率。脚本中的 TEST-007 仅验证手改值导出。

### 独立样本检验

在预填门槛固定后，另选 Wikimedia Commons 的 3 张[设备铭牌](../scripts/ocr-holdout/plates.json)与 3 张[仪表照片](../scripts/ocr-holdout/meters.json)。原始 JPEG 只重命名。两份清单含来源、作者、许可、文件哈希和测试前目视转写的 35 个选区。每种引擎各跑一遍相同的 35 个字段。下表按字段计数，三次运行不合并为独立样本。

| 引擎 | 规范化匹配 | 逐字符一致 | 空结果 | 预填 | 预填后规范化不符 | 预填中有空格差异 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium | 22 | 20 | 5 | 19 | 0 | 1 |
| Firefox | 22 | 20 | 5 | 19 | 0 | 2 |
| WebKit | 22 | 20 | 5 | 19 | 0 | 2 |

[逐字段结果](ocr-holdout.json)保留失败和空结果。三引擎都将钳形表显示的 0.0 读成 HH，老式发电机上的 5 个字段均未匹配。电流范围 5 - 65 A 预填为 5-65A，按忽略空格、大小写的口径算匹配，逐字符核对时有差异。设备编码、单位符号和分隔符要逐字核对。本组仅涵盖预先选中的可转写字段，样本偏小且同图字段相关，不能保证其他批次的误填率。

识别结果看不清时，复核人可以把待复核照片的单行选区直接转为补拍任务。在「设备铭牌与仪表」第二张点「识别文字」，依次输入 68.54、45.42、18.23、8.33，识别后将字段名填为「电压」，点「看不清，需补拍」，核对备注再确认。已确认的其他读数保持不变。参考[断网验收](unreadable-check.json)和[验收脚本](../scripts/verify-unreadable.mjs)。

组织者可用 Windows 离线包内的 `VisionOps-Recorder.html` 记录两轮，也可运行 `npm run build:recorder` 生成独立文件。记录器按编号分配顺序，按文件编号逐图对照，漏补与误退自动计数，备注是否可执行由人判断。原图、文件名和补拍备注不进入匿名导出。

收到同一套 A/B 批次的记录后，可在仓库根目录运行 `node scripts/pilot/summarize-results.mjs 'VisionOps-P01.csv' 'VisionOps-P02.csv'` 生成汇总。提交时填写实际完成的配对人数、未纳入的记录数、配对用时差和各项计数。公开照片实验的数据反映受控条件下的算法提示，现场用时与复核质量等试用后再报告。

## 赛前核对

- 确认报名页的主题、提交截止时间和时区、视频时长、仓库可见性、既有代码和第三方素材要求。按规则说明既有比赛方案和本轮新增工作。 [Devpost 项目准备指南](https://help.devpost.com/article/125-tips-for-planning-your-project)
- 对外提交时用无痕窗口确认演示入口、技术页、演示视频及允许公开的源码链接都能打开。评审题目和权重以具体赛事公布的要求为准。 [Devpost 评审设置](https://help.devpost.com/article/131-setting-up-judging)
