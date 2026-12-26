import { render } from 'preact';
import { loadDraft } from './lib/ride/session';
import { loadState } from './lib/store/state';
import { startSync } from './lib/sync/auto';
import './styles/base.css';
import './styles/track.css';
import './styles/screens.css';
import './styles/ride.css';
import { App } from './ui/app';
import { watchForUpdates } from './updates';

async function start() {
  // Only the Android app has this. It must be in place before anything uses Bluetooth or files.
  const shell = (window as { Capacitor?: { isNativePlatform?(): boolean } }).Capacitor;
  if (shell?.isNativePlatform?.()) (await import('./native')).startApp();

  // Ask the browser not to clear rides when it runs low on space.
  void navigator.storage?.persist?.().catch(() => {});
  await loadState();
  await loadDraft();
  render(<App />, document.getElementById('app')!);
  void startSync();
  void watchForUpdates();
}

void start();
