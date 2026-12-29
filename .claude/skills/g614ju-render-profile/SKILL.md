---
name: g614ju-render-profile
description: Enforce 16GB RAM safe Remotion concurrency and NVIDIA 8th-gen NVENC hardware encoding on ASUS ROG Strix G16 (G614JU).
---

# G614JU Render & Thermal Profile

1. **16GB RAM Chromium Cap**: On 16GB RAM systems, lock Remotion `--concurrency` to **2** (maximum **3** only when all external browsers/IDEs are closed). Higher concurrency spawns too many Chromium renderers and causes severe swap thrashing.
2. **Hardware Encoding (`h264_nvenc` / `hevc_nvenc`)**: Route final H.264/HEVC encoding through RTX 4050's 8th-generation NVIDIA NVENC (`-c:v h264_nvenc -preset p5 -rc vbr -cq 19`) via `motion-studio/render-nvenc.mjs` or server-side FFmpeg.
3. **Frame-Exact Timing**: Always compute frame indices with `Math.round((ms / 1000) * fps)` to prevent gradual subtitle drift on 29.97fps / 59.94fps footage.
4. **Reels/Shorts Safe Zones**: Keep vertical captions centered around 70%–76% vertical height inside 9:16 safe zones so mobile platform UI never overlaps captions.
