# VisionOps

**English** · [简体中文](README.zh-CN.md)

VisionOps helps inspection teams review batches of photos, transcribe individual lines on equipment labels and send specific retake instructions back to the photographer. It runs in the browser and processes photos on the device. The interface is in Simplified Chinese.

![A reviewer compares a dark nameplate with a brightened preview and requests a retake of the model and voltage](docs/images/visionops-handover.png)

*The reviewer has marked two of four photos for retakes. The note on the right asks the photographer to face the plate directly, add light and capture the model and voltage.*

## Run locally

Install Node.js 24 and npm. From the repository root, run the following commands.

```sh
npm ci
npm run dev
```

Open [the workbench](http://127.0.0.1:5193/). Vite requires port 5193 to be available. The workbench runs independently of the original RGB, infrared and depth backend.

| Command | Output | Saving work |
| --- | --- | --- |
| `npm run build` | Static site in `dist/`. Run `npm run preview` and open the URL it prints. | Save a draft manually to IndexedDB and reopen it in the same browser profile at the same origin. |
| `npm run build:standalone` | Open `dist-pilot/VisionOps.html` directly in a browser. It includes the OCR runtime and English model. | Export before refreshing or closing the tab. The single file keeps unsaved work in memory. |

## Review an inspection batch

1. **Check what arrived.** Use **选择照片** to import photos. If you have a list of expected files, open **验收清单** and apply a CSV. The [example manifest](docs/设备验收清单示例.csv) lists three photos, each with its own acceptance criterion and retake suggestion.
2. **Check the required detail.** Filter by **有提示** to inspect flagged photos first. A bright, sharp photo can still miss the required voltage or frequency. Use **框选区域** to inspect the relevant part and **对比** to compare the original with an enhanced view.
3. **Record a decision.** Choose **确认可用** or **标记补拍**. For a retake, describe the missing evidence and how to capture it. A useful note might read “Move closer and keep both the V and Hz columns in frame.”
4. **Check replacements.** Open **补拍验收** to compare the replacement with the original. Accepting a replacement removes it from the outstanding list. The first decision stays in the initial report, and the follow-up log records the new outcome.

To check how missing photos affect export, import only [equipment-01.webp](public/demo/field-cases/equipment-01.webp) and [equipment-02.webp](public/demo/field-cases/equipment-02.webp) with the example manifest. Mark the second for a retake. Even after reviewing both, the full report remains unavailable until you add [equipment-03.webp](public/demo/field-cases/equipment-03.webp) and review it. You can export the discrepancy list and a partial retake list in the meantime.

## Read a single line

![The original model number MS 711-2, an OCR candidate scored 93, and a field for the reviewer to confirm](docs/images/visionops-ocr.png)

1. Open `equipment-01.webp`, choose **识别文字** and draw a tight box around `MS 711-2`. To reproduce this crop, enter left **27.40%**, top **47.48%**, width **17.29%** and height **8.72%**.
2. Select **识别选中单行**. Compare every character with the original crop, including spaces and separators. A score of 85 or higher prefills the editable value. Lower scores leave it blank for manual entry.
3. Enter a field name, correct the value if needed and choose **确认读数**. Only confirmed fields appear in the readings CSV. If the text is illegible on a pending photo, **看不清，需补拍** turns the selection into a retake request.

Confirming a reading leaves the photo decision separate. A reviewer can record the model number and still request a clearer photo of the voltage.

## Implementation guide

| Code | What to look for |
| --- | --- |
| [React workbench](src/pages/BatchPhotoWorkbench.tsx) and [local drafts](src/features/photoDraft.ts) | TypeScript state for the photo queue, review decisions, exports and recovery. |
| [Image processing](src/features/photoProcessing.ts) and [quality checks](src/features/photoQuality.ts) | Canvas decodes photos and regions. The default dark warning triggers when at least 60% of visible pixels have luma below 48. Laplacian variance below 85 flags possible blur. Smooth surfaces and noise can distort this measure. |
| [Reading preparation](src/features/photoReadings.ts) and [review dialog](src/pages/ReadingDialog.tsx) | A copy of the crop gets a grayscale contrast stretch between the 2nd and 98th percentiles, with inversion for dark backgrounds. The reviewer sees the original crop. |
| [OCR engine](src/features/ocrEngine.ts) and [worker](scripts/ocr-worker.js) | Each request transfers an image buffer to a dedicated Web Worker running Tesseract via WebAssembly in single-line mode (PSM 7). Cancellation and a 60-second timeout bound the job. |
| [Manifest](src/features/photoManifest.ts), [retakes](src/features/photoRetakes.ts) and [follow-up](src/features/photoFollowup.ts) | Match expected files, prepare the photographer’s task list and track subsequent decisions. |

## Tests and OCR evaluation

```sh
npm test
node scripts/build-ocr-report.mjs VisionOps-OCR-Report.html
```

The first command runs Vitest. The second builds an HTML report from the [recorded results](docs/ocr-holdout.json). To run OCR and handover checks in browsers, build the standalone file, install Playwright separately and follow the [reproduction notes](docs/HACKATHON.md).

![OCR report comparing the same manually selected lines across Chromium, Firefox and WebKit, including mismatches and empty results](docs/images/visionops-holdout.png)

The holdout contains **35 manually annotated lines from six public photos**. Chromium, Firefox and WebKit each processed the same 35 crops. Each run produced 20 exact matches, 22 matches after Unicode NFKC normalization and ignoring case and whitespace, and five empty results. Empty results count toward the denominator.

With the prefill threshold fixed at 85, each engine prefilled **19 of 35** fields. All 19 matched after normalization in this sample. For instance, `5-65A` and `5 - 65 A` count as a normalized match even though the spacing differs. All three engines misread one meter’s `0.0` as `HH`. The confidence score does not give a probability of correctness. This small test covers preselected English text and digits. It cannot establish accuracy on new equipment, whole-photo text detection or Chinese OCR.

### Sources and licenses

See the [field photo credits and modifications](public/demo/field-cases/sources.json), the [nameplate](scripts/ocr-holdout/plates.json) and [meter](scripts/ocr-holdout/meters.json) fixture lists, and the [OCR model and runtime notices](scripts/ocr-NOTICE.txt).
