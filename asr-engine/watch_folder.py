#!/usr/bin/env python3
"""
Watch Folder Orchestrator for ASUS ROG Strix G16 (G614JU).
Monitors `input/` for new video files, executes `asr-engine/pipeline.py` sequentially,
places captions into `motion-studio/public/captions.json` for 15-second QA review,
and optionally invokes `motion-studio/render-nvenc.mjs` into `output/`.
"""

from __future__ import annotations

import argparse
import logging
import subprocess
import sys
import time
from pathlib import Path

from watchdog.events import FileSystemEventHandler
from watchdog.observers import Observer

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [WATCHER] %(message)s",
)
logger = logging.getLogger("asr_engine.watch_folder")

VIDEO_EXTENSIONS = {".mp4", ".mov", ".mkv", ".webm", ".m4v"}


class VideoDropHandler(FileSystemEventHandler):
    def __init__(
        self,
        repo_root: Path,
        output_dir: Path,
        auto_render: bool = False,
        separate_vocals: bool = False,
        concurrency: int = 2,
    ) -> None:
        self.repo_root = repo_root
        self.output_dir = output_dir
        self.auto_render = auto_render
        self.separate_vocals = separate_vocals
        self.concurrency = concurrency
        self._processed: set[Path] = set()

    def on_created(self, event) -> None:  # type: ignore[override]
        if event.is_directory:
            return
        file_path = Path(event.src_path)
        if file_path.suffix.lower() not in VIDEO_EXTENSIONS:
            return
        if file_path in self._processed:
            return

        # Wait briefly until OS finishes writing the file
        time.sleep(1.5)
        self._processed.add(file_path)
        self.process_video(file_path)

    def process_video(self, video_path: Path) -> None:
        captions_out = self.repo_root / "motion-studio" / "public" / f"{video_path.stem}.captions.json"
        captions_out.parent.mkdir(parents=True, exist_ok=True)

        asr_cmd = [
            sys.executable,
            str(self.repo_root / "asr-engine" / "pipeline.py"),
            "--input",
            str(video_path),
            "--output",
            str(captions_out),
        ]
        if self.separate_vocals:
            asr_cmd.append("--separate-vocals")

        logger.info("Starting local Persian ASR for %s", video_path.name)
        subprocess.run(asr_cmd, check=True)
        logger.info("ASR complete -> %s (ready for 15s QA review in http://localhost:3000)", captions_out)

        if self.auto_render:
            final_mp4 = self.output_dir / f"{video_path.stem}.kinetic.mp4"
            render_cmd = [
                "node",
                str(self.repo_root / "motion-studio" / "render-nvenc.mjs"),
                "--video",
                str(video_path),
                "--captions",
                str(captions_out),
                "--output",
                str(final_mp4),
                "--concurrency",
                str(self.concurrency),
            ]
            logger.info("Rendering kinetic video with NVENC -> %s", final_mp4.name)
            subprocess.run(render_cmd, check=True)
            logger.info("Render complete -> %s", final_mp4)


def main() -> None:
    parser = argparse.ArgumentParser(description="Watch input/ folder for local Persian kinetic captioning.")
    parser.add_argument("--input-dir", default="input", help="Folder to watch for incoming videos")
    parser.add_argument("--output-dir", default="output", help="Folder for rendered MP4 outputs")
    parser.add_argument("--auto-render", action="store_true", help="Render immediately after ASR without waiting for QA")
    parser.add_argument("--separate-vocals", action="store_true", help="Enable chunked vocal separation")
    parser.add_argument("--concurrency", type=int, default=2, help="Remotion Chromium concurrency (2-3 on 16GB RAM)")
    args = parser.parse_args()

    repo_root = Path(__file__).resolve().parent.parent
    in_dir = (repo_root / args.input_dir).resolve()
    out_dir = (repo_root / args.output_dir).resolve()
    in_dir.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)

    handler = VideoDropHandler(
        repo_root=repo_root,
        output_dir=out_dir,
        auto_render=args.auto_render,
        separate_vocals=args.separate_vocals,
        concurrency=args.concurrency,
    )

    observer = Observer()
    observer.schedule(handler, str(in_dir), recursive=False)
    observer.start()
    logger.info("Watching %s -> outputs in %s (Ctrl+C to stop)", in_dir, out_dir)

    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        observer.stop()
    observer.join()


if __name__ == "__main__":
    main()
