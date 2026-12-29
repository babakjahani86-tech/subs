import { Config } from '@remotion/cli/config';

/**
 * ASUS ROG Strix G16 (G614JU) 16GB RAM + RTX 4050 6GB Render Profile
 * - Caps Chromium concurrency to 2 to prevent RAM exhaustion on 16GB systems.
 * - Uses ANGLE hardware acceleration for Chromium frames.
 * - Uses JPEG frame pipeline for faster disk/memory throughput.
 */
Config.setConcurrency(2);
Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(92);
Config.setCodec('h264');
Config.setChromiumOpenGlRenderer('angle');
Config.setOverwriteOutput(true);
