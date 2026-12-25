# VisionOps

[简体中文](README.zh-CN.md)

A browser-based workbench for reviewing inspection photos, extracting individual lines from nameplates, and handing off retake requests.

## Run and build

Use Node.js 24 and npm. Run the following commands from the repository root.

```sh
npm ci
npm run dev
```

Open [the workbench](http://127.0.0.1:5193/). The interface is in Simplified Chinese.

```sh
npm test
npm run build
npm run build:standalone
```

The static build goes to `dist/`. Open `dist-pilot/VisionOps.html` directly in a browser for the standalone edition.

## Implementation

| Component | Responsibility |
| --- | --- |
| React, TypeScript, Vite | Workbench, review state, and builds |
| Canvas | Decoding and region processing, histograms, contrast and sharpness indicators |
| Web Worker and WebAssembly | Tesseract OCR with English trained data, transferable buffers, timeout and cancellation |
| IndexedDB | Manually saved local drafts in the served edition |

The workbench runs independently of the original RGB, infrared, and depth backend.

## Evaluation and limits

The [recorded holdout](docs/ocr-holdout.json) used 35 annotated crops from six public photos across Chromium, Firefox, and WebKit. In that run, each engine matched 22 of 35 normalized readings. At an OCR confidence threshold of 85, 19 of 35 fields were eligible for prefilling and all 19 matched in that sample. This is a small, manually cropped holdout. It does not measure whole-photo detection, Chinese OCR, or accuracy on new equipment.

Generate a human-readable report from the recorded data with `node scripts/build-ocr-report.mjs VisionOps-OCR-Report.html`. OCR and handover browser checks use the standalone build and a separate Playwright installation. The [reproduction notes](docs/HACKATHON.md) document the fixtures and commands.

Fixture credits and modifications are recorded in [field case sources](public/demo/field-cases/sources.json), the [nameplate fixtures](scripts/ocr-holdout/plates.json), and the [meter fixtures](scripts/ocr-holdout/meters.json). See the [OCR attribution](scripts/ocr-NOTICE.txt) for the bundled model and runtime.
