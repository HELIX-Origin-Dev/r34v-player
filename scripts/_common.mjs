import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const ROOT_DIR = path.resolve(__dirname, '..');
export const IS_WIN = process.platform === 'win32';
export const CACHE_DIR = path.join(ROOT_DIR, '.cache');

const useColor = !process.env.NO_COLOR && process.stdout.isTTY !== false;
const c = {
  reset: useColor ? '\x1b[0m' : '',
  dim: useColor ? '\x1b[2m' : '',
  bold: useColor ? '\x1b[1m' : '',
  cyan: useColor ? '\x1b[36m' : '',
  green: useColor ? '\x1b[32m' : '',
  yellow: useColor ? '\x1b[33m' : '',
  red: useColor ? '\x1b[31m' : '',
  magenta: useColor ? '\x1b[35m' : '',
};

function timestamp() {
  return new Date().toTimeString().slice(0, 8);
}

export const log = {
  banner(title) {
    const line = '─'.repeat(Math.max(44, title.length + 6));
    console.log(`\n${c.magenta}${c.bold}┌${line}┐${c.reset}`);
    console.log(`${c.magenta}${c.bold}│  ${title.padEnd(line.length - 2)}│${c.reset}`);
    console.log(`${c.magenta}${c.bold}└${line}┘${c.reset}`);
  },
  step(label) {
    console.log(`${c.dim}[${timestamp()}]${c.reset} ${c.cyan}${c.bold}▸${c.reset} ${label}`);
  },
  info(msg) {
    console.log(`${c.dim}[${timestamp()}]${c.reset} ${c.cyan}ℹ${c.reset} ${msg}`);
  },
  ok(msg) {
    console.log(`${c.dim}[${timestamp()}]${c.reset} ${c.green}${c.bold}✓${c.reset} ${msg}`);
  },
  warn(msg) {
    console.warn(`${c.dim}[${timestamp()}]${c.reset} ${c.yellow}⚠${c.reset} ${msg}`);
  },
  error(msg) {
    console.error(`${c.dim}[${timestamp()}]${c.reset} ${c.red}${c.bold}✖${c.reset} ${msg}`);
  },
};

export function formatMs(ms) {
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

const NODE_BIN_ENTRIES = {
  tsc: 'node_modules/typescript/bin/tsc',
  vite: 'node_modules/vite/bin/vite.js',
  'wait-on': 'node_modules/wait-on/bin/wait-on',
  electron: 'node_modules/electron/cli.js',
  'electron-builder': 'node_modules/electron-builder/cli.js',
  capacitor: 'node_modules/@capacitor/cli/bin/capacitor',
};

export function resolveBin(name) {
  if (NODE_BIN_ENTRIES[name]) {
    const abs = path.join(ROOT_DIR, NODE_BIN_ENTRIES[name]);
    if (fs.existsSync(abs)) {
      return { command: process.execPath, prefixArgs: [abs] };
    }
  }
  const file = IS_WIN ? `${name}.cmd` : name;
  return { command: path.join(ROOT_DIR, 'node_modules', '.bin', file), prefixArgs: [] };
}

function normalizeInvocation(commandOrBin, args) {
  if (typeof commandOrBin === 'object' && commandOrBin !== null && 'command' in commandOrBin) {
    return { command: commandOrBin.command, finalArgs: [...(commandOrBin.prefixArgs || []), ...args] };
  }
  return { command: commandOrBin, finalArgs: args };
}

export function runCommand(commandOrBin, args = [], options = {}) {
  const { command, finalArgs } = normalizeInvocation(commandOrBin, args);
  const { cwd = ROOT_DIR, env = {}, shell = false, label = `${path.basename(command)} ${args.join(' ')}` } = options;
  const start = performance.now();
  log.step(label);

  return new Promise((resolve, reject) => {
    const child = spawn(command, finalArgs, {
      cwd,
      stdio: 'inherit',
      shell,
      env: { ...process.env, ...env },
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to start "${label}": ${err.message}`));
    });

    child.on('close', (code) => {
      const elapsed = formatMs(performance.now() - start);
      if (code === 0) {
        log.ok(`${label} ${c.dim}(${elapsed})${c.reset}`);
        resolve({ code, elapsed });
      } else {
        reject(new Error(`"${label}" failed with exit code ${code} (${elapsed})`));
      }
    });
  });
}

export function spawnProcess(commandOrBin, args = [], options = {}) {
  const { command, finalArgs } = normalizeInvocation(commandOrBin, args);
  const { cwd = ROOT_DIR, env = {} } = options;
  return spawn(command, finalArgs, {
    cwd,
    stdio: 'inherit',
    shell: false,
    env: { ...process.env, ...env },
  });
}

export async function runScript(title, fn) {
  const start = performance.now();
  log.banner(title);
  try {
    await fn();
    log.ok(`Completed in ${formatMs(performance.now() - start)}\n`);
  } catch (err) {
    log.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

export function removePaths(relPaths) {
  for (const rel of relPaths) {
    const abs = path.join(ROOT_DIR, rel);
    if (fs.existsSync(abs)) {
      fs.rmSync(abs, { recursive: true, force: true });
      log.ok(`Removed ${rel}`);
    } else {
      log.info(`Skipped ${rel} (not present)`);
    }
  }
}

export async function ensureElectronBinary() {
  const electronDir = path.join(ROOT_DIR, 'node_modules', 'electron');
  const pathTxt = path.join(electronDir, 'path.txt');
  const expectedExe = IS_WIN
    ? 'electron.exe'
    : process.platform === 'darwin'
      ? 'Electron.app/Contents/MacOS/Electron'
      : 'electron';
  const distExe = path.join(electronDir, 'dist', expectedExe);

  if (fs.existsSync(pathTxt) && fs.existsSync(distExe)) {
    log.ok(`Electron binary verified (${path.relative(ROOT_DIR, distExe)})`);
    return distExe;
  }

  log.warn('Electron runtime binary missing or incomplete — installing...');
  const electronCache = path.join(CACHE_DIR, 'electron');
  fs.mkdirSync(electronCache, { recursive: true });

  const env = { ...process.env, electron_config_cache: electronCache };
  delete env.ELECTRON_SKIP_BINARY_DOWNLOAD;

  try {
    await runCommand(process.execPath, [path.join(electronDir, 'install.js')], {
      label: 'electron/install.js',
      env,
    });
  } catch (err) {
    log.warn(`Standard Electron installer failed (${err instanceof Error ? err.message : err}); trying native extraction.`);
  }

  if (fs.existsSync(pathTxt) && fs.existsSync(distExe)) {
    log.ok('Electron binary installed');
    return distExe;
  }

  // Fallback: newer Node versions can make `extract-zip` exit silently after downloading.
  // Extract the cached archive with the OS-native tool instead.
  const zipPath = findFirstFile(electronCache, (f) => /^electron-.*\.zip$/i.test(f));
  if (zipPath) {
    const distDir = path.join(electronDir, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    log.warn('Standard extract did not produce the binary — extracting cached archive natively');
    if (IS_WIN) {
      await runCommand(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${distDir.replace(/'/g, "''")}' -Force`,
        ],
        { label: `Expand-Archive ${path.basename(zipPath)}` }
      );
    } else {
      await runCommand('unzip', ['-q', '-o', zipPath, '-d', distDir], {
        label: `unzip ${path.basename(zipPath)}`,
      });
    }
    fs.writeFileSync(pathTxt, expectedExe, 'utf8');
    if (fs.existsSync(distExe)) {
      log.ok('Electron binary extracted from cache');
      return distExe;
    }
  }

  throw new Error('Could not verify or install Electron binary in node_modules/electron/dist');
}

function findFirstFile(dir, predicate) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFirstFile(full, predicate);
      if (found) return found;
    } else if (predicate(entry.name)) {
      return full;
    }
  }
  return null;
}

export function isDirectRun(metaUrl) {
  if (!process.argv[1]) return false;
  return pathToFileURL(path.resolve(process.argv[1])).href.toLowerCase() === metaUrl.toLowerCase();
}

export function parseFlags(argv = process.argv.slice(2)) {
  const flags = {};
  for (const arg of argv) {
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq === -1) flags[arg.slice(2)] = true;
    else flags[arg.slice(2, eq)] = arg.slice(eq + 1);
  }
  return flags;
}
