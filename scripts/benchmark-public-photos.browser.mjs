import { inspectPhoto } from '/module/photoProcessing';
import { getPhotoIssues } from '/module/photoQuality';

const outputEdge = 256;
const meanBaselineCutoff = 65;

function darken(pixels, factor) {
  for (let i = 0; i < pixels.length; i += 4) {
    pixels[i] *= factor;
    pixels[i + 1] *= factor;
    pixels[i + 2] *= factor;
  }
}

function boxBlur(image, radius) {
  const { data, width, height } = image;
  const horizontal = new Float32Array(data.length);
  const diameter = 2 * radius + 1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const target = 4 * (y * width + x);
      for (let dx = -radius; dx <= radius; dx++) {
        const sourceX = Math.max(0, Math.min(width - 1, x + dx));
        const source = 4 * (y * width + sourceX);
        for (let channel = 0; channel < 3; channel++) {
          horizontal[target + channel] += data[source + channel] / diameter;
        }
      }
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const target = 4 * (y * width + x);
      for (let channel = 0; channel < 3; channel++) {
        let sum = 0;
        for (let dy = -radius; dy <= radius; dy++) {
          const sourceY = Math.max(0, Math.min(height - 1, y + dy));
          const source = 4 * (sourceY * width + x);
          sum += horizontal[source + channel];
        }
        data[target + channel] = sum / diameter;
      }
    }
  }
}

async function makeVariant(source, { exposureFactor, blurRadius }) {
  const preview = await createImageBitmap(source);
  const canvas = document.createElement('canvas');
  const scale = Math.min(
    1,
    outputEdge / Math.max(preview.width, preview.height),
  );
  canvas.width = Math.max(1, Math.round(preview.width * scale));
  canvas.height = Math.max(1, Math.round(preview.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  try {
    context.imageSmoothingQuality = 'high';
    context.drawImage(preview, 0, 0, canvas.width, canvas.height);
  } finally {
    preview.close();
  }

  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  if (exposureFactor !== 1) darken(image.data, exposureFactor);
  if (blurRadius > 0) boxBlur(image, blurRadius);
  context.putImageData(image, 0, 0);
  const encoded = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('PNG encode failed'))),
      'image/png',
    );
  });
  canvas.width = 0;
  canvas.height = 0;
  return new File([encoded], 'treatment.png', { type: 'image/png' });
}

async function run(sources, treatments) {
  const records = [];
  const images = [];
  for (const source of sources) {
    const response = await fetch(`/photo/${encodeURIComponent(source.id)}`);
    if (!response.ok) throw new Error(`Local fixture missing: ${source.id}`);
    const file = new File([await response.blob()], `${source.id}.jpg`, {
      type: 'image/jpeg',
    });
    for (const treatment of treatments) {
      const input =
        treatment.id === 'source' ? file : await makeVariant(file, treatment);
      const report = await inspectPhoto(input);
      const { quality, width, height } = report;
      if (treatment.id === 'source')
        images.push({ id: source.id, width, height });
      records.push({
        sourceId: source.id,
        treatmentId: treatment.id,
        meanLuma: Number(quality.meanLuma.toFixed(4)),
        darkPercent: Number(quality.darkPercent.toFixed(4)),
        blurScore:
          quality.blurScore === null
            ? null
            : Number(quality.blurScore.toFixed(4)),
        issues: getPhotoIssues(quality),
        meanBaselineDark: quality.meanLuma < meanBaselineCutoff,
      });
    }
  }
  return {
    browser: /(Chrome|HeadlessChrome)\/[\d.]+/.exec(navigator.userAgent)?.[0],
    images,
    records,
  };
}

const token = new URL(location.href).searchParams.get('token');
let result;
try {
  const config = await (await fetch('/config')).json();
  result = await run(config.sources, config.treatments);
} catch (error) {
  result = { error: error.stack || error.message };
}
await fetch(`/result/${token}`, {
  method: 'POST',
  body: JSON.stringify(result),
});
