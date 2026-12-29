#!/usr/bin/env bash
# Preflight hardware & environment check (Linux / WSL2) for Local Persian Kinetic Subtitle Pipeline.

set -u

echo "=== Kinetic Persian Studio · Local Environment Preflight ==="

check_item() {
  local name="$1"
  local status="$2"
  local detail="$3"
  if [ "$status" -eq 0 ]; then
    printf "[OK]   %-28s %s\n" "$name" "$detail"
  else
    printf "[FAIL] %-28s %s\n" "$name" "$detail"
  fi
}

# 1. GPU
if command -v nvidia-smi >/dev/null 2>&1; then
  gpu_info=$(nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader 2>/dev/null | head -n1)
  check_item "NVIDIA GPU" 0 "$gpu_info"
else
  check_item "NVIDIA GPU" 1 "nvidia-smi not found (CPU-only environment)"
fi

# 2. CUDA
if command -v nvcc >/dev/null 2>&1; then
  cuda_ver=$(nvcc --version | grep release | xargs)
  check_item "CUDA Toolkit" 0 "$cuda_ver"
else
  check_item "CUDA Toolkit" 1 "nvcc not found (target CUDA 12.8)"
fi

# 3. FFmpeg + NVENC + libass
if command -v ffmpeg >/dev/null 2>&1; then
  if ffmpeg -hide_banner -encoders 2>/dev/null | grep -q h264_nvenc; then
    check_item "FFmpeg h264_nvenc" 0 "Hardware encoder available"
  else
    check_item "FFmpeg h264_nvenc" 1 "h264_nvenc unavailable (libx264 software fallback will be used)"
  fi
  if ffmpeg -hide_banner -filters 2>/dev/null | grep -q " subtitles "; then
    check_item "FFmpeg libass" 0 "HarfBuzz RTL subtitle filter available"
  else
    check_item "FFmpeg libass" 1 "subtitles/ass filter missing"
  fi
else
  check_item "FFmpeg" 1 "ffmpeg not found on PATH"
fi

# 4. Python asr-engine (core ASR + CUDA check; hazm optional)
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"
VENV_PY="$ROOT_DIR/asr-engine/.venv/bin/python"
if [ -x "$VENV_PY" ]; then
  py_detail=$("$VENV_PY" -c "import importlib.util, sys, torch, faster_whisper, whisperx; hazm = importlib.util.find_spec('hazm') is not None; ok = torch.cuda.is_available(); print(f'torch={torch.__version__} CUDA={ok} hazm={hazm}'); sys.exit(0 if ok else 2)" 2>/dev/null)
  py_rc=$?
  if [ "$py_rc" -eq 2 ]; then
    check_item "asr-engine (.venv + CUDA)" 1 "${py_detail} [CPU-only torch detected]"
  else
    check_item "asr-engine (.venv + CUDA)" "$py_rc" "${py_detail:-Missing core ASR packages in venv}"
  fi
else
  check_item "asr-engine (.venv + CUDA)" 1 "Create via: cd asr-engine && uv venv --python 3.11"
fi

# 5. Remotion motion-studio
if [ -x "$ROOT_DIR/motion-studio/node_modules/.bin/remotion" ]; then
  check_item "motion-studio (Remotion)" 0 "Installed"
else
  check_item "motion-studio (Remotion)" 1 "Install via: cd motion-studio && pnpm install"
fi
