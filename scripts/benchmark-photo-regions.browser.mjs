import { inspectPhoto, inspectPhotoRegion } from '/module/photoProcessing';
import { getPhotoIssues } from '/module/photoQuality';
import { photoRegionPixels } from '/module/photoRegion';

async function imageCanvas(file) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  try {
    context.drawImage(image, 0, 0);
  } finally {
    image.close();
  }
  return { canvas, context };
}

function outsideDifference(before, after, frameWidth, frameHeight, area) {
  let changed = 0;
  for (let y = 0; y < frameHeight; y++) {
    for (let x = 0; x < frameWidth; x++) {
      if (
        x >= area.left &&
        x < area.left + area.width &&
        y >= area.top &&
        y < area.top + area.height
      )
        continue;
      const offset = (y * frameWidth + x) * 4;
      if (
        before[offset] !== after[offset] ||
        before[offset + 1] !== after[offset + 1] ||
        before[offset + 2] !== after[offset + 2] ||
        before[offset + 3] !== after[offset + 3]
      )
        changed++;
    }
  }
  return changed;
}

async function darkenRegion(source, region, factor) {
  const { canvas, context } = await imageCanvas(source);
  const { width, height } = canvas;
  const area = photoRegionPixels(region, width, height);
  const before = context.getImageData(0, 0, width, height).data;
  const pixels = context.getImageData(
    area.left,
    area.top,
    area.width,
    area.height,
  );
  for (let i = 0; i < pixels.data.length; i += 4) {
    pixels.data[i] *= factor;
    pixels.data[i + 1] *= factor;
    pixels.data[i + 2] *= factor;
  }
  context.putImageData(pixels, area.left, area.top);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (value) =>
        value ? resolve(value) : reject(new Error('PNG encoding failed')),
      'image/png',
    );
  });
  canvas.width = 0;
  const file = new File([blob], 'localized-treatment.png', {
    type: 'image/png',
  });
  const check = await imageCanvas(file);
  const after = check.context.getImageData(0, 0, width, height).data;
  check.canvas.width = 0;
  return {
    file,
    outsideChangedPixels: outsideDifference(before, after, width, height, area),
  };
}

function reading(quality) {
  return {
    meanLuma: Number(quality.meanLuma.toFixed(4)),
    darkPercent: Number(quality.darkPercent.toFixed(4)),
    blurScore:
      quality.blurScore === null ? null : Number(quality.blurScore.toFixed(4)),
    issues: getPhotoIssues(quality),
  };
}

async function run(fixtures, treatments) {
  const records = [];
  for (const fixture of fixtures) {
    const response = await fetch(`/photo/${encodeURIComponent(fixture.id)}`);
    if (!response.ok) throw new Error(`Local fixture missing: ${fixture.id}`);
    const source = new File([await response.blob()], `${fixture.id}.webp`, {
      type: 'image/webp',
    });
    for (const treatment of treatments) {
      const { file, outsideChangedPixels } =
        treatment.id === 'source'
          ? { file: source, outsideChangedPixels: 0 }
          : await darkenRegion(
              source,
              fixture.region,
              treatment.exposureFactor,
            );
      const whole = await inspectPhoto(file);
      const region = await inspectPhotoRegion(file, fixture.region);
      const regionPixels = photoRegionPixels(
        fixture.region,
        whole.width,
        whole.height,
      );
      records.push({
        fixtureId: fixture.id,
        treatmentId: treatment.id,
        imageSize: { width: whole.width, height: whole.height },
        regionPixels,
        regionAreaPercent: Number(
          (
            (100 * regionPixels.width * regionPixels.height) /
            (whole.width * whole.height)
          ).toFixed(4),
        ),
        outsideChangedPixels,
        whole: reading(whole.quality),
        region: reading(region),
      });
    }
  }
  return {
    browser: /(Chrome|HeadlessChrome)\/[\d.]+/.exec(navigator.userAgent)?.[0],
    records,
  };
}

const token = new URL(location.href).searchParams.get('token');
let result;
try {
  const config = await (await fetch('/config')).json();
  result = await run(config.fixtures, config.treatments);
} catch (error) {
  result = { error: error.stack || error.message };
}
await fetch(`/result/${token}`, {
  method: 'POST',
  body: JSON.stringify(result),
});
