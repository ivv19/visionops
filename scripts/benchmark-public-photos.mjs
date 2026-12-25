import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { runPhotoBenchmark } from "./photo-benchmark-browser.mjs";

const exec = promisify(execFile);
const here = (relative) => new URL(relative, import.meta.url);
const manifest = JSON.parse(
  await readFile(here("benchmark-public-photo-sources.json"), "utf8"),
);
const treatments = [
  { id: "source", exposureFactor: 1, blurRadius: 0 },
  { id: "dim", exposureFactor: 0.55, blurRadius: 0 },
  { id: "dark", exposureFactor: 0.28, blurRadius: 0 },
  { id: "mild-blur", exposureFactor: 1, blurRadius: 2 },
  { id: "heavy-blur", exposureFactor: 1, blurRadius: 5 },
  { id: "dark-and-blur", exposureFactor: 0.28, blurRadius: 5 },
];

async function download(source) {
  const curl = process.platform === "win32" ? "curl.exe" : "curl";
  const { stdout } = await exec(
    curl,
    [
      "--disable",
      "--fail",
      "--silent",
      "--show-error",
      "--location",
      "--retry",
      "2",
      "--max-time",
      "40",
      "--user-agent",
      "VisionOps public-photo benchmark/1.0",
      source.imageUrl,
    ],
    { encoding: "buffer", maxBuffer: 8 * 1024 * 1024 },
  );
  if (stdout.length <= 1_000 || stdout[0] !== 0xff || stdout[1] !== 0xd8) {
    throw new Error(
      `${source.id}: the published derivative did not return a JPEG`,
    );
  }
  const sha256 = createHash("sha256").update(stdout).digest("hex");
  if (source.sha256 && source.sha256 !== sha256) {
    throw new Error(
      `${source.id}: the published derivative has changed (${sha256})`,
    );
  }
  return { source: { ...source, sha256 }, bytes: stdout };
}

async function fetchPhotos() {
  const photos = new Map();
  // Limit simultaneous requests to the image providers.
  for (let start = 0; start < manifest.length; start += 3) {
    const group = await Promise.all(
      manifest.slice(start, start + 3).map(download),
    );
    for (const photo of group) photos.set(photo.source.id, photo);
  }
  return photos;
}

function median(values) {
  const sorted = values.toSorted((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

const hasIssue = (record, issue) => record.issues.includes(issue);

function summarize(records) {
  const originals = new Map(
    records
      .filter(({ treatmentId }) => treatmentId === "source")
      .map((record) => [record.sourceId, record]),
  );
  return treatments.map((treatment) => {
    const group = records.filter(
      ({ treatmentId }) => treatmentId === treatment.id,
    );
    return {
      ...treatment,
      sampleCount: group.length,
      medianMeanLuma: Number(
        median(group.map(({ meanLuma }) => meanLuma)).toFixed(2),
      ),
      medianDarkPercent: Number(
        median(group.map(({ darkPercent }) => darkPercent)).toFixed(2),
      ),
      medianBlurScore: Number(
        median(group.map(({ blurScore }) => blurScore)).toFixed(2),
      ),
      flaggedDark: group.filter((record) => hasIssue(record, "dark")).length,
      meanBaselineFlaggedDark: group.filter(
        ({ meanBaselineDark }) => meanBaselineDark,
      ).length,
      flaggedBlur: group.filter((record) => hasIssue(record, "blur")).length,
      newDarkFlags: group.filter(
        (record) =>
          hasIssue(record, "dark") &&
          !hasIssue(originals.get(record.sourceId), "dark"),
      ).length,
      newMeanBaselineFlags: group.filter(
        (record) =>
          record.meanBaselineDark &&
          !originals.get(record.sourceId).meanBaselineDark,
      ).length,
      newBlurFlags: group.filter(
        (record) =>
          hasIssue(record, "blur") &&
          !hasIssue(originals.get(record.sourceId), "blur"),
      ).length,
    };
  });
}

const photos = await fetchPhotos();
const { records, images, browser } = await runPhotoBenchmark({
  photos,
  browserScript: here("benchmark-public-photos.browser.mjs"),
  config: {
    sources: [...photos.values()].map(({ source }) => ({ id: source.id })),
    treatments,
  },
});
const groups = summarize(records);
if (
  images.length !== photos.size ||
  groups.some(({ sampleCount }) => sampleCount !== photos.size)
) {
  throw new Error("The benchmark did not produce a complete paired result");
}

console.log(
  JSON.stringify(
    {
      schemaVersion: 1,
      command: "node scripts/benchmark-public-photos.mjs",
      method: {
        dataset:
          "Purposively sampled real photographs from NASA and Wikimedia Commons",
        sourceCount: images.length,
        measurementCount: records.length,
        browser,
        inputMaxEdge: 256,
        baseline: { type: "mean-luma", cutoff: 65, operator: "<" },
        product: {
          darkPixelBelowLuma: 48,
          darkPixelPercentAtLeast: 60,
          laplacianVarianceBelow: 85,
        },
        pipeline:
          "Actual inspectPhoto and getPhotoIssues. Source JPEGs enter the unchanged decoder and canvas resize. Controlled treatments use the same longest-edge target and high-quality canvas resize, then RGB code-value multiplication and a separable box blur with edge extension. Treated images are lossless PNGs re-read through inspectPhoto.",
        limitations: [
          "A small convenience sample with no native usability or quality labels. The measured quantities describe alert behavior, not field accuracy.",
          "RGB scaling changes gamma-encoded channels. Box blur and native night photos do not establish performance for camera motion, low-light sensor noise, cropped regions, or user-selected subjects.",
          "The baseline is a simple fixed cutoff for comparison. Neither threshold was trained or calibrated against this set.",
          "Photo bytes are fetched at reproduction time and sent only to the local browser. The public report contains source links, attribution, digests and scores.",
        ],
      },
      sources: images.map((image) => ({
        ...photos.get(image.id).source,
        width: image.width,
        height: image.height,
      })),
      groups,
      records,
    },
    null,
    2,
  ),
);
