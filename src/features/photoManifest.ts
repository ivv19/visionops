import { parse } from 'csv-parse/browser/esm/sync';
import { maxBatchPhotos } from './photoDraft';
import { csvField } from './photoRetakes';

export type ManifestEntry = {
  filename: string;
  requirement: string;
  suggestion: string;
};

const header = ['文件名', '验收要求', '补拍建议'];
const protectedName = /^'+\s*[=+\-@＝＋－＠]/u;

export function manifestKey(filename: string) {
  return filename.normalize('NFKC').trim().toLowerCase();
}

function readRows(text: string) {
  if (/[\uFFFD\u0000\p{Cs}]/u.test(text)) {
    throw new Error('清单编码有误，请另存为 UTF-8 CSV。');
  }
  const lineBreak = /\r\n|[\r\n]/g;
  const lines = text.split(lineBreak);
  const rows: { fields: string[]; line: number }[] = [];
  let start = 0;
  try {
    parse(text, {
      bom: true,
      record_delimiter: ['\r\n', '\n', '\r'],
      relax_column_count: true,
      on_record(fields) {
        // Only skip physically blank lines. A quoted empty cell is a short row.
        if (lines[start].trim()) rows.push({ fields, line: start + 1 });
        // CRLF inside a quoted field occupies one physical line break.
        start += 1 + (fields.join(',').match(lineBreak)?.length ?? 0);
        return null;
      },
    });
  } catch {
    // The parser's error message may contain a private CSV row.
    throw new Error('无法读取 CSV，请检查逗号和引号。');
  }
  return rows;
}

export function parseManifest(text: string): ManifestEntry[] {
  const [first, ...rows] = readRows(text);
  if (!first) throw new Error('验收清单为空。');
  const columns = first.fields;
  if (
    ![2, 3].includes(columns.length) ||
    columns.some((field, i) => field !== header[i])
  ) {
    throw new Error(
      '表头应依次为「文件名」「验收要求」，可选第三列「补拍建议」。',
    );
  }
  if (!rows.length) throw new Error('验收清单为空，请填写照片和验收要求。');
  if (rows.length > maxBatchPhotos) {
    throw new Error(`验收清单最多包含 ${maxBatchPhotos} 张照片。`);
  }

  const seen = new Set<string>();
  return rows.map(({ fields, line }) => {
    const location = `第 ${line} 行`;
    if (fields.length !== columns.length) {
      throw new Error(`${location}的列数与表头不一致。`);
    }
    const [name, requested, advice = ''] = fields;
    const notes = (requested + advice).replace(/[\r\n]/g, '');
    if (/\p{Cc}/u.test(name) || /\p{Cc}/u.test(notes)) {
      throw new Error(`${location}含有不支持的控制字符。`);
    }
    const raw = name.trim();
    const filename = protectedName.test(raw) ? raw.slice(1).trim() : raw;
    const key = manifestKey(filename);
    const requirement = requested.trim();
    const suggestion = advice.trim();
    if (!filename || !requirement) {
      throw new Error(`${location}的文件名和验收要求均为必填项。`);
    }
    if (/[\\/]/.test(key) || /^[a-z]:/.test(key)) {
      throw new Error(`${location}只需填写文件名，请去掉路径。`);
    }
    if (!/^.+\.(?:jpe?g|png|webp)$/.test(key)) {
      throw new Error(
        `${location}的文件名应带有 JPG、JPEG、PNG 或 WebP 扩展名。`,
      );
    }
    if (filename.length > 255) {
      throw new Error(`${location}的文件名不能超过 255 个字符。`);
    }
    if (requirement.length > 240 || suggestion.length > 240) {
      throw new Error(
        `${location}的验收要求和补拍建议每项不能超过 240 个字符。`,
      );
    }
    if (seen.has(key)) throw new Error(`${location}的文件名重复。`);
    seen.add(key);
    return { filename, requirement, suggestion };
  });
}

export function matchManifest(entries: ManifestEntry[], filenames: string[]) {
  const expected = new Map(
    entries.map((entry) => [manifestKey(entry.filename), entry]),
  );
  const keys = filenames.map(manifestKey);
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);

  const matched = keys.map((key) =>
    counts.get(key) === 1 ? expected.get(key) : undefined,
  );
  const missing = entries.filter(
    (entry) => !counts.has(manifestKey(entry.filename)),
  );
  const ambiguousEntries = entries.filter(
    (entry) => (counts.get(manifestKey(entry.filename)) ?? 0) > 1,
  );
  const extra = filenames.filter((_, index) => !expected.has(keys[index]));
  return {
    matched,
    missing,
    extra,
    ambiguous: ambiguousEntries.map((entry) => entry.filename),
    ambiguousEntries,
    aligned: !missing.length && !extra.length && !ambiguousEntries.length,
  };
}

function writeCsv(rows: string[][]) {
  return `\uFEFF${rows.map((row) => row.map(csvField).join(',')).join('\r\n')}\r\n`;
}

export function manifestTemplate(filenames: string[]): string {
  const rows = filenames.map((name) => [
    // Preserve a literal leading apostrophe when read back as a template.
    protectedName.test(name) ? `'${name}` : name,
    '',
    '',
  ]);
  if (!rows.length) {
    rows.push([
      'A01.jpg',
      '核对铭牌上的完整型号',
      '正对铭牌补光，拍清型号整行',
    ]);
  }
  return writeCsv([header, ...rows]);
}

export function manifestDifferences(
  result: ReturnType<typeof matchManifest>,
): string {
  return writeCsv([
    ['文件名', '收图状态', '验收要求'],
    ...result.missing.map((entry) => [
      entry.filename,
      '缺件',
      entry.requirement,
    ]),
    ...result.ambiguousEntries.map((entry) => [
      entry.filename,
      '同名多份',
      entry.requirement,
    ]),
    ...result.extra.map((name) => [name, '清单外', '']),
  ]);
}
