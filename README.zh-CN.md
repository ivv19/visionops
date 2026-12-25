# VisionOps

[English](README.md) · **简体中文**

VisionOps 是一个在浏览器里运行的巡检照片复核工具。复核员可以逐张检查照片、抄录铭牌上的单行文字，再把补拍要求发给现场人员。照片在本机处理，界面使用简体中文。

![复核员对比偏暗的铭牌原图和提亮后的画面，标记需要拍清型号与电压](docs/images/visionops-handover.png)

*四张照片里有两张需要补拍。右侧备注写明了拍摄角度、光线和需要拍清的字段，现场人员可以直接照着操作。*

## 本地运行

安装 Node.js 24 和 npm，在仓库根目录执行以下命令。

```sh
npm ci
npm run dev
```

打开[工作台](http://127.0.0.1:5193/)。请确保 5193 端口未被占用。工作台可以独立运行，无需原 RGB、红外和深度融合后端。

| 构建命令 | 如何打开 | 如何保留进度 |
| --- | --- | --- |
| `npm run build` | 静态网站输出到 `dist/`。运行 `npm run preview`，打开终端显示的网址。 | 手动保存的草稿存入 IndexedDB。恢复时使用同一浏览器配置和同一来源地址，注意端口也要相同。 |
| `npm run build:standalone` | 用浏览器直接打开 `dist-pilot/VisionOps.html`，其中包含 OCR 运行时和英文模型。 | 单文件版仅在当前页面保留进度，刷新或关闭前请导出记录。 |

## 复核一批巡检照片

1. **核对收图情况。** 点「选择照片」导入文件。若已有应收文件列表，点「验收清单」并导入 CSV。[设备验收清单示例](docs/设备验收清单示例.csv) 包含三张照片，每张都有单独的验收要求和补拍建议。
2. **检查交付细节。** 切到「有提示」优先查看偏暗或疑似模糊的照片。即使整张照片清晰，电压和频率也可能被反光遮住。点「框选区域」检查局部，再用「对比」查看原图和增强效果。
3. **记录首轮结论。** 逐张选择「确认可用」或「标记补拍」。备注可直接写“靠近铭牌，避开反光，拍清 V 和 Hz 两栏”，明确现场人员需要调整什么。
4. **验收交回的新照片。** 在「补拍验收」中对比新旧照片。通过后，该项会从待补拍清单移除。首轮复核记录保留原判定，后续结论另存入补拍验收记录。

**少收到一张时会怎样？** 先只导入 [equipment-01.webp](public/demo/field-cases/equipment-01.webp) 和 [equipment-02.webp](public/demo/field-cases/equipment-02.webp)，应用示例清单，把第二张标为补拍。即使这两张都已复核，也只能先导出收图差异和部分补拍清单。追加 [equipment-03.webp](public/demo/field-cases/equipment-03.webp) 并完成复核后，才能导出整批复核记录。

## 识别铭牌上的一行文字

![校对窗口同时显示原图 MS 711-2、置信分为 93 的候选文字和待确认的读数](docs/images/visionops-ocr.png)

1. 打开 `equipment-01.webp`，点「识别文字」，紧贴 `MS 711-2` 这一行画框。也可直接输入左 **27.40%**、上 **47.48%**、宽 **17.29%**、高 **8.72%** 来复现图中选区。
2. 点「识别选中单行」，对照原图逐字核对，特别留意空格和分隔符。引擎置信分达到 85 时会预填读数。低于 85 时仍显示候选，输入框留空，方便手动录入。
3. 填写字段名称，按需修改读数，再点「确认读数」。导出的读数表只包含已确认字段。如果待复核照片上的字迹无法辨认，可以点「看不清，需补拍」，把选区转为补拍任务。

确认一条读数后仍可单独判定照片是否可用。例如，型号已经抄录清楚，电压一栏仍可要求现场人员补拍。

## 技术实现与源码

| 源码 | 重点 |
| --- | --- |
| [React 工作台](src/pages/BatchPhotoWorkbench.tsx)与[本地草稿](src/features/photoDraft.ts) | 用 TypeScript 管理照片队列、复核判定、导出与草稿恢复。 |
| [图像处理](src/features/photoProcessing.ts)与[质量指标](src/features/photoQuality.ts) | 用 Canvas 处理原图与选区。默认情况下，亮度低于 48 的像素占可见像素的比例达到 60% 时提示偏暗。拉普拉斯方差低于 85 时提示疑似模糊。平滑表面和噪声都会影响这个指标。 |
| [读数预处理](src/features/photoReadings.ts)与[校对窗口](src/pages/ReadingDialog.tsx) | 按灰度直方图的第 2 和第 98 百分位拉伸选区副本的对比度，深色背景会反色。校对窗口保留原图。 |
| [OCR 引擎](src/features/ocrEngine.ts)与[识别线程](scripts/ocr-worker.js) | 每次请求把图像缓冲区移交独立的 Web Worker，用 WebAssembly 运行 Tesseract 单行模式（PSM 7）。支持取消，超时设为 60 秒。 |
| [验收清单](src/features/photoManifest.ts)、[补拍清单](src/features/photoRetakes.ts)与[后续验收](src/features/photoFollowup.ts) | 核对应收文件，生成给拍摄人的任务列表，保存后续每轮判定。 |

## 测试与 OCR 评测

```sh
npm test
node scripts/build-ocr-report.mjs VisionOps-OCR-Report.html
```

第一条命令运行 Vitest。第二条命令读取[已有评测记录](docs/ocr-holdout.json)，生成可浏览的 HTML 报告。如需在浏览器中重新测试 OCR 和补拍交接流程，请先构建独立版并另行安装 Playwright，具体步骤见[复跑说明](docs/HACKATHON.md)。

![评测报告展示 Chromium、Firefox 和 WebKit 对相同选区的识别结果，保留误读和空结果](docs/images/visionops-holdout.png)

留出评测采用 **6 张公开照片中的 35 个手工标注选区**。Chromium、Firefox 和 WebKit 分别识别了同一组 35 个字段。每个引擎均有 20 个字段逐字符一致，经过 Unicode NFKC 规范化并忽略大小写和空白后有 22 个匹配。各有 5 个空结果，也计入分母。

预填门槛固定为 85 后，每个引擎均有 **19/35** 个字段达到预填条件。这 19 个字段在该批次中归一化后全部匹配。例如，`5-65A` 和 `5 - 65 A` 按此口径算匹配，逐字符检查时仍有空格差异。三种引擎还都把钳形表上的 `0.0` 误读成了 `HH`。置信分不能直接当作正确率。样本量有限，且只覆盖事先选定的英文与数字，无法据此判断新设备上的准确率、整图自动定位能力或中文识别表现。

### 图片与模型许可

照片来源、署名和改动方式见[现场照片清单](public/demo/field-cases/sources.json)、[铭牌样本](scripts/ocr-holdout/plates.json)和[仪表样本](scripts/ocr-holdout/meters.json)。模型及运行时的许可见 [OCR 署名说明](scripts/ocr-NOTICE.txt)。
