import type { PhotoIssue, PhotoQuality } from "./photoQuality";
import { describePhotoRegion } from "./photoRegion";
import type { PhotoRegion } from "./photoRegion";
import type { ReviewDecision } from "./photoDraft";

export const issueLabels: Record<PhotoIssue, string> = {
  dark: "偏暗",
  blur: "疑似模糊",
  insufficient: "清晰度样本不足",
};

type ReviewRow = {
  filename: string;
  identifier?: string;
  requirement?: string;
  number: number;
  decision: Exclude<ReviewDecision, "pending">;
  issues: PhotoIssue[];
  quality: PhotoQuality;
  note: string;
  region?: PhotoRegion;
};

export function csvField(value: string) {
  const protectedValue =
    /^[\s\uFEFF]*[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/u.test(value) ||
    /^[\r\n\t]/.test(value)
      ? `'${value}`
      : value;
  return `"${protectedValue.replaceAll('"', '""')}"`;
}

export function createReviewCsv(rows: ReviewRow[], progress: string) {
  const labeled = rows.some((row) => row.identifier);
  const hasRequirements = rows.some((row) => row.requirement !== undefined);
  const table = [
    [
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
      ...(labeled ? ["交接标识"] : []),
      ...(hasRequirements ? ["验收要求"] : []),
    ],
    ...rows.map(
      ({
        number,
        filename,
        decision,
        issues,
        quality,
        note,
        region,
        identifier,
        requirement,
      }) => [
        String(number),
        filename,
        decision === "retake" ? "需要补拍" : "已确认可用",
        issues.map((issue) => issueLabels[issue]).join("、"),
        decision === "retake" ? note : "",
        quality.meanLuma.toFixed(1),
        quality.darkPercent.toFixed(1),
        quality.blurScore?.toFixed(1) ?? "无法测量",
        region ? describePhotoRegion(region) : "整张原图",
        progress,
        ...(labeled ? [identifier ?? ""] : []),
        ...(hasRequirements ? [requirement ?? ""] : []),
      ],
    ),
  ];
  return `\uFEFF${table.map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`;
}
