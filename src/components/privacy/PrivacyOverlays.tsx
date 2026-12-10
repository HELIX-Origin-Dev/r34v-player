import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import styles from './PrivacyOverlays.module.scss';

export const PrivacyOverlays: React.FC = () => {
  const { locked, unlockApp, bossKeyActive, setBossKeyActive } = useApp();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');

  if (locked) {
    const onSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setError('');
      const ok = await unlockApp(pin);
      if (!ok) {
        setError('Incorrect PIN.');
        setPin('');
      } else {
        setPin('');
      }
    };

    return (
      <div className={styles.pinOverlay}>
        <form className={styles.pinCard} onSubmit={onSubmit}>
          <Lock size={28} color="#38bdf8" />
          <h2>R34V Player Locked</h2>
          <p>Enter your privacy PIN to continue.</p>
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="••••"
            autoFocus
          />
          {error && <div className={styles.err}>{error}</div>}
          <button type="submit" className={styles.unlockBtn} disabled={!pin}>
            Unlock
          </button>
        </form>
      </div>
    );
  }

  if (bossKeyActive) {
    return (
      <div className={styles.bossOverlay}>
        <div className={styles.bossHeader}>
          <h2>System Diagnostics & Telemetry Monitor</h2>
          <button type="button" onClick={() => setBossKeyActive(false)}>
            Resume Session
          </button>
        </div>
        <div className={styles.bossGrid}>
          <div className={styles.bossCard}>
            <div>Node Runtime</div>
            <div>Healthy (99.98%)</div>
          </div>
          <div className={styles.bossCard}>
            <div>Memory Allocation</div>
            <div>412 MB / 16.0 GB</div>
          </div>
          <div className={styles.bossCard}>
            <div>Sync Latency</div>
            <div>14 ms</div>
          </div>
          <div className={styles.bossCard}>
            <div>Pending Tasks</div>
            <div>0 Active</div>
          </div>
        </div>
      </div>
    );
  }

  return null;
};
