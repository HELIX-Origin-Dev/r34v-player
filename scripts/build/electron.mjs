import path from 'node:path';
import { build as esbuildBuild } from 'esbuild';
import { ROOT_DIR, isDirectRun, log, resolveBin, runCommand, runScript } from '../_common.mjs';

export async function buildElectron() {
  await runCommand(resolveBin('tsc'), ['-p', 'tsconfig.electron.json'], {
    label: 'Compile Electron TypeScript (dist-electron/)',
  });

  await esbuildBuild({
    entryPoints: [path.join(ROOT_DIR, 'electron', 'workers', 'bgWorker.ts')],
    outfile: path.join(ROOT_DIR, 'dist-electron', 'electron', 'workers', 'bgWorker.js'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    sourcemap: false,
    logLevel: 'warning',
  });

  log.ok('Bundled self-contained background worker (dist-electron/electron/workers/bgWorker.js)');
}

if (isDirectRun(import.meta.url)) {
  runScript('Build :: Electron', buildElectron);
}
