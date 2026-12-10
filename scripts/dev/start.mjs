import { ensureElectronBinary, log, resolveBin, runCommand, runScript, spawnProcess } from '../_common.mjs';
import { buildElectron } from '../build/electron.mjs';

runScript('Dev :: Start (Full Hot-Reload Stack)', async () => {
  await ensureElectronBinary();
  await buildElectron();

  log.step('Starting Vite HMR server (http://localhost:5175)...');
  const viteProc = spawnProcess(resolveBin('vite'), []);

  const shutdown = () => {
    if (!viteProc.killed) {
      log.info('Shutting down Vite dev server...');
      viteProc.kill();
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  try {
    await runCommand(resolveBin('wait-on'), ['http://localhost:5175'], {
      label: 'Wait for Vite server on :5175',
    });

    await runCommand(resolveBin('electron'), ['.', '--dev'], {
      label: 'Launch R34V Player (Electron --dev)',
    });
  } finally {
    shutdown();
  }
});
