import { spawn } from 'node:child_process';
import fsp from 'node:fs/promises';
import path from 'node:path';
import type { FfmpegStatus, ToolDownloadProgress } from '../../shared/types';
import { downloadToFile, extractArchive, findBinaryFile, pathExists, runCommand } from './toolDownload';

export interface FfmpegProbe {
  container: string | null;
  videoCodec: string | null;
  audioCodec: string | null;
  durationSec: number | null;
}

export type PlaybackDecision = 'direct' | 'transcode';

/**
 * Parse `ffmpeg -i <input>` stderr output (codec/container inventory).
 * Pure function — unit-tested against captured probe output.
 */
export function parseFfmpegProbeOutput(stderr: string): FfmpegProbe {
  const containerMatch = stderr.match(/Input #\d+, ([^,]+), from/);
  const container = containerMatch ? containerMatch[1].trim().toLowerCase() : null;

  let videoCodec: string | null = null;
  let audioCodec: string | null = null;
  for (const line of stderr.split(/\r?\n/)) {
    if (!videoCodec) {
      const m = line.match(/Stream #\d+:\d+(?:\([^)]+\))?: Video: ([a-z0-9_]+)/i);
      if (m) videoCodec = m[1].toLowerCase();
    }
    if (!audioCodec) {
      const m = line.match(/Stream #\d+:\d+(?:\([^)]+\))?: Audio: ([a-z0-9_]+)/i);
      if (m) audioCodec = m[1].toLowerCase();
    }
  }

  let durationSec: number | null = null;
  const durMatch = stderr.match(/Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/);
  if (durMatch) {
    durationSec =
      Number.parseInt(durMatch[1], 10) * 3600 +
      Number.parseInt(durMatch[2], 10) * 60 +
      Number.parseFloat(durMatch[3]);
  }

  return { container, videoCodec, audioCodec, durationSec };
}

/**
 * Chromium's <video> (via the r34v-media proxy) reliably plays H.264 +
 * AAC/MP3 in MP4. Anything else (HEVC, VP9/AV1-in-MP4, AC-3 audio,
 * MKV/WebM containers) is a transcode candidate; everything else
 * streams directly with the existing sequential-buffer path.
 */
export function decidePlayback(probe: FfmpegProbe): PlaybackDecision {
  if (!probe.videoCodec) return 'direct';
  const videoOk = probe.videoCodec === 'h264';
  const audio = probe.audioCodec ?? '';
  const audioOk = audio === '' || audio === 'aac' || audio === 'mp3';
  return videoOk && audioOk ? 'direct' : 'transcode';
}

interface FfmpegDownloadSource {
  url: string;
  sha256: string | null;
}

/**
 * Optional FFmpeg support. Detection order: app-managed download
 * (standard cache dir), Windows WinGet/Gyan install locations, then
 * system PATH. Managed downloads come from the official BtbN FFmpeg
 * Builds GitHub release (SHA-256 verified against the release asset
 * digest) on Windows/Linux, and Evermeet on macOS.
 */
export class FfmpegService {
  private readonly managedBinPath: string;
  private readonly toolDir: string;
  private readonly onProgress?: (progress: ToolDownloadProgress) => void;
  private statusCache: { at: number; status: FfmpegStatus } | null = null;
  private downloadPromise: Promise<FfmpegStatus> | null = null;

  constructor(
    cacheDir: string,
    opts?: {
      onProgress?: (progress: ToolDownloadProgress) => void;
    }
  ) {
    this.toolDir = path.join(cacheDir, 'ffmpeg');
    const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
    this.managedBinPath = path.join(this.toolDir, 'bin', binName);
    this.onProgress = opts?.onProgress;
  }

  private emit(phase: ToolDownloadProgress['phase'], receivedBytes: number, totalBytes: number | null, message?: string): void {
    this.onProgress?.({ phase, receivedBytes, totalBytes, message });
  }

  private async probeVersionOf(binary: string): Promise<string | null> {
    try {
      const res = await runCommand(binary, ['-version'], { timeoutMs: 8_000 });
      const firstLine = (res.stdout || res.stderr).split(/\r?\n/)[0] || '';
      const match = firstLine.match(/ffmpeg version\s+(\S+)/i);
      return match ? match[1] : firstLine.trim().slice(0, 80) || null;
    } catch {
      return null;
    }
  }

  private async findSystemBinary(): Promise<string | null> {
    // Windows: WinGet-managed Gyan builds may not be on this process's PATH yet.
    if (process.platform === 'win32') {
      const localAppData = process.env.LOCALAPPDATA || '';
      if (localAppData) {
        const packagesDir = path.join(localAppData, 'Microsoft', 'WinGet', 'Packages');
        try {
          const entries = await fsp.readdir(packagesDir, { withFileTypes: true });
          for (const entry of entries) {
            if (!entry.isDirectory() || !/gyan\.ffmpeg/i.test(entry.name)) continue;
            const found = await findBinaryFile(path.join(packagesDir, entry.name), ['ffmpeg.exe']);
            if (found) return found;
          }
        } catch {
          // not a WinGet install — fall through to PATH
        }
      }
    }
    const version = await this.probeVersionOf('ffmpeg');
    return version !== null ? 'ffmpeg' : null;
  }

  async resolveBinary(): Promise<string | null> {
    if (await pathExists(this.managedBinPath)) return this.managedBinPath;
    return this.findSystemBinary();
  }

  async getStatus(force = false): Promise<FfmpegStatus> {
    if (!force && this.statusCache && Date.now() - this.statusCache.at < 30_000) {
      return this.statusCache.status;
    }
    const binary = await this.resolveBinary();
    let status: FfmpegStatus;
    if (!binary) {
      status = { available: false, version: null, source: null, binaryPath: null };
    } else {
      status = {
        available: true,
        version: await this.probeVersionOf(binary),
        source: path.resolve(binary) === path.resolve(this.managedBinPath) ? 'managed' : 'system',
        binaryPath: binary,
      };
    }
    this.statusCache = { at: Date.now(), status };
    return status;
  }

  private async resolveBtbNSource(): Promise<FfmpegDownloadSource> {
    const res = await fetch('https://api.github.com/repos/BtbN/FFmpeg-Builds/releases/tags/latest', {
      signal: AbortSignal.timeout(30_000),
      headers: {
        'User-Agent': 'R34V-Player managed tool downloader',
        Accept: 'application/vnd.github+json',
      },
    });
    if (!res.ok) throw new Error(`GitHub release lookup failed (HTTP ${res.status})`);
    const release = (await res.json()) as {
      assets?: Array<{ name: string; browser_download_url: string; digest?: string | null }>;
    };
    const assets = release.assets || [];

    const candidates: string[] = [];
    if (process.platform === 'win32') {
      candidates.push(
        process.arch === 'arm64'
          ? 'ffmpeg-master-latest-winarm64-gpl.zip'
          : 'ffmpeg-master-latest-win64-gpl.zip'
      );
    } else {
      candidates.push(
        process.arch === 'arm64'
          ? 'ffmpeg-master-latest-linuxarm64-gpl.tar.xz'
          : 'ffmpeg-master-latest-linux64-gpl.tar.xz'
      );
    }

    for (const name of candidates) {
      const asset = assets.find((a) => a.name === name);
      if (asset) {
        const digest = (asset.digest || '').toLowerCase();
        const sha256 = digest.startsWith('sha256:') ? digest.slice('sha256:'.length) : null;
        return { url: asset.browser_download_url, sha256 };
      }
    }
    throw new Error(`No suitable FFmpeg build asset found (${candidates.join(', ')})`);
  }

  private async resolveEvermeetSource(): Promise<FfmpegDownloadSource> {
    const res = await fetch('https://evermeet.cx/ffmpeg/info', {
      signal: AbortSignal.timeout(30_000),
      headers: { 'User-Agent': 'R34V-Player managed tool downloader' },
    });
    if (!res.ok) throw new Error(`Evermeet lookup failed (HTTP ${res.status})`);
    const text = await res.text();
    const urls = [...text.matchAll(/https:\/\/[^"'\s]+\.zip/g)].map((m) => m[0]);
    const url = urls.find((u) => /ffmpeg/i.test(u));
    if (!url) throw new Error('No FFmpeg zip URL found in the Evermeet build index');
    // Evermeet does not publish a stable SHA-256 for the rolling zip
    // alongside the index; the download still happens over HTTPS from
    // the official origin and the binary is self-checked with -version.
    return { url, sha256: null };
  }

  async downloadManaged(): Promise<FfmpegStatus> {
    const current = await this.getStatus();
    if (current.available && current.source === 'managed') return current;
    if (this.downloadPromise) return this.downloadPromise;

    this.downloadPromise = (async () => {
      try {
        const source =
          process.platform === 'darwin' ? await this.resolveEvermeetSource() : await this.resolveBtbNSource();

        const stagingDir = path.join(this.toolDir, 'download');
        await fsp.rm(stagingDir, { recursive: true, force: true });
        await fsp.mkdir(stagingDir, { recursive: true });
        const archiveName = path.basename(new URL(source.url).pathname) || 'ffmpeg-archive';
        const archivePath = path.join(stagingDir, archiveName);
        const extractDir = path.join(stagingDir, 'extracted');

        this.emit('download', 0, null);
        await downloadToFile(source.url, archivePath, {
          expectedSha256: source.sha256,
          onProgress: (received, total) => this.emit('download', received, total),
        });

        this.emit('extract', 0, null);
        await extractArchive(archivePath, extractDir);

        const binName = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
        const found = await findBinaryFile(extractDir, [binName, 'ffmpeg.exe', 'ffmpeg']);
        if (!found) throw new Error('Downloaded FFmpeg archive did not contain an ffmpeg binary');

        const destDir = path.dirname(this.managedBinPath);
        await fsp.mkdir(destDir, { recursive: true });
        await fsp.copyFile(found, this.managedBinPath);
        if (process.platform !== 'win32') {
          await fsp.chmod(this.managedBinPath, 0o755).catch(() => {});
        }

        await fsp.rm(stagingDir, { recursive: true, force: true });
        this.statusCache = null;
        const status = await this.getStatus(true);
        if (!status.available) throw new Error('Downloaded FFmpeg binary failed its self-check');
        this.emit('done', 0, null);
        return status;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        this.emit('error', 0, null, message);
        throw err;
      } finally {
        this.downloadPromise = null;
      }
    })();

    return this.downloadPromise;
  }

  private httpInputArgs(headers?: Record<string, string>): string[] {
    const args: string[] = [];
    if (headers?.['User-Agent']) args.push('-user_agent', headers['User-Agent']);
    if (headers?.Referer) args.push('-referer', headers.Referer);
    const cookie = headers?.Cookie;
    if (cookie) args.push('-headers', `Cookie: ${cookie}\r\n`);
    return args;
  }

  /**
   * Probe a local file or remote URL with `ffmpeg -i` (no output file).
   * Returns null when FFmpeg is unavailable or probing fails.
   */
  async probe(input: string, headers?: Record<string, string>): Promise<FfmpegProbe | null> {
    const binary = await this.resolveBinary();
    if (!binary) return null;
    try {
      const isRemote = /^https?:\/\//i.test(input);
      const args = ['-hide_banner', ...(isRemote ? this.httpInputArgs(headers) : []), '-i', input];
      const res = await runCommand(binary, args, { timeoutMs: 25_000 });
      const combined = `${res.stdout}\n${res.stderr}`;
      if (!/Input #\d+/.test(combined) && !/Stream #\d+/.test(combined)) return null;
      return parseFfmpegProbeOutput(combined);
    } catch {
      return null;
    }
  }

  /**
   * Whether an MP4 file has its moov box before mdat (faststart).
   * Scans box signatures in order; stops at the second box found.
   */
  static async isMp4Faststart(filePath: string): Promise<boolean | null> {
    let handle: fsp.FileHandle | null = null;
    try {
      handle = await fsp.open(filePath, 'r');
      const stat = await handle.stat();
      const chunkSize = 1024 * 1024;
      let offset = 0;
      let pending = Buffer.alloc(0);
      let sawMoovBeforeMdat: boolean | null = null;
      while (offset < stat.size && sawMoovBeforeMdat === null) {
        const toRead = Math.min(chunkSize, stat.size - offset);
        const buf = Buffer.allocUnsafe(toRead);
        const { bytesRead } = await handle.read(buf, 0, toRead, offset);
        if (bytesRead === 0) break;
        offset += bytesRead;
        const data = Buffer.concat([pending, buf.subarray(0, bytesRead)]);
        const moovIdx = data.indexOf('moov');
        const mdatIdx = data.indexOf('mdat');
        if (moovIdx !== -1 && mdatIdx !== -1) {
          sawMoovBeforeMdat = moovIdx < mdatIdx;
          break;
        }
        // Keep a 3-byte tail so a box name split across chunks is caught.
        pending = data.subarray(Math.max(0, data.length - 3));
      }
      return sawMoovBeforeMdat;
    } catch {
      return null;
    } finally {
      await handle?.close().catch(() => {});
    }
  }

  /** Stream-copy remux with faststart. Returns true on success. */
  async remuxFaststart(inputFile: string, outputFile: string): Promise<boolean> {
    const binary = await this.resolveBinary();
    if (!binary) return false;
    try {
      const res = await runCommand(
        binary,
        ['-y', '-hide_banner', '-loglevel', 'error', '-i', inputFile, '-c', 'copy', '-movflags', '+faststart', outputFile],
        { timeoutMs: 10 * 60_000 }
      );
      return res.code === 0;
    } catch {
      return false;
    }
  }

  /**
   * Transcode a remote stream to a fragmented MP4 file (playable while
   * still encoding, since fragments carry their own moov). Resolves
   * when encoding finishes; rejects on failure/abort.
   */
  async transcodeToFragmentedMp4(opts: {
    inputUrl: string;
    headers?: Record<string, string>;
    outputFile: string;
    signal?: AbortSignal;
  }): Promise<void> {
    const binary = await this.resolveBinary();
    if (!binary) throw new Error('FFmpeg is not available');

    const args = [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      ...this.httpInputArgs(opts.headers),
      '-i',
      opts.inputUrl,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-movflags',
      'frag_keyframe+empty_moov+faststart',
      '-frag_duration',
      '2000000',
      '-f',
      'mp4',
      opts.outputFile,
    ];

    await new Promise<void>((resolve, reject) => {
      const child = spawn(binary, args, { shell: false, windowsHide: true, signal: opts.signal });
      let stderrTail = '';
      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-2000);
      });
      child.on('error', (err) => reject(err));
      child.on('close', (code) => {
        if (opts.signal?.aborted) {
          reject(new Error('FFmpeg transcode aborted'));
        } else if (code === 0) {
          resolve();
        } else {
          reject(new Error(`FFmpeg transcode exited ${code}: ${stderrTail.trim().slice(0, 300)}`));
        }
      });
    });
  }
}
