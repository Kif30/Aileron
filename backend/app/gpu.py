"""Local GPU / CUDA / VRAM detection with graceful CPU fallback for Ollama AI."""

from __future__ import annotations

import shutil
import subprocess
from typing import Any


def detect_hardware() -> dict[str, Any]:
    """Detect NVIDIA CUDA GPU & VRAM via nvidia-smi without requiring PyTorch."""
    gpu_name = ""
    vram_total_mb = 0
    vram_used_mb = 0
    cuda_available = False

    if shutil.which("nvidia-smi"):
        try:
            proc = subprocess.run(
                ["nvidia-smi", "--query-gpu=name,memory.total,memory.used", "--format=csv,noheader,nounits"],
                capture_output=True,
                text=True,
                timeout=3,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                parts = [p.strip() for p in proc.stdout.strip().splitlines()[0].split(",")]
                if len(parts) >= 3:
                    gpu_name = parts[0]
                    vram_total_mb = int(float(parts[1]))
                    vram_used_mb = int(float(parts[2]))
                    cuda_available = True
        except Exception:
            cuda_available = False

    return {
        "mode": "cuda_gpu" if cuda_available else "cpu_fallback",
        "cuda_available": cuda_available,
        "gpu_name": gpu_name or None,
        "vram_total_mb": vram_total_mb,
        "vram_used_mb": vram_used_mb,
        "note": (
            f"GPU detected ({gpu_name}, {vram_total_mb} MB VRAM). Ollama automatically uses CUDA acceleration."
            if cuda_available
            else "No CUDA GPU detected; local AI inference runs safely on CPU fallback."
        ),
    }
