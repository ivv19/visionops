import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { trialTasks } from '../src/features/trialTasks.ts';

const directory = new URL('../public/demo/field-cases/', import.meta.url);
const sources = JSON.parse(readFileSync(new URL('sources.json', directory), 'utf8'));

it('provides distinct requirements and editable notes for all bundled images', () => {
  const files = [
    'warehouse-original.png',
    'depth-aisle.webp',
    'lowlight-dock.webp',
    ...Object.values(sources)
      .flat()
      .map((source) => source.file),
  ];
  expect(Object.keys(trialTasks).sort()).toEqual(files.sort());
  for (const key of ['requirement', 'suggestion']) {
    const values = files.map((file) => trialTasks[file][key].trim());
    expect(new Set(values).size).toEqual(files.length);
    expect(
      values.every((value) => value.length >= 8 && value.length <= 240),
    ).toBe(true);
  }
});

it('keeps all four masonry JPEGs tied to the recorded public downloads', () => {
  expect(sources.masonry).toHaveLength(4);
  for (const photo of sources.masonry) {
    const bytes = readFileSync(new URL(photo.file, directory));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(photo.sha256);
    expect(new URL(photo.sourceUrl).hostname).toBe('commons.wikimedia.org');
    expect(new URL(photo.licenseUrl).hostname).toBe('creativecommons.org');
    expect(photo.credit.trim()).not.toBe('');
  }
});
