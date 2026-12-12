import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function loadFfmpegModule() {
  const p = path.join(root, 'dist-electron', 'electron', 'services', 'ffmpegService.js');
  assert.ok(fs.existsSync(p), 'ffmpegService.js must be built (run build::electron first)');
  return import(pathToFileURL(p).href);
}

const H264_MP4_PROBE = `
Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'https://example.com/video.mp4':
  Metadata:
    major_brand     : isom
  Duration: 00:12:34.56, start: 0.000000, bitrate: 2400 kb/s
  Stream #0:0(und): Video: h264 (High), yuv420p, 1920x1080, 2200 kb/s, 30 fps
  Stream #0:1(und): Audio: aac (LC), 48000 Hz, stereo, 160 kb/s
At least one output file must be specified
`;

const HEVC_MKV_PROBE = `
Input #0, matroska,webm, from 'https://example.com/video.mkv':
  Duration: 00:03:21.00, start: 0.000000, bitrate: 5000 kb/s
  Stream #0:0: Video: hevc (Main 10), yuv420p10le, 3840x2160
  Stream #0:1: Audio: ac3, 48000 Hz, 5.1, 640 kb/s
At least one output file must be specified
`;

test('parseFfmpegProbeOutput extracts container, codecs, and duration', async () => {
  const { parseFfmpegProbeOutput } = await loadFfmpegModule();

  const mp4 = parseFfmpegProbeOutput(H264_MP4_PROBE);
  assert.equal(mp4.videoCodec, 'h264');
  assert.equal(mp4.audioCodec, 'aac');
  assert.equal(mp4.durationSec, 754.56);

  const mkv = parseFfmpegProbeOutput(HEVC_MKV_PROBE);
  assert.equal(mkv.videoCodec, 'hevc');
  assert.equal(mkv.audioCodec, 'ac3');
  assert.equal(mkv.durationSec, 201);
});

test('decidePlayback transcodes only what Chromium cannot play', async () => {
  const { decidePlayback } = await loadFfmpegModule();

  assert.equal(
    decidePlayback({ container: 'mov,mp4', videoCodec: 'h264', audioCodec: 'aac', durationSec: 10 }),
    'direct'
  );
  assert.equal(
    decidePlayback({ container: 'mov,mp4', videoCodec: 'h264', audioCodec: 'mp3', durationSec: 10 }),
    'direct'
  );
  assert.equal(
    decidePlayback({ container: 'matroska,webm', videoCodec: 'hevc', audioCodec: 'ac3', durationSec: 10 }),
    'transcode'
  );
  assert.equal(
    decidePlayback({ container: 'mov,mp4', videoCodec: 'vp9', audioCodec: 'aac', durationSec: 10 }),
    'transcode'
  );
  assert.equal(
    decidePlayback({ container: 'mov,mp4', videoCodec: 'h264', audioCodec: 'ac3', durationSec: 10 }),
    'transcode'
  );
  assert.equal(
    decidePlayback({ container: null, videoCodec: null, audioCodec: null, durationSec: null }),
    'direct',
    'unparseable probes fall back to the direct path'
  );
});
