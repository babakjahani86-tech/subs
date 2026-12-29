"""
Strict sequential VRAM lifecycle guard for 6GB GPUs (RTX 4050 Mobile / G614JU).
Ensures Whisper, wav2vec2 Alignment, Vocal Separation, and optional Local LLM
never coexist in GPU memory simultaneously.
"""

from __future__ import annotations

import gc
import logging
from contextlib import contextmanager
from typing import Iterator

logger = logging.getLogger("asr_engine.vram_guard")


def get_vram_stats_mb() -> dict[str, float]:
    """Returns current allocated and reserved CUDA VRAM in MB (0 if CPU-only)."""
    try:
        import torch  # type: ignore

        if not torch.cuda.is_available():
            return {"allocated_mb": 0.0, "reserved_mb": 0.0, "total_mb": 0.0}
        props = torch.cuda.get_device_properties(0)
        return {
            "allocated_mb": round(torch.cuda.memory_allocated(0) / (1024 * 1024), 1),
            "reserved_mb": round(torch.cuda.memory_reserved(0) / (1024 * 1024), 1),
            "total_mb": round(props.total_memory / (1024 * 1024), 1),
        }
    except Exception:
        return {"allocated_mb": 0.0, "reserved_mb": 0.0, "total_mb": 0.0}


def flush_vram(stage_name: str = "") -> dict[str, float]:
    """
    Evicts dead tensors, forces Python GC, clears PyTorch CUDA caching allocator,
    and collects inter-process CUDA handles.
    """
    gc.collect()
    try:
        import torch  # type: ignore

        if torch.cuda.is_available():
            torch.cuda.synchronize()
            torch.cuda.empty_cache()
            if hasattr(torch.cuda, "ipc_collect"):
                torch.cuda.ipc_collect()
    except Exception:
        pass

    stats = get_vram_stats_mb()
    if stage_name:
        logger.info(
            "[VRAM Flush] After '%s' -> allocated=%.1fMB reserved=%.1fMB / total=%.1fMB",
            stage_name,
            stats["allocated_mb"],
            stats["reserved_mb"],
            stats["total_mb"],
        )
    return stats


@contextmanager
def sequential_vram_stage(stage_name: str) -> Iterator[None]:
    """Context manager guaranteeing VRAM cleanup when exiting a GPU pipeline stage."""
    before = get_vram_stats_mb()
    logger.info(
        "[Stage Start] %s (VRAM allocated=%.1fMB / %.1fMB)",
        stage_name,
        before["allocated_mb"],
        before["total_mb"],
    )
    try:
        yield
    finally:
        flush_vram(stage_name)
