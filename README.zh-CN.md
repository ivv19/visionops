# VisionOps

[English](README.md)

在浏览器里复核巡检照片、识别铭牌上的单行文字，并交接补拍任务。

## 本地运行和构建

使用 Node.js 24 和 npm，在仓库根目录执行。

```sh
npm ci
npm run dev
```

打开[工作台](http://127.0.0.1:5193/)。

```sh
npm test
npm run build
npm run build:standalone
```

静态构建位于 `dist/`。直接用浏览器打开 `dist-pilot/VisionOps.html` 即可使用独立版。

## 技术栈

| 技术 | 用途 |
| --- | --- |
| React、TypeScript、Vite | 复核界面、应用状态和构建 |
| Canvas | 解码与选区处理、亮度直方图、对比度和清晰度指标 |
| Web Worker、WebAssembly | 运行 Tesseract 单行英文 OCR，传递二进制数据，处理超时和取消 |
| IndexedDB | 在网页服务版手动保存本地草稿 |

网页工作台可以独立运行，无需原 RGB、红外和深度融合后端。

## 评测和限制

[留出评测原始记录](docs/ocr-holdout.json) 使用 6 张公开照片中的 35 个预标注选区，在 Chromium、Firefox 和 WebKit 上分别运行。该批次三种引擎的归一化读数均命中 22/35。置信度门槛为 85 时，19/35 个字段符合预填条件，这 19 个在该批次全部匹配。样本小且由人先框选，评测没有覆盖整图自动定位、中文 OCR 或新设备上的准确率。

运行 `node scripts/build-ocr-report.mjs VisionOps-OCR-Report.html` 可由原始记录生成可读报告。OCR 和交接浏览器测试需要先构建独立版并另装 Playwright。[复跑说明](docs/HACKATHON.md) 记录了样本和命令。

照片来源、许可和改动方式见[试用案例](public/demo/field-cases/sources.json)、[铭牌样本](scripts/ocr-holdout/plates.json)和[仪表样本](scripts/ocr-holdout/meters.json)。模型和运行时见 [OCR 署名说明](scripts/ocr-NOTICE.txt)。
