import React, { useState } from 'react';
import { GlobeLock, LogIn, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import styles from './AuthModal.module.scss';

export const AuthModal: React.FC = () => {
  const { api, authModalOpen, setAuthModalOpen, refreshAuth, notify } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!authModalOpen) return null;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const state = await api.login(username, password);
      if (state.isAuthenticated) {
        notify(`Signed in as ${state.user?.username}`, 'success');
        setAuthModalOpen(false);
        setPassword('');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const onBrowserAuth = async () => {
    setError('');
    setBusy(true);
    try {
      const state = await api.openAuthWindow();
      await refreshAuth();
      if (state.isAuthenticated) {
        notify(`Signed in as ${state.user?.username}`, 'success');
        setAuthModalOpen(false);
      } else if (!state.verificationRequired) {
        notify('Session cookies refreshed.', 'info');
        setAuthModalOpen(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Browser sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.backdrop} onClick={() => setAuthModalOpen(false)}>
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <div className={styles.header}>
          <h2>Rule34Video Account</h2>
          <button type="button" className={styles.closeBtn} onClick={() => setAuthModalOpen(false)}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={onSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className={styles.field}>
            <label>Username or Email</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Username or email"
              autoFocus
            />
          </div>
          <div className={styles.field}>
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
            />
          </div>
          {error && <div className={styles.error}>{error}</div>}
          <button type="submit" className={styles.primaryBtn} disabled={busy || !username || !password}>
            <LogIn size={15} /> {busy ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className={styles.divider}>or</div>

        <button type="button" className={styles.secondaryBtn} onClick={onBrowserAuth} disabled={busy}>
          <GlobeLock size={15} /> Safe Browser Sign-In / DDoS-Guard Check
        </button>
      </div>
    </div>
  );
};
