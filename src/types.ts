export type Category = "video" | "image" | "tools";
export type ViewName = "studio" | "library" | "recipes";
export type JobStatus = "queued" | "running" | "completed" | "failed" | "cancelled";

export interface ModeDefaults {
  width: number;
  height: number;
  frames: number;
  steps: number;
  sampler: string;
  cfg: number;
  shiftVideo: number;
  shiftAudio: number;
  seed: number;
  audioMode?: string;
  denoise?: number;
  maskFeather?: number;
  upscaler?: string;
}

export interface ModeDefinition {
  id: string;
  category: Category;
  label: string;
  short: string;
  icon: string;
  family: string;
  output: "video" | "image";
  tagline: string;
  description: string;
  modelRole: "h3_ref" | "h3_base" | "h3_image" | "ideogram" | "upscaler";
  acceptsRefs: boolean;
  refsMax?: number;
  refsMin?: number;
  requiresPrompt: boolean;
  defaults: ModeDefaults;
  defaultPrompt: string;
  placeholder: string;
}

export interface ModelEntry {
  id: string;
  name: string;
  path: string;
  family: string;
  precision: string;
  size: number;
  roles: string[];
  directory?: string;
}

export interface Catalog {
  root: string;
  exists: boolean;
  models: ModelEntry[];
  demo?: boolean;
}

export interface MediaLibraryGroup {
  path: string;
  exists: boolean;
  items: Asset[];
}

export interface MediaLibrary {
  input: MediaLibraryGroup;
  output: MediaLibraryGroup;
  demo?: boolean;
}

export interface Asset {
  id: string;
  name: string;
  filename?: string;
  url: string;
  path: string;
  kind: "image" | "video" | "audio";
  mime?: string;
  size: number;
  previewUrl?: string;
  uploading?: boolean;
  relativePath?: string;
  source?: string;
  modifiedAt?: number;
}

export interface Progress {
  phase: string;
  percent: number;
  label: string;
  step?: number;
  total?: number;
  indeterminate?: boolean;
}

export interface JobMetrics {
  totalSeconds?: number;
  ditSeconds?: number;
  decodeSeconds?: number;
  encodeSeconds?: number;
  peakVramGiB?: number;
  peakRamGiB?: number;
  windows?: number;
}

export interface Job {
  id: string;
  demo?: boolean;
  mode: string;
  title: string;
  prompt: string;
  status: JobStatus | "cancelling";
  createdAt: number;
  startedAt?: number;
  endedAt?: number;
  elapsedMs: number;
  output?: { name: string; url: string; kind: "video" | "image"; path?: string; demo?: boolean };
  settings?: Partial<FormState>;
  progress?: Progress;
  log?: string[];
  error?: string;
  metrics?: JobMetrics;
  command?: string[];
  modelPath?: string;
  refs?: Asset[];
  warm?: boolean;
  warmCapable?: boolean;
  resourceSnapshot?: Record<string, number>;
}

export interface WarmResidency {
  hasAuxStages: boolean;
  auxResident: boolean;
  auxTier: string;
  hostResidentBytes: number;
  spillBytes: number;
  auxEvictions: number;
  heapParks: number;
  degradedReason: string;
}

export interface WarmStatus {
  enabled: boolean;
  supported: boolean;
  preview?: boolean;
  status: "disabled" | "off" | "starting" | "ready" | "rendering" | "parked" | "stopping" | "error" | "preview";
  active: boolean;
  busy: boolean;
  activeJobId?: string | null;
  lastJobId?: string | null;
  model: string | null;
  checkpoint?: string | null;
  lora: string | null;
  oneShot: boolean;
  pid?: number | null;
  port?: number | null;
  startedAt?: number | null;
  readyMs?: number | null;
  lastRenderMs?: number | null;
  lastUsedAt?: number | null;
  renderCount: number;
  serverRenders?: number | null;
  gpu?: string | null;
  vramFreeMb?: number | null;
  vramTotalMb?: number | null;
  residency?: WarmResidency | null;
  textEvictions?: number;
  error?: string | null;
}

export interface Health {
  demo: boolean;
  connected: boolean;
  version: string;
  engineLabel?: string;
  binary: string;
  modelRoot: string;
  inputDir: string;
  outputDir: string;
  spillDir: string;
  detail?: string;
  app?: string;
  appVersion?: string;
  modes?: number;
  activeJobId?: string | null;
  authEnabled?: boolean;
}

export interface Telemetry {
  ts: number;
  demo?: boolean;
  gpu: null | {
    name: string;
    architecture?: string;
    memoryUsedMiB: number;
    memoryTotalMiB: number;
    utilPct: number;
    powerW: number;
    tempC: number;
  };
  host: { totalGiB: number; usedGiB: number; cores: number; processRssGiB: number; load1?: number };
  jobId?: string | null;
}

export interface WindowingSettings {
  mode: "auto" | "off" | "custom";
  frames: number;
  overlap: number;
  blend: string;
  rope: "local" | "global";
}

export interface FormState {
  prompt: string;
  modelPath: string;
  textEncoderPath: string;
  imageVaePath: string;
  loraPath: string;
  loraStrength: number;
  loraMode: "branch" | "fold";
  width: number;
  height: number;
  frames: number;
  steps: number;
  sampler: string;
  cfg: number;
  shiftVideo: number;
  shiftAudio: number;
  seed: number;
  audioMode: "generate" | "none";
  refs: Asset[];
  firstFrame: Asset | null;
  lastFrame: Asset | null;
  input: Asset | null;
  canvas: Asset | null;
  mask: Asset | null;
  vramBudget: number;
  ramBudget: number;
  autoBudget: boolean;
  memoryPreset: string;
  spark: boolean;
  sparkTopk: number;
  sparkWarmup: number;
  windowing: WindowingSettings;
  qkvChunk: "auto" | "off" | "1024" | "2048" | "4096";
  vaePrecision: "int8" | "int8:bf16" | "fp16";
  ditQuant: "auto" | "int8" | "w4a8" | "bf16";
  textQuant: "auto" | "w4a8" | "int8" | "bf16";
  snapback: boolean;
  denoise: number;
  invertMask: boolean;
  maskFeather: number;
  upscaler: "relayvsr" | "relayvsr-x4" | "seedvr2" | "seedvr2-7b";
  negativePrompt: string;
}

export interface Toast {
  id: number;
  tone: "info" | "success" | "error";
  title: string;
  detail?: string;
}
