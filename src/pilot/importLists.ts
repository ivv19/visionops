import { parse } from "csv-parse/browser/esm/sync";

const reviewHeader = [
  "队列序号",
  "文件名",
  "复核结论",
  "算法提示",
  "补拍备注",
  "平均亮度",
  "暗像素占比 (%)",
  "清晰度指标",
  "测量范围",
  "本批复核进度",
];
const reviewHeaders = [
  reviewHeader,
  [...reviewHeader, "交接标识"],
  [...reviewHeader, "验收要求"],
  [...reviewHeader, "交接标识", "验收要求"],
];
const retakeHeader = ["文件编号", "补拍要求"];

function readTable(csv: string): string[][] {
  try {
    return parse(csv, {
      bom: true,
      skip_empty_lines: true,
      // Allow whitespace-only lines, then enforce the exact column count below.
      relax_column_count: true,
    });
  } catch {
    // Parser errors may include an entire private row.
    throw new Error("无法读取 CSV，请检查逗号、引号和每行的列数。");
  }
}

type Decision = { retake: boolean; note: string };

/** The organizer must separately confirm that all eight photos were checked. */
export function readDecisions(
  csv: string,
  batch: "A" | "B",
  tool: "VisionOps" | "平时的看图工具",
): Record<string, Decision> {
  const [header, ...rows] = readTable(csv);
  const full = tool === "VisionOps";
  const expected = (full ? reviewHeaders : [retakeHeader]).find(
    (columns) =>
      header?.length === columns.length &&
      columns.every((name, index) => header[index] === name),
  );
  if (!expected) {
    throw new Error(
      full
        ? "表头不匹配，请导入 VisionOps 导出的整批复核记录。"
        : "表头不匹配，请按顺序保留「文件编号」「补拍要求」两列。",
    );
  }

  const decisions: Record<string, Decision> = {};
  for (let i = 1; i <= 8; i++) {
    decisions[`${batch}0${i}`] = { retake: false, note: "" };
  }
  const seen = new Set<string>();
  const positions = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const location = `第 ${index + 1} 条数据`;
    if (!full && row.length === 1 && !row[0].trim()) continue;
    if (row.length !== expected.length) {
      throw new Error(`${location}的 CSV 列数与表头不一致。`);
    }
    const filename = row[full ? 1 : 0].trim();
    const note = row[full ? 4 : 1];
    if (!full && !filename) {
      if (!note.trim()) continue;
      throw new Error(`${location}有补拍要求，请补全文件编号。`);
    }

    const id = /^([ab]0[1-8])(?:\.(?:jpe?g|png|webp))?$/i
      .exec(filename)?.[1]
      .toUpperCase();
    if (!id || !id.startsWith(batch)) {
      throw new Error(
        `${location}的文件编号不属于当前批次，请核对 ${batch}01 至 ${batch}08。`,
      );
    }
    if (seen.has(id)) throw new Error(`${location}的文件编号重复。`);
    seen.add(id);

    if (full) {
      const [position, , decision] = row;
      if (row[9] !== "已复核 8/8") {
        throw new Error(`${location}进度不符，请导出已复核 8/8 的完整记录。`);
      }
      if (!/^[1-8]$/.test(position) || positions.has(position)) {
        throw new Error(`${location}的队列序号应为 1 至 8 且不能重复。`);
      }
      positions.add(position);
      if (decision === "已确认可用") continue;
      if (decision !== "需要补拍") {
        throw new Error(`${location}缺少有效的复核结论。`);
      }
    }
    decisions[id] = { retake: true, note };
  }
  if (full && seen.size !== 8) {
    throw new Error("整批复核记录须包含全部 8 张照片，请勿导入补拍清单。");
  }
  return decisions;
}
