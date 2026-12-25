import { describe, expect, it } from "vitest";
import { readDecisions } from "./importLists";

const note = '正对拍摄,拍全"型号"\r\n请补光';
const reviewHeader =
  '\uFEFF"队列序号",文件名,复核结论,算法提示,补拍备注,平均亮度,暗像素占比 (%),清晰度指标,测量范围,本批复核进度';
const reviews = [
  "a05.PNG",
  "A02.jpg",
  "A03.JPEG",
  "A04.WebP",
  "a01.jpg",
  "A06.png",
  "A07.png",
  "A08.jpg",
].map((filename, index) => {
  const decision =
    index === 0
      ? '需要补拍,,"正对拍摄,拍全""型号""\r\n请补光"'
      : "已确认可用,,";
  return `"${index + 1}","${filename}",${decision},80,40,115,整张原图,"已复核 8/8"`;
});

describe("VisionOps batch import", () => {
  const full = [reviewHeader, ...reviews].join("\r\n");
  const handover = [
    reviewHeader + ",交接标识",
    ...reviews.map((row, i) => `${row},"敏感标识,${i}"`),
  ].join("\r\n");
  const requirement = '"敏感要求,拍全""型号""\r\n请补光"';
  const requirements = [
    reviewHeader + ",验收要求",
    ...reviews.map((row) => `${row},${requirement}`),
  ].join("\r\n");
  const both = [
    reviewHeader + ",交接标识,验收要求",
    ...reviews.map((row, i) => `${row},"敏感标识,${i}",${requirement}`),
  ].join("\r\n");
  const read = (csv: string) => readDecisions(csv, "A", "VisionOps");

  it("matches photos by ID independently of queue order", () => {
    const decisions = read(full);
    expect(Object.keys(decisions)).toHaveLength(8);
    expect(decisions.A05).toEqual({ retake: true, note });
    expect(decisions.A01).toEqual({ retake: false, note: "" });
    expect(Object.values(decisions).filter((row) => row.retake)).toHaveLength(
      1,
    );
  });

  it.each([handover, requirements, both])(
    "discards all optional fields before returning decisions %#",
    (csv) => {
      expect(read(csv)).toStrictEqual(read(full));
    },
  );

  it.each([
    [requirements, "验收要求", "验收要求 ", /表头/],
    [requirements, "本批复核进度,验收要求", "验收要求,本批复核进度", /表头/],
    [both, "交接标识,验收要求", "验收要求,交接标识", /表头/],
    [both, "交接标识", "验收要求", /表头/],
    [both, "验收要求", "验收要求,其他", /表头/],
    [both, "文件名", "文件编号", /表头/],
    [requirements, `,${requirement}`, "", /列数/],
    [requirements, requirement, "A,B", /列数/],
    [both, `,${requirement}`, "", /列数/],
    [both, requirement, "A,B", /列数/],
    [both, "已复核 8/8", "已复核 7/8", /进度/],
    [both, '"8","A08.jpg"', '"2","A08.jpg"', /队列序号/],
  ] as const)(
    "rejects invalid requirements CSV %#",
    (csv, before, after, error) => {
      expect(() => read(csv.replace(before, after))).toThrow(error);
    },
  );

  it.each([
    ["交接标识", "交接编号", /表头/],
    ["本批复核进度,交接标识", "交接标识,本批复核进度", /表头/],
    ["交接标识", "交接标识,其他", /表头/],
    [',"敏感标识,0"', "", /列数/],
    [',"敏感标识,0"', ",A,B", /列数/],
    ["A08.jpg", "a02.png", /重复/],
  ] as const)("rejects invalid handover CSV %#", (before, after, error) => {
    expect(() => read(handover.replace(before, after))).toThrow(error);
  });

  it("requires all eight rows even when the progress says 8/8", () => {
    expect(() => read([reviewHeader, reviews[0]].join("\r\n"))).toThrow(
      /全部 8 张/,
    );
    expect(() => read(reviewHeader)).toThrow(/全部 8 张/);
  });

  it.each([
    ["文件名", "文件编号", /表头/],
    ['"队列序号"', "队列序号 ", /表头/],
    ['"已复核 8/8"', "已复核 8/8 ", /进度/],
    ["已复核 8/8", "部分清单 · 已复核 8/8", /进度/],
    ["已复核 8/8", "已复核 7/8", /进度/],
    ["已确认可用", "待人工确认", /结论/],
    ["需要补拍", "", /结论/],
    ['"8","A08.jpg"', '"2","A08.jpg"', /队列序号/],
    ['"8","A08.jpg"', '"9","A08.jpg"', /队列序号/],
    ["A08.jpg", "a02.png", /重复/],
    ["A08.jpg", "B08.jpg", /当前批次/],
    ["A08.jpg", "A08.pdf", /当前批次/],
  ] as const)("rejects an invalid field %s → %s", (before, after, error) => {
    expect(() => read(full.replace(before, after))).toThrow(error);
  });
});

describe("ordinary two-column retake list", () => {
  const header = "文件编号,补拍要求";
  const read = (csv: string) => readDecisions(csv, "B", "平时的看图工具");

  it("accepts a header-only list and empty rows", () => {
    const decisions = read(header);
    expect(read(`\uFEFF${header}\r\n\r\n,\r\n  \r\n`)).toEqual(decisions);
    expect(Object.keys(decisions)).toHaveLength(8);
    expect(Object.values(decisions).every((row) => !row.retake)).toBe(true);
  });

  it("preserves multiline notes and treats a valid ID with no note as a retake", () => {
    const decisions = read(
      `${header}\r\nB03,"正对拍摄,拍全""型号""\r\n请补光"\r\nb08.jpeg,\r\n`,
    );
    expect(decisions.B03).toEqual({ retake: true, note });
    expect(decisions.B08).toEqual({ retake: true, note: "" });
    expect(decisions.B01).toEqual({ retake: false, note: "" });
  });

  it.each([
    ["", /表头/],
    ["补拍要求,文件编号", /表头/],
    [`${header}\n,补光`, /补全文件编号/],
    [`${header}\nB08,\nb08.PNG,补光`, /重复/],
    [`${header}\nA02,补光`, /当前批次/],
    [`${header}\nB09,补光`, /当前批次/],
    [`${header}\nB01.JPG.png,补光`, /当前批次/],
    [`${header}\nB03,补光,错误列`, /CSV/],
  ] as const)("rejects invalid list %#", (csv, error) => {
    expect(() => read(csv)).toThrow(error);
  });

  it.each(["敏感文件名,敏感备注", 'B01,"敏感备注'])(
    "does not echo filenames or note text on error %#",
    (row) => {
      expect(() => read(`${header}\n${row}`)).toThrow(/^(?!.*敏感)/s);
    },
  );
});
