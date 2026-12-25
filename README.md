# VisionOps

**English** · [简体中文](README.zh-CN.md)

VisionOps helps inspection teams review batches of photos, transcribe individual lines on equipment labels and send specific retake instructions back to the photographer. It runs in the browser and processes photos on the device. The interface is in Simplified Chinese.

[Setup](#run-locally) · [Import](#import-photos-and-a-manifest) · [Review](#review-an-inspection-batch) · [OCR](#read-a-single-line) · [Retakes](#review-replacements) · [Exports](#choose-an-export) · [Stack](#technology-stack) · [Evaluation](#tests-and-ocr-evaluation)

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

## Import photos and a manifest

Click **选择照片** or drag files onto the workbench. Each batch holds **24 photos** at most. JPEG, PNG and WebP files up to **20 MiB each** are supported. If the queue fills, the workbench reports how many files it added. Convert HEIC photos before importing them. Renaming a file does not change its encoding.

For a batch with specific acceptance criteria, open **验收清单** and import a UTF-8 CSV. The first two columns are required. You may omit the entire third column for retake suggestions. Keep the Chinese headings in the order shown and use filenames with extensions, without directory paths.

```csv
文件名,验收要求,补拍建议
equipment-01.webp,电压与频率可读,避开反光，拍清 V 和 Hz 两栏
equipment-02.webp,铭牌型号可读,正对铭牌补光，拍清型号整行
equipment-03.webp,表盘刻度清晰,靠近表盘并对焦刻度
```

The first row asks for legible voltage and frequency values. Both the criterion and the suggestion allow up to 240 characters each. Matching uses Unicode NFKC normalization, trims surrounding whitespace and converts names to lowercase. For example, `A01.JPG` and `a01.jpg` match the same entry. Manifest names must be unique. If multiple photos match one entry, keep only the intended photo. To review both, assign distinct filenames and update the manifest.

## Review an inspection batch

1. **Check what arrived.** Use **选择照片** to import photos. If you have a list of expected files, open **验收清单** and apply a CSV. The [example manifest](docs/设备验收清单示例.csv) lists three photos, each with its own acceptance criterion and retake suggestion.
2. **Check the required detail.** Filter by **有提示** to inspect flagged photos first. A bright, sharp photo can still miss the required voltage or frequency. Use **框选区域** to inspect the relevant part and **对比** to compare the original with an enhanced view.
3. **Record a decision.** Choose **确认可用** or **标记补拍**. For a retake, describe the missing evidence and how to capture it. A useful note might read “Move closer and keep both the V and Hz columns in frame.”
4. **Check replacements.** Open **补拍验收** to compare the replacement with the original. Accepting a replacement removes it from the outstanding list. The first decision stays in the initial report, and the follow-up log records the new outcome.

To check how missing photos affect export, import only [equipment-01.webp](public/demo/field-cases/equipment-01.webp) and [equipment-02.webp](public/demo/field-cases/equipment-02.webp) with the example manifest. Mark the second for a retake. Even after reviewing both, the full report remains unavailable until you add [equipment-03.webp](public/demo/field-cases/equipment-03.webp) and review it. You can export the discrepancy list and a partial retake list in the meantime.

### Decide whether the photo is usable

| Situation | Action and result |
| --- | --- |
| The scene is well lit but the label is in shadow | Select the label and wait for measurement. After a successful measurement, both the warning filter and the review CSV use the region's quality metrics. |
| You cannot tell whether a shot is dark or out of focus | **提亮** lifts shadows, **锐化** strengthens edges and **自动** adapts the lift to average brightness while applying mild sharpening. Use **对比** to verify that the strokes are visible in the original. |
| A colleague needs to see the enhanced image | **下载增强图** exports a separate full-frame copy with a maximum long edge of 2,048 pixels. Smaller images keep their dimensions. WebP inputs produce PNG copies. |
| The warning filter is empty but review is incomplete | **有提示** shows only pending photos with quality warnings. Return to the pending queue and check the remaining photos against their acceptance criteria. |

## Read a single line

![The original model number MS 711-2, an OCR candidate scored 93, and a field for the reviewer to confirm](docs/images/visionops-ocr.png)

1. Open `equipment-01.webp`, choose **识别文字** and draw a tight box around `MS 711-2`. To reproduce this crop, enter left **27.40%**, top **47.48%**, width **17.29%** and height **8.72%**.
2. Select **识别选中单行**. Compare every character with the original crop, including spaces and separators. A score of 85 or higher prefills the editable value. Lower scores leave it blank for manual entry.
3. Enter a field name, correct the value if needed and choose **确认读数**. Only confirmed fields appear in the readings CSV. If the text is illegible on a pending photo, **看不清，需补拍** turns the selection into a retake request.

Confirming a reading leaves the photo decision separate. A reviewer can record the model number and still request a clearer photo of the voltage.

Record multiple fields in one image by selecting one line at a time. For example, confirm the model number before drawing a new selection around the frequency. Each row in the readings table includes the original crop location, candidate text, confidence score and confirmed value. If recognition fails, enter the value manually. Use the filename and crop location to trace the reading back to the original.

## Review replacements

1. In **补拍**, select the original and choose **补拍验收** followed by **选择补拍照片**. The workbench checks the new file against the original and earlier submissions. If the file contents match, request a new shot.
2. Check the replacement against the original requirement. If glare still obscures the frequency, for example, enter “The model is legible. Change the angle to remove glare from the frequency column.” Choose **退回重拍**. A reason is required to return a photo.
3. Choose **验收通过** once the requirement is met. The initial report still records the retake decision, and the outstanding count drops by one. **撤销最近一次验收** removes the latest round's photo and comment.

**Export before revising past decisions.** Changing a photo's initial decision clears its subsequent review history. If a new manifest changes a reviewed photo's requirement, the photo returns to pending. Notes and handover identifiers remain, while associated replacements and follow-up history are cleared.

## Choose an export

| Recipient | Output | Contents and availability |
| --- | --- | --- |
| Intake coordinator | 收图差异 CSV | Lists missing, duplicate and unexpected files after applying a manifest. |
| Photographer | 部分补拍清单 or 补拍清单 CSV | Available once a photo needs a retake in the initial review. A partial list includes progress if review or matching is incomplete. |
| Photographer | 图文补拍单 | Download a PNG for each outstanding task or print the complete sheet. |
| Team lead | 待补拍清单 or 补拍验收记录 CSV | Once a follow-up exists, the outstanding list shows only unresolved tasks and disappears when all pass. The history file retains decisions, comments and timestamps for each round. |
| Records team | 复核记录 CSV | Available once every photo loads and has an initial decision, with any active manifest fully matched. Includes the originals marked for retakes. |
| Equipment register maintainer | 读数表 CSV | Available after confirming one field, even while other photos await review. |

Wait for photo loading and region measurements to finish before exporting review or retake records. Share downloaded files with the intended recipients. To resume in the same browser, also select **保存本地草稿**. Restoring a draft replaces the current queue and manifest. A photo that failed to load is saved by name only. Remove that entry and reimport the file after restoring.

## Technology stack

Versions below come from [package-lock.json](package-lock.json). Build and test commands are defined in [package.json](package.json).

| Area | Components | Responsibilities |
| --- | --- | --- |
| Workbench | React / React DOM 19.3.1, TypeScript 5.9.3 | The [queue](src/pages/BatchPhotoWorkbench.tsx) tracks selection, filters and initial decisions. The [replacement dialog](src/pages/FollowupDialog.tsx) handles subsequent rounds. |
| Imaging | Canvas 2D, ImageData, File and Blob | The [image pipeline](src/features/photoProcessing.ts) checks file signatures and measures quality on a copy with a maximum long edge of 256 pixels. OCR crops come from the original photo. |
| Offline recognition | tesseract.js-core 6.1.2, @tesseract.js-data/eng 1.0.0 | A [Web Worker](scripts/ocr-worker.js) loads the WebAssembly engine and English model to recognize a manually selected line. |
| Data and handover | csv-parse 6.1.0, IndexedDB | The [manifest parser](src/features/photoManifest.ts) checks columns and names, [draft storage](src/features/photoDraft.ts) saves work locally and the [retake sheet](src/pages/RetakeSheet.tsx) supports printing and PNG downloads. |
| Build and tests | Vite 7.3.7, Vitest 5.0.5, jsdom 26.1.0, React Testing Library 16.3.3 | Vite builds the website and a [packaging script](scripts/pilot/build-recorder.mjs) bundles offline assets. [Workbench tests](src/pages/BatchPhotoWorkbench.test.tsx) exercise user interactions and [quality tests](src/features/photoQuality.test.ts) check metric boundaries. |

### Algorithms and source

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
