---
name: vram-6gb-orchestrator
description: Enforce strict sequential GPU execution and mandatory CUDA cache eviction for 6GB VRAM laptops (ASUS ROG Strix G16 G614JU - RTX 4050).
---

# 6GB VRAM Sequential Orchestration Rules

1. **Zero Simultaneous Models**: NEVER keep `python-audio-separator`, `faster-whisper`, `WhisperX (wav2vec2)`, and an optional local Ollama 7B/8B LLM resident on CUDA at the same time.
2. **Mandatory Eviction Between Stages**: Wrap every GPU stage in `asr-engine/vram_guard.py`'s `sequential_vram_stage()` or explicitly execute:
   ```python
   del model
   gc.collect()
   torch.cuda.empty_cache()
   torch.cuda.ipc_collect()
   ```
3. **Safe Quantization**: Always run `faster-whisper` `large-v3` with `compute_type="int8_float16"` (~2.5GB VRAM). Do NOT default to `float16` (~4.9GB VRAM) on 6GB cards.
4. **Chunked Vocal Separation**: When separating background music via `python-audio-separator`, always pass `chunk_duration=180` so long videos never trigger CUDA Out-of-Memory.
5. **Operational Ceiling**: Keep single-stage peak VRAM strictly under **4.5 GB** to leave safe headroom for Windows DWM and CUDA context.
