import { parse } from "csv-parse/browser/esm/sync";
import { describe, expect, it } from "vitest";
import { createReviewCsv } from "./photoRetakes";

const row = {
  number: 1,
  filename: "A01.jpg",
  decision: "usable" as const,
  issues: [],
  quality: { meanLuma: 100, darkPercent: 20, blurScore: 98 },
  note: "",
};

describe("review CSV optional fields", () => {
  it.each([
    [{}, [], []],
    [{ identifier: "东区" }, ["交接标识"], ["东区"]],
    [{ requirement: "" }, ["验收要求"], [""]],
    [{ requirement: "拍全铭牌" }, ["验收要求"], ["拍全铭牌"]],
  ] as const)(
    "exports the expected trailing columns %#",
    (fields, labels, values) => {
      const csv = createReviewCsv([{ ...row, ...fields }], "已复核 1/1");
      const [header, first] = parse(csv, { bom: true });
      expect(header.slice(9)).toEqual(["本批复核进度", ...labels]);
      expect(first.slice(9)).toEqual(["已复核 1/1", ...values]);
    },
  );

  it("aligns requirements after identifiers and escapes their content", () => {
    const requirement = '=检查"型号",编号\r\n请补光';
    const csv = createReviewCsv(
      [
        { ...row, identifier: "东区" },
        {
          ...row,
          number: 2,
          filename: "A02.jpg",
          decision: "retake",
          requirement,
        },
      ],
      "已复核 2/2",
    );
    const [header, first, second] = parse(csv, { bom: true });
    expect(header.slice(10)).toEqual(["交接标识", "验收要求"]);
    expect(first.slice(10)).toEqual(["东区", ""]);
    expect(second.slice(10)).toEqual(["", "'" + requirement]);
  });
});
