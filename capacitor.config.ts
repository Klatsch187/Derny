import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.klatsch187.derny',
  appName: 'Derny',
  webDir: 'dist',
  backgroundColor: '#1e2529',
  server: { errorPath: 'old-webview.html' }, // shown if the web view is older than this
  android: {
    minWebViewVersion: 111,
    // Lets the test on the emulator look inside. Never in the published app.
    webContentsDebuggingEnabled: process.env.DERNY_TEST === '1',
  },
  plugins: {
    SystemBars: { style: 'DARK', initialViewportFitValueHint: 'cover' },
  },
};

export default config;
