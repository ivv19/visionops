import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { runPhotoBenchmark } from "./photo-benchmark-browser.mjs";

const here = (relative) => new URL(relative, import.meta.url);
const fixtureRoot = here("../public/demo/field-cases/");
const catalog = JSON.parse(
  await readFile(new URL("sources.json", fixtureRoot), "utf8"),
);
const entries = [...catalog.equipment, ...catalog.infrastructure];

// Choose rectangles around task-relevant details before running the scores.
const fixtures = [
  {
    id: "equipment-01",
    target: "Motor nameplate frame and kW rows",
    region: { x: 0.12, y: 0.47, width: 0.4, height: 0.2 },
    sha256: "483ba1feda71150847cbd30bef1a6944815c05262038a23f5ee3d979ae6cc90d",
  },
  {
    id: "equipment-04",
    target: "Brake-pressure gauge dial",
    region: { x: 0.35, y: 0.14, width: 0.25, height: 0.34 },
    sha256: "78b46c9cc4d0dd0c06481cb8b6075ae2162c8cefe36e274c56b43b103a5d4c83",
  },
  {
    id: "infrastructure-01",
    target: "Central manhole cover relief",
    region: { x: 0.35, y: 0.26, width: 0.29, height: 0.31 },
    sha256: "9b270134e59cd8f4338de78e4968cf8e9e7b4ca87d94c0ef7e1d5627dfe68d38",
  },
  {
    id: "infrastructure-04",
    target: "Raised P.O. lettering on a cable-pit cover",
    region: { x: 0.23, y: 0.43, width: 0.13, height: 0.11 },
    sha256: "2e729906f78a9c02f3db35476ccd34173fa91efbac82dca9f33d5ab5991ccc6d",
  },
];

const treatments = [
  { id: "source", exposureFactor: 1 },
  { id: "local-dim", exposureFactor: 0.55 },
  { id: "local-dark", exposureFactor: 0.35 },
  { id: "local-severe", exposureFactor: 0.18 },
];

const photos = new Map(
  await Promise.all(
    fixtures.map(async (fixture) => {
      const file = `${fixture.id}.webp`;
      const source = entries.find((entry) => entry.file === file);
      if (!source) throw new Error(`Fixture has no attribution entry: ${file}`);
      const bytes = await readFile(new URL(file, fixtureRoot));
      if (createHash("sha256").update(bytes).digest("hex") !== fixture.sha256) {
        throw new Error(`Demo fixture changed: ${file}`);
      }
      return [
        fixture.id,
        { source: { ...source, ...fixture }, bytes, type: "image/webp" },
      ];
    }),
  ),
);

const { browser, records } = await runPhotoBenchmark({
  photos,
  browserScript: here("benchmark-photo-regions.browser.mjs"),
  config: { fixtures, treatments },
});

if (
  records.length !== fixtures.length * treatments.length ||
  records.some(({ outsideChangedPixels }) => outsideChangedPixels !== 0)
) {
  throw new Error(
    "Incomplete paired measurements or unexpected changes outside the selected region",
  );
}

const rounded = (value) => Number(value.toFixed(2));
function median(values) {
  const ordered = values.toSorted((a, b) => a - b);
  const mid = Math.floor(ordered.length / 2);
  return rounded(
    ordered.length % 2 ? ordered[mid] : (ordered[mid - 1] + ordered[mid]) / 2,
  );
}

const groups = treatments.map((treatment) => {
  const subset = records.filter(
    ({ treatmentId }) => treatmentId === treatment.id,
  );
  const wholeAlerts = subset.filter(({ whole }) =>
    whole.issues.includes("dark"),
  ).length;
  const regionAlerts = subset.filter(({ region }) =>
    region.issues.includes("dark"),
  ).length;
  return {
    ...treatment,
    sampleCount: subset.length,
    wholeAlerts,
    regionAlerts,
    regionOnlyAlerts: subset.filter(
      ({ whole, region }) =>
        region.issues.includes("dark") && !whole.issues.includes("dark"),
    ).length,
    medianWholeDarkPercent: median(
      subset.map(({ whole }) => whole.darkPercent),
    ),
    medianRegionDarkPercent: median(
      subset.map(({ region }) => region.darkPercent),
    ),
  };
});

console.log(
  JSON.stringify(
    {
      schemaVersion: 1,
      command: "node scripts/benchmark-photo-regions.mjs",
      method: {
        browser,
        dataset:
          "Four unmodified-for-quality trial fixtures derived from real Wikimedia Commons photographs. The fixtures were resized and encoded as WebP before inclusion in the demo.",
        sampleCount: fixtures.length,
        pairCount: records.length,
        measurementCount: 2 * records.length,
        rule: {
          darkPixelBelowLuma: 48,
          darkPixelPercentAtLeast: 60,
          analysisLongestEdge: 256,
        },
        intervention:
          "Multiply the original 8-bit RGB code values inside each fixed rectangle by the selected exposure factor. Re-encode as lossless PNG and verify the number of changed decoded pixels outside the rectangle is zero. Analyze the whole frame and the same crop through the production browser pipeline.",
        limitation:
          "Manually chosen rectangles and synthetic localized darkening characterize the threshold's behavior. This small sample does not estimate field accuracy, task readability, or physical low-light/camera performance.",
      },
      sources: [...photos.values()].map(({ source }) => source),
      groups,
      records,
    },
    null,
    2,
  ),
);
