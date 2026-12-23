# CompacTela

**A quiet, local-first studio for [Tela](https://github.com/sfumato-ai/tela)** — the bare-metal C++/CUDA engine for MiniMax-H3 video, H3 Image stills, Ideogram 4.6, and native upscaling.

CompacTela wraps Tela in a focused creative workspace: a warm sepia-dark palette, cream type, a single coral signal colour, hard rectangular edges and mono telemetry. It is an independent WebUI; your prompts, uploads, weights and finished renders stay on your machine.

![CompacTela Studio](docs/preview-studio.png)

## What changed in this polish pass

- **Themed dropdowns everywhere.** Every native `<select>` was replaced by a custom accessible listbox with its own trigger, check marks, hover/active state, keyboard navigation and portalled popup. Open menus can no longer be clipped by a scrolling rail.
- **Balanced Precision & runtime grid.** The four H3 runtime controls (DiT precision, Text precision, VAE decode, QKV chunk) sit in a roomy **2 × 2 grid**. Both columns open equally wide 300 px listboxes anchored to their own trigger edges, and every option uses the same two-line label + explanation rhythm.
- **Honest telemetry graph.** The sidebar sparkline is plotted point-for-point from the last 32 GPU-utilisation samples delivered by `/api/telemetry` and SSE. No decorative curve is drawn. With no NVIDIA telemetry it stays flat and says so; in Preview Fixture mode it plots the labelled simulated feed.
- **Existing Tela media library.** Reference trays and single-image/video plates now offer **Choose from Tela library**. Browse, filter and select files already in Tela's input or output folders without uploading copies. Folders are configurable in Connect; Colab typically uses `/content/tela/input` and `/content/tela/output`.
- **Cleaner composer footer.** The tiny `⌘ + ↵` keycap hint was removed. The footer is quiet until a job is actually queued or the engine is offline.
- **One minimal type family.** Instrument Serif was removed from code, CSS and dependencies. UI labels, display headings, marquee text, recipes and HUD numerals now use Manrope with JetBrains Mono for technical values. The italic tagline at the top of the studio is upright, quieter and more legible.
- **Shorter header, calmer surfaces.** Top bar reduced to **56 px** on desktop and **52 px** on phones. The empty stage has no film-perforation boxes, orbit rings, crosshair lines, corner brackets or coral initial tiles — only a restrained warm field, a faint wordmark watermark and typography.
- **Clearer sessions boundary.** The Sessions panel now ends in a real one-pixel divider before Engine Telemetry.
- **Mobile / portrait overhaul.** Phone and tablet layouts have a compact icon-first top bar with Connect, Logs and Params flush right, horizontally scrollable mode rail, full-width composer action, touch-sized controls, two-column references, right-anchored Stop control on running cards, and full-height themed parameter, library, log and navigation drawers. The Tela library trigger in the reference tray sits on its own left-aligned row with breathing room below the heading. Verified at 390 × 844 without horizontal scrolling.
- **Distraction-free chrome and real favicon.** Scrollbars are visually hidden on every scroll container while wheel/trackpad/touch scrolling still works. The favicon is the supplied `compact.svg` mark exactly: warm `#14110f` tile with the `#3d332c` frame, cream block `C` and `#f47153` signal square. SVG, multi-resolution ICO and Apple touch icon are included.
- **Complete render lifecycle.** The real subprocess runner now sets the authoritative `completed` / `failed` / `cancelled` status when Tela exits. Elapsed time freezes, Run State leaves COMPUTING, completed Sessions swap their animated equalizer for a check, the Library counter includes each finished artifact, and the Studio renders the actual PNG or plays the finished MP4. Saved jobs stuck as `running` by earlier builds are recovered as completed at startup when their artifact exists.
- **Verified phases only + realtime Logs clock.** Windowed H3 sampling reports each sequential step across all windows, then joint MultiDiffusion polish, decode and finalisation at 98% before the completed 100% state, all from actual engine lines. Tela v0.5.25 sends Ideogram stage callbacks only to its terminal HUD, not to `tela serve`’s synchronous image API. CompacTela therefore shows **`Ideogram inference · Tela running` with an indeterminate bar** while that request is active. It never guesses a decode phase from elapsed time. Real `[tela:perf]` / `render` lines may advance to finalisation at 98%, followed by the actual HTTP completion at 100%. The Logs drawer ELAPSED clock ticks live from `startedAt` every 500 ms and freezes at the final persisted duration. Verbose engine diagnostics are condensed into readable live-output lines; the full raw stdout remains in Logs.
- **Ideogram 4.6 LoRA support.** Tela v0.5.25 supports repeatable `--lora <file[:strength[:fold|branch]]>` on both INT8 and BF16 Ideogram 4.6 checkpoints. Parameters → Model includes an Ideogram-filtered LoRA dropdown, a −5…+5 strength slider (0.05 steps, default +1.00) and Fold-at-load / Runtime-branch placement. Known H3 adapters are excluded from Ideogram and vice versa; generically named CivitAI adapters are inspected from their safetensors metadata/keys or offered as generic.
- **Warm GPU mode for Ideogram 4.6.** Ideogram text-to-image, edit and inpaint jobs now go through a persistent `tela serve --one-shot off` process instead of spawning a cold CLI process per render. The DiT stays loaded between requests; Tela’s non-one-shot planner keeps the text encoder parkable/streamable and releases its VRAM around DiT work. The engine sidebar shows live warm state, last render time and Tela residency, with **Park VRAM** and **Stop warm** controls.
- **Password gate for public tunnels.** When `COMPAC_AUTH_PASSWORD_HASH`/`COMPAC_AUTH_PASSWORD` is supplied (the Colab launch cell supplies a scrypt verifier only when `cloudflare_tunnel=True`), only a tiny standalone sign-in page is public. The React bundle, API, SSE, uploads, outputs and model library all return `401` until an HttpOnly session is established. The google-authenticated native Colab iframe alone needs no app password; when both paths share a protected backend, the iframe receives an automatic one-launch session. The authenticated top bar includes **Lock** to revoke the session.

| Refined mobile studio | Tela media library |
|---|---|
| ![Running studio](docs/preview-mobile.png) | ![Tela media library](docs/preview-library-picker.png) |

![Aligned precision and runtime menu](docs/preview-precision-menu.png)

![Portrait sampling controls in Parameters](docs/preview-sampling-mobile.png)

![Ideogram 4.6 LoRA controls in Parameters](docs/preview-ideogram-lora.png)

> All UI screenshots in this repository were captured from the running app. The raw Seppia/Tela inspiration captures used during design remain local and are not committed.

## Warm GPU mode — Ideogram 4.6

CompacTela keeps one internal Tela HTTP worker alive for repeated Ideogram renders with the same engine profile.

```text
tela serve --listen 127.0.0.1:<ephemeral>
  --checkpoint <Ideogram DiT> --one-shot off
  --lora <adapter:strength:fold|branch>   # when selected
  --vram-budget <budget>gb --ram-budget <budget>gb
  --spill-dir <local NVMe> --allow-local-paths
```

- **Resident DiT:** `--one-shot off` is explicit. One-shot mode destroys model residency before text encoding and after decode; CompacTela does not use it for warm jobs. The persistent process keeps the engine and DiT weights loaded/recoverable across requests. Tela may heap-park the DiT into host memory while the encoder needs VRAM, then restores it from that warm host copy instead of reloading from disk.
- **Parkable / streaming text encoder:** the Qwen3-VL encoder is not pinned permanently alongside the DiT. Tela’s memory planner uses its non-one-shot cache policy: it may retain encoder weights on host, stream layers from RAM/spill, or release encoder VRAM after each encode. This is the preferred trade on a 15 GB T4 where the ~9 GB INT8 DiT and the INT8 encoder cannot both be fully resident at once. The UI reports `TE retained · tier` or `TE released after encode` directly from Tela’s `/health` residency data.
- **No process churn:** subsequent compatible requests reuse the same PID/port. The first request/cold process start pays model load; later renders skip the engine startup and report a lower warm render time.
- **Progress honesty:** warm Ideogram renders display verified process/request states only—server start, request accepted and running, native finalisation if emitted, then completed or failed. The synchronous `/v1/images/*` endpoint in Tela v0.5.25 discards its internal per-step callback, so no per-step or encode/decode percentage is fabricated. Elapsed time remains real throughout.
- **Profile boundaries:** checkpoint, quantization family, adapter path/strength/placement, and VRAM/RAM budgets define the warm profile. Changing any of them stops the old process and starts one with the new profile. Changing prompt, seed, steps, CFG, size or reference images stays on the same process.
- **Park VRAM / Stop warm:** **Park VRAM** calls Tela `POST /free`, reclaiming VRAM on demand while keeping the process and parked weights alive for restore. **Stop warm** releases the persistent process completely. Closing CompacTela also stops it.
- **Scope / fallback:** warm mode currently serves Ideogram 4.6 T2I, Edit and Inpaint through `/v1/images/generations` and `/v1/images/edits`. H3 video, H3 Image and upscalers retain their tested CLI runner. Disable **Warm GPU for Ideogram 4.6** in Connect to use the CLI path for every mode.
- **Demo honesty:** Preview Fixture mode displays a labelled `PREVIEW` warm status only; it never starts Tela. The screenshots below were captured against the real backend using a fake persistent Tela server implementing Tela v0.5.25’s HTTP/residency contract.

| Warm engine ready | VRAM parked |
|---|---|
| ![Warm engine ready](docs/preview-warm-ready.png) | ![Warm engine parked](docs/preview-warm-parked.png) |

![Warm engine status on mobile](docs/preview-warm-mobile.png)

## Password protection and tunnel exposure

CompacTela’s password gate protects **public-tunnel exposure** and is enforced by the Express backend, before static files or API routes. It is not a client-side overlay. The native Colab iframe already runs inside the user’s Google-authenticated notebook session, so `colab_proxy=True` with no public tunnel starts the WebUI **without an app password**. The password is required only when `cloudflare_tunnel=True`.

```text
Unauthenticated browser → GET / → 302 /auth → minimal HTML/CSS/JS form
Unauthenticated API/assets/SSE → 401 {"error":"Authentication required."}
Correct POST /api/auth/login → opaque session cookie → GET / serves React app
```

![CompacTela password gate](docs/preview-auth-login.png)

- **Only public routes in tunnel mode:** `/auth`, `/auth.css`, `/auth.js`, `/favicon.svg`, `/api/auth/status`, `/api/auth/login`, plus `/colab-enter/:key` only when both a public tunnel and the Colab iframe share one protected backend. The lock page loads no React chunk and has no application data; strict CSP (`default-src 'none'`), `no-store`, `noindex`, `no-referrer` and frame denial are applied.
- **Password handling:** the launch cell accepts `webui_password` and uses it only when `cloudflare_tunnel=True`. If blank it reads Colab Secret `COMPAC_WEBUI_PASSWORD`, otherwise generates a strong random password and displays it in that cell’s output. It hashes the password with salted scrypt and passes only the verifier to the Node process. The temporary working copy is deleted after hashing and plaintext is never placed in child-process environment or logs. **A value typed into a Colab form parameter is still stored/displayed by Colab as part of the notebook**; use the Colab Secret or blank auto-generated option if you do not want plaintext saved there. Direct backend use may set `COMPAC_AUTH_PASSWORD` (hashed in memory then removed from `process.env`) or `COMPAC_AUTH_PASSWORD_HASH`.
- **Sessions:** 256-bit random tokens stored server-side only as SHA-256 digests; browser cookie `compac_session` is `HttpOnly`, `SameSite=Strict`, path-scoped, and `Secure` behind HTTPS/Cloudflare. In tunnel mode with `colab_proxy` also enabled, the launch sets `COMPAC_IFRAME_COOKIES=1`: the cookie is then `SameSite=None; Secure; Partitioned` (CHIPS), restricted to the top-level site partition. The iframe opens `/colab-enter/<one-launch random key>`, trades it for an ordinary opaque session cookie and redirects to `/`, so the Colab iframe needs no password prompt. The key is generated in kernel memory per launch, compared in constant time, never logged or written to config, and removed from the backend environment before children spawn. Someone who does not have the key still needs the tunnel password; a wrong key returns `404`. Default lifetime is 12 hours (`COMPAC_AUTH_TTL_HOURS`), in-memory only: logout, expiry or backend restart invalidates sessions. The top bar **Lock** button revokes the token.
- **Brute-force protection:** five failed attempts per client key within 15 minutes trigger a temporary `429` lock with `Retry-After`; successful login clears failures. Login responses are generic.
- **Runtime environment cleanup:** the verifier/password environment is deleted before Tela, cloudflared or other child processes can inherit it. It is never written to CompacTela’s config or jobs files.
- **Tunnel toggles:** the notebook launch cell exposes independent `cloudflare_tunnel` and `colab_proxy` booleans. Both on starts both; only one on starts only that path; both off stops any prior launch and starts neither server nor tunnel. With Cloudflare enabled the card warns that the URL is publicly reachable and tunnel visitors see `/auth`. Colab-only mode starts **no app password gate** because only the Google-authenticated notebook iframe can reach the runtime service; it uses Google’s official `serve_kernel_port_as_iframe` helper to embed the studio **inside the launch cell’s output** on port `8792` and does not start `cloudflared`. The newer port avoids a cached negative mapping from earlier failed attempts on `8787`. Colab’s proxy forwards to the runtime interface, so enabling `colab_proxy` binds CompacTela to `0.0.0.0:$PORT` inside the VM; without it the backend binds loopback `127.0.0.1:$PORT` only.
- **Cloudflare readiness:** a quick-tunnel hostname is shown only after `cloudflared` stays alive and the Colab runtime can resolve the hostname and fetch the public `/auth` lock page over HTTPS. Failed attempts are discarded and retried with a fresh hostname.
- **Not a guarantee against host compromise:** Google still operates Colab/Drive, Cloudflare still carries any traffic sent through its tunnel, and a weak user-chosen password can be guessed. The gate protects access to the WebUI through the tunnel; it cannot protect a host that the operator does not control.

Validate with a protected demo instance:

```bash
COMPAC_AUTH_PASSWORD="your-local-test-password" PORT=8798 npm start
```

## Capabilities

### Motion — MiniMax-H3

| Mode | Tela invocation | Notes |
|---|---|---|
| **Reference to Video** | Ref2VA checkpoint + `--ref` | Primary mode. Up to four visual slots in the UI; files can be uploaded, dragged in, or picked from Tela's media library. Prompt tags `<Picture 1..4>` bind identity, wardrobe and place. |
| **Text to Video** | FL2VA checkpoint, prompt only, `--audio generate` | Native stereo audio is generated jointly with video. |
| **First Frame to Video** | FL2VA + `--first-frame` | Pin the opening still. |
| **First & Last Frame** | FL2VA + `--first-frame --last-frame` | Both endpoints must be uploaded or selected from the library. |
| **Continue a Clip** | H3 + `--extend <upload>` | Continue a clip from its tail with generated sound. |

Video controls: 24 fps H3 cadence, standard durations and valid frame grid, size presets (480p `864×480`, 768p `1344×768`, tall and square), sampler, steps, CFG, video/audio flow shifts, seed, native audio toggle, optional LoRA and placement (`branch`/`fold`).

### Stills

| Mode | Engine | Highlights |
|---|---|---|
| **H3 Image · Text to Image** | MiniMax-H3-Image | Dedicated image DiT and auto-selected image VAE. |
| **H3 Image · Edit** | MiniMax-H3-Image | Multi-reference composition/editing, up to four tray slots. |
| **Ideogram 4.6 · Text to Image** | Ideogram 4.6 dev | Typography-led generation; steps, CFG, seed, LoRA adapter + strength + fold/branch. |
| **Ideogram 4.6 · Edit** | Ideogram 4.6 dev | Snapback toggle locks untouched pixels and composition; LoRA styles supported. |
| **Ideogram 4.6 · Inpaint** | Ideogram 4.6 dev | Canvas + mask picker, invert, feather, denoise strength, LoRA styles. |

### Finishing

- **Upscale** with RelayVSR 2×, RelayVSR 4×, SeedVR2 3B or SeedVR2 7B Sharp. Drop an image or clip, or pick existing media from Tela's input/output library. Tela preserves original audio and frame rate.

### Studio features

- **Responsive workspace:** left sessions/telemetry rail, central output stage and composer, right parameters rail on wide displays. Parameters and navigation become drawers on smaller screens.
- **Output stage:** idle editorial state, animated live-render HUD, decoded video/image with actions to download, reuse settings, view logs or delete, plus render telemetry strip.
- **Telemetry HUD:** real GPU utilisation, VRAM, host RAM, power, temperature and CPU thread count via `nvidia-smi` when available. The sparkline shows measured history, not a canned curve.
- **Sessions:** active, queued, failed, cancelled and completed renders persist in history with status, mode and elapsed time.
- **Library:** filterable gallery of all artifacts with output posters/video preview and reuse settings.
- **Recipes:** eight art-directed briefs including the validated four-reference house walkthrough and five-look studio transformation.
- **Logs drawer:** exact Tela argv preview plus captured stdout/stderr, line-numbered with semantic colouring.
- **Connect dialog:** probe Tela, choose model root, media folders and spill directory without editing files.

## Quick start

Requirements: **Node.js 20+** and npm. Real generation also requires a Tela binary and compatible weights.

```bash
npm install
npm run build
npm start
# → http://127.0.0.1:8787
```

### Preview without a GPU or Tela binary

```bash
npm run preview:demo
# → http://127.0.0.1:8787
```

Preview Fixture mode is intentionally explicit: the top bar shows **PREVIEW FIXTURE**, the HUD says its values are sample data, and every fixture job is simulated. No executable is launched. The house/fashion contact-sheet posters come from our real T4 validation runs; other posters are original SVG illustrations. Launch a simulated job with **Render motion** to inspect live progress, the HUD graph and animated status.

### Development

```bash
npm run dev
# Vite UI with HMR → http://127.0.0.1:5173
# API + SSE           → http://127.0.0.1:8787
```

## Connecting Tela

Open **Connect** in the top bar. Values persist in `.compac-tela/config.json`, which is gitignored.

| Field | Default | What it does |
|---|---|---|
| **Tela executable** | `TELA_BIN` or `tela` | Name on PATH or absolute executable path. |
| **Model root** | `TELA_MODELS` or `~/.tela/models` | Recursively scanned for compatible checkpoints, text encoders, LoRAs and upscalers. |
| **Input media library** | `TELA_INPUT`, or `/content/tela/input` on Colab when `/content/tela` exists | Existing images/videos offered by **Choose from Tela library → Inputs**. Files are referenced in place. |
| **Output library** | `TELA_OUTPUT`, or `/content/tela/output` on Colab when `/content/tela` exists | Destination for new renders and source for **Outputs** in the library picker. |
| **Spill directory** | `.compac-tela/spill` | Tela's NVMe/O_DIRECT spill shards. Put this on fast local disk, never on a network mount or RAM disk. |

On this Windows review machine Tela is unavailable, so Connect reports **ENGINE OFFLINE** and explains why. On Linux the same probe runs `tela version`; a reachable binary shows its version and the Discovered model ticket updates after saving or pressing **Refresh discovered models**.

The configurable input/output paths matter because Tela distributions and Colab notebooks differ. CompacTela defaults to the common `/content/tela/input` and `/content/tela/output` layout when `/content/tela` exists, but you can point either at your actual directories. The picker lists PNG, JPEG, WebP, GIF, MP4, MOV and WebM files (up to three levels deep). Previewing selected library assets is served through `/api/library/file` with a path-escape check. Files are never copied into the upload store.

## T4 tuning carried into the UI

The defaults come from measured runs on a standard Colab Tesla T4 with 15,360 MiB VRAM and 12 GiB host RAM — not from desktop extrapolation.

### Memory profiles

| Preset | VRAM ceiling | Host RAM ceiling | When to use |
|---|---:|---:|---|
| **T4 · Safe** | 14 GB | 8 GB | Default. Recommended for a strict ~10 GiB usable-RAM envelope. Earlier INT8 768p runs peaked ~7.56 GiB RSS at this setting. |
| **T4 · Max** | 14 GB | 9 GB | Highest measured utilization: completed a 15.083 s, four-reference, 1344×768 INT8 video. Peak VRAM **13.06 GiB**; process RSS **10.48 GiB**; host used ~11 GiB of 12 GiB. Thin but successful on the actual T4. |
| **Balanced** | 13 GB | 8 GB | Shared display or another CUDA process needing extra VRAM headroom. |
| **Auto** | planner | planner | Tela sizes both pools from actual free memory. |

The UI shows the measured headroom warning beside these controls. Requesting 14 GB yields Tela's 13,374 MiB usable planning budget after its CUDA-context and safety reserves. Do not request all 15 GB while the desktop/compositor is using the GPU.

### Long clips: 768p, four references, 15 seconds

Auto windowing turns on above 192 frames. For 362 frames at 24 fps (15.083 s), the validated plan is:

- `--window-frames 192 --window-overlap 22 --window-blend warmup:4:5 --window-rope local`
- Two windows. Warm-up steps are sequential; the last two are joint MultiDiffusion polish.
- Spark sparse attention stays at default top-k 20% with two dense warm-up steps. Keep it there for fidelity.
- Leave DiT precision, text precision, VAE decode and QKV chunk on **Auto** unless benchmarking. Tela selected 4096-row QKV chunking, one head group, 23/50 resident blocks and 27 streamed blocks for the long INT8 run.
- Six Euler steps, CFG 1.0, shifts 12/3, seed 42, native audio enabled.

In our T4 validation, the full 15-second run completed in **55 minutes wall time**: DiT 2,757 s, encode 180 s, decode 243 s, other 65 s. That is a long job; leaving the browser is fine because the backend process owns the render. This is a measured high-utilization configuration, not a claim of the global mathematical optimum.

### Checkpoint compatibility

- Olivia Rossi Sulphur3 **INT8-ConvRot** (`int8_tensorwise`, ConvRot-256) loads in Tela and ran successfully at 480p, 768p and 15 s.
- Tela-native **W4A8** checkpoints are supported and faster on T4.
- Third-party ComfyUI `asym_w4a8_int8` files are a different packing/scaling format. Tela v0.5.25 cannot load them; pick native W4A8 or INT8 in the model selector.

## Reference images vs existing media

CompacTela offers two paths for every image/video slot:

1. **Upload / drop** — the browser sends the file to `/api/uploads`; it is stored under `.compac-tela/uploads` and referenced by absolute path in the Tela command.
2. **Choose from Tela library** — opens the new media picker with **Inputs** and **Outputs** tabs, folder path, search, rescan, thumbnails and file sizes. Choosing an item fills the open slot/tray directly from its original path. No duplicate file is written.

The picker is available from the reference tray header and from each single plate (first frame, last frame, source clip, upscale input, canvas, mask). `Rescan` refreshes after you add files or finish renders. The README's preview fixture supplies sample entries; in real mode paths come from your configured folders.

## Architecture

```text
src/
  App.tsx                  state, SSE client, job submission, library picker orchestration
  components/
    Topbar / Sidebar        brand, navigation, sessions, real-history HUD sparkline
    ModePicker / Stage      mode deck, idle art, live run HUD, result viewer, failure state
    Composer                references, plates, prompts, Tela-library trigger, render button
    Inspector               model/output/sampling/memory/engine controls
    SelectMenu.tsx          custom accessible portalled listbox
    GalleryModal.tsx        existing Tela input/output media picker
    Views / Overlays        Library, Recipes, Connect, Logs, toasts
  data/studio.ts            mode defaults, memory presets, duration/size presets, recipes
  lib/                      typed fetch/upload client and formatting helpers
  styles.css                base layout, sidebar, stage, motion and empty-state art
  components.css            composer and inspector surfaces
  surfaces.css              archive, recipes, dialogs and base responsive rules
  refine.css                review fixes: sans typography, selects, 2×2 grid, picker, portrait
shared/modes.json           single registry used by both React and Express
server/
  index.mjs                 API, SSE, uploads, media library scanner, queue, telemetry
  engine.mjs                pure argv builder + validation
  warm.mjs                  persistent Tela serve supervisor, HTTP image requests, /free
  auth.mjs                  scrypt verifier, opaque sessions, cookies, rate limiting
public/auth.*               standalone locked page (no React/API dependency)
  demo.mjs                  explicit preview fixture only when COMPAC_DEMO=1
public/showcase/            labelled fixture posters / SVG illustrations
tests/engine.test.mjs       Node test suite
scripts/ui-smoke.mjs        Playwright-core system-Chrome visual/behaviour checks
docs/                       preview screenshots referenced by this README
```

### API surface

| Route | Purpose |
|---|---|
| `GET /api/health` | Engine probe, version, configured folders, app metadata. |
| `GET /api/models` | Classified model catalog (H3 Ref2VA/FL2VA, H3 Image, Ideogram, encoders, LoRAs, upscalers). |
| `GET /api/library` | Read-only input/output media listings with names, paths, thumbnails URLs and sizes. |
| `GET /api/library/file?scope=input\|output&name=…` | Safely streams a listed existing media file. |
| `POST /api/uploads` | Validated multipart upload (250 MB limit; image/video/audio extensions). |
| `GET /api/uploads/:name` | Preview uploaded media. |
| `GET\|POST /api/jobs` | List or create render jobs. Jobs queue one at a time against the single GPU. |
| `POST /api/jobs/:id/cancel` | Stop a queued/running Tela child; cleans partial output. |
| `DELETE /api/jobs/:id` | Remove a finished/failed record. |
| `GET /api/outputs/:name` | Serve completed MP4/PNG from the configured output folder. |
| `PUT /api/config` | Persist executable/model/input/output/spill paths and re-probe Tela. |
| `GET /api/telemetry` | Current real hardware reading plus history buffer. |
| `GET /api/events` | SSE stream of jobs, log lines, progress, telemetry and health. |

Tela is spawned without a shell from an argv array, so metacharacters in prompts never become commands. Output is stripped of ANSI escapes and captured into the Logs drawer. Real jobs parse `[tela:perf]` and `window_step` lines when emitted; elapsed time is always live. Telemetry is sampled every second. In demo mode none of these processes are launched.

## Validation

```bash
npm run build          # strict TypeScript + production Vite bundle
npm test               # 30/30 engine, LoRA, event-driven progress, warm + auth-security tests
node scripts/ui-smoke.mjs   # requires demo server + system Chrome
```

The final automated browser pass at 1920×1080 and 390×844 confirmed:

- **0** native `<select>` elements; custom listbox opens, lists themed options, closes with Escape, radius 0.
- Precision & runtime controls at x offsets 1591/1745 and two y rows — actual **2 × 2** geometry.
- HUD sparkline path changes across telemetry samples and its accessible label contains those measured percentages.
- Tela library opens with 4 sample inputs and 4 outputs; selecting one fills the reference tray.
- Empty stage film perforations, orbit rings, crosshairs and corner brackets all compute to `display:none`.
- Header 56 px desktop / 52 px phone; sessions have a 1 px bottom rule.
- Display and heading fonts resolve to Manrope / Manrope Variable (no Instrument Serif); the tagline hint is upright (`font-style: normal`). Technical HUD/mono labels intentionally use JetBrains Mono.
- Portrait live output shows exactly two non-overlapping lines (`12 px` boxes, `flex-shrink: 0`) inside a readable bordered terminal; Sampler and New seed are both 39 px tall on the same baseline; Stop is 4 px from the frame’s right and bottom edges.
- Favicon bytes match the supplied `compact.svg`; the ICO is generated from the same geometry.
- Mobile Studio, Parameters drawer, sidebar, Library and Recipes all have `scrollWidth === 390`; no horizontal overflow.
- **0 browser console errors**.

Real non-demo backend was also tested separately: offline health, empty catalog and explicit 503 rejection work; with injected temporary folders `/api/library` listed existing PNG/JPG, served them over HTTP 200 and rejected `../` traversal with 403.

The non-demo job runner was exercised end-to-end with a local fake Tela executable that emits the real v0.5.25 windowed log format and writes genuine PNG/MP4 samples. Three queued jobs produced: monotonic progress through `Loading weights → Weights loaded · sampling → step 1..6 across windows 1/2 and 2/2 → Joint polish → Decoding → Finalising at 98% → Render complete at 100%`; final status `completed`; stable `elapsedMs` after exit; `activeJobId: null`; browser `<video>` readyState 4 with duration 5.167 s for MP4; decoded PNG natural dimensions 1920×1080; `Library 03`; zero equalizers on completed sessions. Legacy persisted `running + done` records were also recovered to `completed`, while interrupted queued records became `failed`.

## Notes and limitations

- Actual new-UI inference is wired to the tested argv contract but was not run on this Windows host because the upstream binary is Linux-only. Use Linux/WSL/Colab for real generation.
- Preview Fixture mode is purely illustrative. Nothing produced while `COMPAC_DEMO=1` is a real model render.
- Tela currently runs one GPU job per CompacTela process. Multiple browser tabs share that local queue.
- Some advanced Tela features (storyboards, RefMods, video-to-video controls, dubbing, spectral tracing) are intentionally not exposed yet; the mode registry and builder are structured for adding them.
- Tela is BUSL-1.1 licensed by its authors. CompacTela is independent and not affiliated with Tela or Seppia.

## Credits

- Inference and model support: [sfumato-ai/tela](https://github.com/sfumato-ai/tela).
- Visual direction: supplied Seppia chat UI, Seppia demo GIF, Tela HUD GIFs and Tela banner. No raw inspiration assets are redistributed in this repository.
- Bundled fonts: Manrope Variable and JetBrains Mono Variable via Fontsource.
