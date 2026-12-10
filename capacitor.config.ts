import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.helixorigin.r34v.player',
  appName: 'R34V Player',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  android: {
    backgroundColor: '#090b12',
    allowMixedContent: false,
    captureInput: true,
  },
};

export default config;
