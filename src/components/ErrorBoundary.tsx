import React from 'react';

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render(): React.ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }

    return (
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '14px',
          height: '100vh',
          padding: '24px',
          background: '#090b12',
          color: '#e6e9f2',
          textAlign: 'center',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '18px' }}>R34V Player encountered an unexpected UI error</h2>
        <p
          style={{
            margin: 0,
            maxWidth: '560px',
            color: '#9aa3bd',
            fontSize: '13px',
            wordBreak: 'break-word',
          }}
        >
          {this.state.error.message || 'Unknown error'}
        </p>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '8px 16px',
              borderRadius: '8px',
              border: '1px solid rgba(56, 189, 248, 0.45)',
              background: '#131627',
              color: '#38bdf8',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Reload
          </button>
          {window.r34v?.windowControls && (
            <button
              type="button"
              onClick={() => window.r34v?.windowControls.close()}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: '1px solid rgba(244, 63, 94, 0.4)',
                background: '#131627',
                color: '#f43f5e',
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Close
            </button>
          )}
        </div>
      </div>
    );
  }
}
