import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/global.scss';
import { App } from './App';

function renderBootError(err: unknown): void {
  const root = document.getElementById('root');
  if (!root) return;
  root.textContent = '';

  const wrap = document.createElement('div');
  wrap.style.cssText =
    'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;height:100vh;padding:24px;background:#090b12;color:#e6e9f2;text-align:center;';

  const h2 = document.createElement('h2');
  h2.style.margin = '0';
  h2.textContent = 'R34V Player failed to initialize';

  const msg = document.createElement('p');
  msg.style.cssText = 'margin:0;max-width:540px;color:#f43f5e;font-size:13px;word-break:break-word;';
  msg.textContent = err instanceof Error ? err.message : String(err);

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Reload';
  btn.style.cssText =
    'padding:8px 16px;border-radius:8px;border:1px solid #38bdf8;background:#131627;color:#38bdf8;cursor:pointer;font-weight:600;';
  btn.addEventListener('click', () => window.location.reload());

  wrap.append(h2, msg, btn);
  root.appendChild(wrap);
}

async function bootstrap(): Promise<void> {
  if (!window.r34v) {
    throw new Error(
      'R34V Player is a desktop app. Launch it via the Electron shell (npm run dev / npm start) — the preload bridge is unavailable in a plain browser.'
    );
  }

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

void bootstrap().catch(renderBootError);
