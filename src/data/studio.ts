import type { Category, FormState, ModeDefinition } from "../types";

export const categoryMeta: Record<Category, { label: string; index: string; hint: string }> = {
  video: { label: "Motion", index: "01", hint: "Pictures that move, breathe and make sound." },
  image: { label: "Stills", index: "02", hint: "Single frames, from photograph to typographic poster." },
  tools: { label: "Finishing", index: "03", hint: "Native restoration and scale for finished work." }
};

export const videoDurations = [
  { label: "3 s", frames: 73 }, { label: "4 s", frames: 90 }, { label: "5 s", frames: 124 },
  { label: "6 s", frames: 141 }, { label: "8 s", frames: 192 }, { label: "10 s", frames: 243 },
  { label: "15 s", frames: 362 }, { label: "20 s", frames: 481 }
];

export const frameRate = 24;
export function framesToSeconds(frames: number) { return frames / frameRate; }
export function validFrameTarget(seconds: number) {
  const raw = Math.max(5, Math.round(seconds * frameRate));
  return Math.ceil((raw - 5) / 17) * 17 + 5;
}
export function formatDuration(frames: number) { return `${(frames / frameRate).toFixed(2)} s`; }

export const sizePresets = {
  video: [
    { label: "480p", note: "864 × 480", width: 864, height: 480 },
    { label: "768p", note: "1344 × 768", width: 1344, height: 768 },
    { label: "768p tall", note: "768 × 1344", width: 768, height: 1344 },
    { label: "Square", note: "1024 × 1024", width: 1024, height: 1024 }
  ],
  image: [
    { label: "Portrait", note: "1024 × 1344", width: 1024, height: 1344 },
    { label: "Square", note: "1024 × 1024", width: 1024, height: 1024 },
    { label: "Landscape", note: "1344 × 768", width: 1344, height: 768 },
    { label: "Poster", note: "1024 × 1408", width: 1024, height: 1408 }
  ]
};

export const memoryPresets = [
  { id: "t4-max", label: "T4 · Max", vram: 14, ram: 9, note: "Validated 15 s four-ref INT8. Uses ~13.1 GiB VRAM and up to ~10.5 GiB process RSS. Thin host margin.", tone: "hot" },
  { id: "t4-safe", label: "T4 · Safe", vram: 14, ram: 8, note: "Recommended for a strict 10 GB usable-RAM envelope. Keeps the GPU allocation aggressive while leaving more host headroom.", tone: "recommended" },
  { id: "balanced", label: "Balanced", vram: 13, ram: 8, note: "Leaves extra VRAM for a shared display, desktop compositor or other CUDA tools.", tone: "cool" },
  { id: "auto", label: "Auto", vram: 0, ram: 0, note: "Let Tela's Roofline planner size both pools from actual free memory.", tone: "cool" }
];

export const samplers = ["euler", "lcm", "euler_ancestral", "res_multistep", "dpmpp_2m", "er_sde", "dpmpp_3m_sde"];

export function defaultForm(mode: ModeDefinition): FormState {
  const d = mode.defaults;
  return {
    prompt: mode.defaultPrompt,
    modelPath: "", textEncoderPath: "", imageVaePath: "", loraPath: "none", loraStrength: 1, loraMode: mode.id.startsWith("ideogram") ? "fold" : "branch",
    width: d.width, height: d.height, frames: d.frames, steps: d.steps, sampler: d.sampler, cfg: d.cfg,
    shiftVideo: d.shiftVideo, shiftAudio: d.shiftAudio, seed: d.seed,
    audioMode: (d.audioMode as FormState["audioMode"]) || "generate",
    refs: [], firstFrame: null, lastFrame: null, input: null, canvas: null, mask: null,
    vramBudget: 14, ramBudget: 8, autoBudget: false, memoryPreset: "t4-safe",
    spark: true, sparkTopk: 0.2, sparkWarmup: 0.2,
    windowing: { mode: "auto", frames: 192, overlap: 22, blend: "warmup:4:5", rope: "local" },
    qkvChunk: "auto", vaePrecision: "int8", ditQuant: "auto", textQuant: "auto",
    snapback: mode.id === "ideogram_edit", denoise: d.denoise ?? 0.9, invertMask: false, maskFeather: d.maskFeather ?? 12,
    upscaler: (d.upscaler as FormState["upscaler"]) || "relayvsr", negativePrompt: ""
  };
}

export interface Recipe {
  id: string;
  title: string;
  kicker: string;
  mode: string;
  prompt: string;
  note: string;
  art: string;
  badge: string;
  patch?: Partial<FormState>;
}

export const recipes: Recipe[] = [
  {
    id: "house", title: "Golden hour, then inside.", kicker: "REF2VA · FOUR REFERENCES", mode: "ref2va",
    prompt: "Late-afternoon cinematic lifestyle film. The man from <Picture 1> and the woman from <Picture 2>, preserving their exact faces, hair and outfits, walk hand in hand up the garden path toward the elegant house shown in <Picture 3>. || Cut inside to the same couple from <Picture 1> and <Picture 2> entering and inspecting the bright open-plan interior shown in <Picture 4>. Warm natural window light, editorial interior photography, soft footsteps and quiet conversation.",
    note: "Two beats · exterior approach → interior tour", art: "art-architecture", badge: "15 s · 768p",
    patch: { width: 1344, height: 768, frames: 362, ramBudget: 9, memoryPreset: "t4-max", windowing: { mode: "auto", frames: 192, overlap: 22, blend: "warmup:4:5", rope: "local" } }
  },
  {
    id: "runway", title: "Five looks. Five seconds.", kicker: "REF2VA · TIME-LOCKED WARDROBE", mode: "ref2va",
    prompt: "High-fashion transformation film in a bright white photography studio with a seamless white cyclorama. The woman from <Picture 1> is centered in a medium-full shot. Her outfit changes at the start of every second: tailored black blazer dress, emerald satin gown, crimson couture dress, gold sequined gown, then a sculptural royal-blue cocktail dress. Face, hair and posture stay consistent. Bright editorial lighting, smooth fabric motion, subtle confident beat.",
    note: "A new silhouette at each second boundary", art: "art-runway", badge: "5 s · 480p",
    patch: { width: 864, height: 480, frames: 124, ramBudget: 8, memoryPreset: "t4-safe" }
  },
  {
    id: "linen", title: "The linen portrait.", kicker: "H3 IMAGE · TEXT TO IMAGE", mode: "h3_t2i",
    prompt: "Editorial studio portrait of a musician in a sand-coloured linen jacket against a warm umber backdrop. Soft window key light, crisp catchlights in the eyes, natural skin texture, shallow depth of field, shot on medium-format film.",
    note: "Warm skin, honest grain, a single quiet light", art: "art-portrait", badge: "1024² · 6 steps"
  },
  {
    id: "form", title: "FORM — founding issue.", kicker: "IDEOGRAM 4.6 · TYPOGRAPHIC STILL", mode: "ideogram_t2i",
    prompt: "A sophisticated editorial magazine cover for a design journal called ‘FORM’. Huge ivory Didot masthead reading “FORM” behind a strong studio portrait, deep aubergine backdrop, burnt-orange cover lines, restrained Swiss grid, realistic print texture.",
    note: "Type-led art direction with crisp masthead", art: "art-cover", badge: "1024×1408 · 12 steps",
    patch: { width: 1024, height: 1408 }
  },
  {
    id: "relight", title: "Change the jacket, keep the room.", kicker: "IDEOGRAM 4.6 · SNAPBACK EDIT", mode: "ideogram_edit",
    prompt: "Replace the denim jacket in <Picture 1> with a tailored charcoal wool blazer. Keep her face, hair, pose, lighting and the entire background unchanged.",
    note: "Pixel-locked surroundings; edit only what you name", art: "art-tailor", badge: "1024² · snapback",
    patch: { snapback: true, width: 1024, height: 1024, steps: 12 }
  },
  {
    id: "boat", title: "Brass boat, first light.", kicker: "TEXT TO VIDEO · NATIVE AUDIO", mode: "t2va",
    prompt: "A small brass paper boat drifts through a quiet rain-fed canal at dawn. Steam lifts from the water, amber shop lights soften in the bokeh, the camera glides low above the ripples. Gentle rain, distant church bells and warm ambient strings.",
    note: "No source still — just atmosphere and direction", art: "art-river", badge: "5 s · 768p · sound"
  },
  {
    id: "breathe", title: "Give a portrait its next breath.", kicker: "FIRST FRAME → MOTION", mode: "i2v",
    prompt: "The camera pushes in slowly as the subject turns toward the warm window light. Hair and fabric move gently in the breeze, with soft ambient room tone and natural cinematic motion.",
    note: "Pin the opening moment and let it unfold", art: "art-window", badge: "FL2VA · 6 steps"
  },
  {
    id: "vanish", title: "Remove the cup. Keep the afternoon.", kicker: "IDEOGRAM 4.6 · REGIONAL REDRAW", mode: "ideogram_inpaint",
    prompt: "Replace the ceramic coffee mug on the table with a matte black stoneware cup. Match the existing warm side light, cast shadow, perspective and film grain; keep everything outside the mask untouched.",
    note: "A mask, a replacement, a matching shadow", art: "art-mask", badge: "INPAINT · denoise 0.90",
    patch: { denoise: 0.9 }
  }
];

export const promptIdeas: Record<string, string[]> = {
  video: ["Slow dolly through amber morning light", "A portrait that turns toward camera", "Rooftop rain, neon reflections, soft thunder", "Fabric and hair moving in a gentle breeze"],
  image: ["Editorial portrait, 85mm, soft window light", "Product still life on dark stone", "A bold typographic poster", "Architectural interior, warm daylight"],
  tools: ["2× for social delivery", "4× product hero", "Restore a soft portrait", "Give old footage more room"]
};
