import {
  getPhotoIssues,
  measurePhotoQuality,
} from "../src/features/photoQuality.ts";

// Run at the project root with Node 24+: node scripts/benchmark-photo-quality.mjs
const width = 256;
const height = 192;
const exposureFactors = [1, 0.55, 0.28];
const blurRadii = [0, 2, 5];
const meanLumaBaselineThreshold = 65;

const textures = {
  "panel-lines": (x, y) => {
    const inPanel = x > 22 && x < 220 && y > 19 && y < 167;
    if (!inPanel) return 132;
    return y % 17 <= 2 || x % 43 <= 2 ? 56 : 202;
  },
  "coarse-grid": (x, y) =>
    (Math.floor(x / 26) + Math.floor(y / 18)) % 2 ? 188 : 85,
  "fine-stripes": (x, y) => ((x + Math.floor(y / 16) * 3) % 10 < 4 ? 98 : 209),
  "sparse-bars": (x, y) => {
    const inLabel = x > 42 && x < 213 && y > 61 && y < 131;
    return inLabel && (y % 13 < 3 || x < 46) ? 30 : 176;
  },
  "staggered-symbols": (x, y) => {
    const column = (x + (Math.floor(y / 22) % 2) * 9) % 22;
    const row = y % 22;
    return (column < 3 && row < 15) || (row < 3 && column < 13) ? 48 : 160;
  },
  rings: (x, y) =>
    Math.floor(Math.hypot(x - width / 2, y - height / 2) / 14) % 2 ? 210 : 92,
};

function makeLevels(texture, exposure = 1) {
  const levels = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      levels[y * width + x] = texture(x, y) * exposure;
    }
  }
  return levels;
}

function blurLevels(levels, radius) {
  if (radius === 0) return levels;
  const horizontal = new Float32Array(levels.length);
  const blurred = new Float32Array(levels.length);
  const window = 2 * radius + 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let offset = -radius; offset <= radius; offset++) {
        const clampedX = Math.max(0, Math.min(width - 1, x + offset));
        sum += levels[y * width + clampedX];
      }
      horizontal[y * width + x] = sum / window;
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let offset = -radius; offset <= radius; offset++) {
        const clampedY = Math.max(0, Math.min(height - 1, y + offset));
        sum += horizontal[clampedY * width + x];
      }
      blurred[y * width + x] = sum / window;
    }
  }
  return blurred;
}

function addNoise(levels) {
  let state = 32147;
  return levels.map((level) => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return level + (state / 0x1_0000_0000 - 0.5) * 44;
  });
}

function round(value) {
  return Number(value.toFixed(2));
}

function measure(levels) {
  const rgba = new Uint8ClampedArray(4 * levels.length);
  for (let i = 0; i < levels.length; i++) {
    const offset = 4 * i;
    rgba[offset] = levels[i];
    rgba[offset + 1] = levels[i];
    rgba[offset + 2] = levels[i];
    rgba[offset + 3] = 255;
  }

  const quality = measurePhotoQuality(rgba, width, height);
  return {
    meanLuma: round(quality.meanLuma),
    darkPercent: round(quality.darkPercent),
    blurScore: round(quality.blurScore),
    issues: getPhotoIssues(quality),
    baselineDark: quality.meanLuma < meanLumaBaselineThreshold,
  };
}

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summarize(records) {
  return {
    sampleCount: records.length,
    medianMeanLuma: round(median(records.map((record) => record.meanLuma))),
    medianDarkPercent: round(
      median(records.map((record) => record.darkPercent)),
    ),
    medianBlurScore: round(median(records.map((record) => record.blurScore))),
    flaggedDark: records.filter((record) => record.issues.includes("dark"))
      .length,
    flaggedBlur: records.filter((record) => record.issues.includes("blur"))
      .length,
    baselineFlaggedDark: records.filter((record) => record.baselineDark).length,
  };
}

const records = [];
for (const [texture, fixture] of Object.entries(textures)) {
  for (const exposureFactor of exposureFactors) {
    const exposed = makeLevels(fixture, exposureFactor);
    for (const blurRadius of blurRadii) {
      const quality = measure(blurLevels(exposed, blurRadius));
      records.push({ texture, exposureFactor, blurRadius, ...quality });
    }
  }
}

const groups = exposureFactors.flatMap((exposureFactor) =>
  blurRadii.map((blurRadius) => ({
    exposureFactor,
    blurRadius,
    ...summarize(
      records.filter(
        (record) =>
          record.exposureFactor === exposureFactor &&
          record.blurRadius === blurRadius,
      ),
    ),
  })),
);

const blurredGrid = blurLevels(makeLevels(textures["coarse-grid"]), 5);
const edgeCases = [
  { id: "mixed-light", ...measure(makeLevels((x) => (x < 185 ? 34 : 220))) },
  { id: "smooth-surface", ...measure(makeLevels(() => 150)) },
  { id: "blurred-grid", ...measure(blurredGrid) },
  { id: "blurred-grid-with-noise", ...measure(addNoise(blurredGrid)) },
];

const report = {
  schemaVersion: 1,
  command: "node scripts/benchmark-photo-quality.mjs",
  method: {
    dataset: "Deterministic, procedurally generated grayscale textures",
    sourceNotice:
      "All pixels are generated by this script. No external or user photographs are included.",
    measurementSource: "src/features/photoQuality.ts",
    size: { width, height },
    textureCount: Object.keys(textures).length,
    sampleCount: records.length,
    exposureFactors,
    blurRadii,
    meanLumaBaselineThreshold,
    limitations: [
      "Exposure scales 8-bit code values and blur uses a separable square box filter.",
      "Scores use the exact pixel-analysis function used by the application; decoding, resizing, and end-to-end latency are outside the measurement.",
      "Conditions are generated treatments. The resulting counts do not estimate the rate of acceptable field photos, object detection accuracy, or a generalization bound.",
      "Brightness, scene texture, and noise can affect the sharpness score independently of physical blur.",
    ],
  },
  groups,
  edgeCases,
  records,
};

console.log(JSON.stringify(report, null, 2));
