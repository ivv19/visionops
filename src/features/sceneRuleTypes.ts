export type Point = [number, number];
export type RuleDefinition = {
  siteId: string;
  name: string;
  sourceId: string;
  enabled: boolean;
  classes: string[];
  minConfidence: number;
  roi: Point[];
  anchor: 'bottom_center' | 'center';
  minSamples: number;
  minPresenceSeconds: number;
  maxGapSeconds: number;
  cooldownSeconds: number;
};
export type SceneRule = RuleDefinition & {
  id: string;
  version: number;
  createdAt: string;
  updatedAt: string;
};
export type RuleResult = {
  id: string;
  ruleVersion: number;
  incidentId: string;
  incidentVersion: number;
  sourceId: string;
  capturedAt: string;
  state: 'disabled' | 'clear' | 'collecting' | 'candidate' | 'suppressed' | 'duplicate';
  originalState?: string;
  shouldEmit: boolean;
  matchedCount: number;
  consecutiveSamples: number;
  observedPresenceSeconds: number;
  summary: string;
  requiresReview: boolean;
  createdAt?: string;
};
export const ruleStateLabels: Record<string, string> = {
  disabled: '规则已停用',
  clear: '未满足条件',
  collecting: '继续收集',
  candidate: '待人工复核候选',
  suppressed: '冷却期抑制',
  duplicate: '重复样本 · 未再次触发',
};
export const classOptions = [
  ['person', '人员'],
  ['boat', '船'],
  ['animal', '动物'],
  ['seat', '座椅'],
  ['sign', '标志'],
  ['bicycle', '自行车'],
  ['car', '汽车'],
  ['ball', '球'],
  ['light', '灯'],
  ['garbage can', '垃圾桶'],
  ['uav', '无人机'],
  ['tricycle', '三轮车'],
];
