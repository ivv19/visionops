export type Session = {
  user: { id: string; name: string; role: string; tenantId: string };
  csrfToken: string;
  demo: boolean;
};
export type Site = { id: string; name: string };
export type IncidentStatus = 'pending' | 'confirmed' | 'dismissed';
export type Box = {
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  score: number;
};
export type Evidence = { id: string; title: string; content: string };
export type Step = { label: string; status: string };
export type Incident = {
  id: string;
  title: string;
  siteId: string;
  siteName: string;
  cameraName: string;
  kind: 'intrusion' | 'darkness' | 'depth_missing' | 'quality' | 'detection';
  status: IncidentStatus;
  version: number;
  occurredAt: string;
  originalUrl: string;
  enhancedUrl: string;
  thumbnailUrl: string;
  sourceType: 'demo' | 'inference';
  mediaType: 'image' | 'video';
  videoUrl: string | null;
  durationSeconds: number | null;
  modelVersion: string;
  quality?: { fusionApplied?: boolean; [key: string]: unknown };
  boxes: Box[];
  roi: [number, number][];
  evidence: Evidence[];
  analysis: { summary: string; mode: 'rules' | 'llm'; steps: Step[] };
};
export type Job = {
  id: string;
  title: string;
  status: 'QUEUED' | 'RUNNING' | 'CANCEL_REQUESTED' | 'CANCELLED' | 'SUCCEEDED' | 'FAILED';
  version: number;
  progress: number;
  stage: string;
  createdAt: string;
  updatedAt: string;
  assetId: string;
  incidentId: string | null;
  error: string | null;
  mode: string;
};
export type Asset = {
  id: string;
  name: string;
  size: number;
  mimeType: string;
  originalUrl: string;
  createdAt: string;
};
export type Model = {
  id: string;
  name: string;
  version: string;
  classes: string[];
  status: string;
  device: string;
  description: string;
};
export type ModelsResponse = {
  items: Model[];
  capabilities: { existingModel: boolean; training: false };
};
export type Knowledge = {
  id: string;
  title: string;
  content: string;
  version: number;
  scope: string;
  updatedAt: string;
  score?: number;
};
export type Audit = { id: string; action: string; createdAt: string; actor: string; note: string };
export type Settings = {
  demo: boolean;
  storageBackend: string;
  queueBackend: string;
  modelAvailable: boolean;
  agentProvider: string;
  limits: { uploadMb: number; maxQueuedJobs: number };
};
export type List<T> = { items: T[]; total?: number; nextCursor?: string | null };
export type ChatResult = {
  answer: string;
  mode: 'rules' | 'llm';
  citations: Evidence[];
  steps: Step[];
  runId: string;
};
