# CompacTela

CompacTela will become the web interface for Tela. This is a temporary
README; no WebUI source code has been added yet.

## Prebuilt Tela for Colab T4

The initial release distributes a Linux x86_64 build of **Tela v0.5.25** for
the **Tesla T4 (`sm_75`)** on **CUDA 13.0**:

[Tela v0.5.25 — sm_75 T4 build](https://github.com/GodL-x-SouL/CompacTela/releases/tag/tela-build-v0.5.25-sm75-cu130)

| File | SHA-256 |
|---|---|
| `tela-v0.5.25-sm75-cu130-linux-x86_64.tar.gz` | `2c58d6c4a55d79de9175aa4edf1106685d62471228b965945aa4e6d26972d9be` |
| `tela-v0.5.25-sm75-cu130-linux-x86_64.tar.zst` | `8f14083451df1f13a7744796ccc630eecc0e8a4a8acc82e5f49d220a1a5f0437` |

The archives contain `tela-dist/bin/tela`, Tela's runtime assets and presets,
headers, build provenance, and build/doctor logs. They were built from upstream
Tela commit `864dd152aafde587110d46b01aa614e7b7d041ae` with CUDA 13.0,
g++ 13.3, CMake 3.31.10, and Ninja. The executable targets `sm_75` only and
expects the CUDA 13 runtime libraries already present on the Colab T4 image.

### Download in Colab

```bash
wget -q https://github.com/GodL-x-SouL/CompacTela/releases/download/tela-build-v0.5.25-sm75-cu130/tela-v0.5.25-sm75-cu130-linux-x86_64.tar.gz
tar -xzf tela-v0.5.25-sm75-cu130-linux-x86_64.tar.gz
chmod +x tela-dist/bin/tela
TELA_MODELS=/content/tela-models tela-dist/bin/tela doctor
```

For `.tar.zst`, install `zstd` and extract with `tar --zstd -xf`.

_This README is a placeholder and will be replaced when WebUI development begins._
