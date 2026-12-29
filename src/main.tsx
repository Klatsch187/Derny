import { render } from 'preact';
import { catchUp } from './lib/fitness/now';
import { adaptPlan } from './lib/plan/live';
import { loadDraft } from './lib/ride/session';
import { loadState } from './lib/store/state';
import { STRAVA_CONNECTION } from './lib/features';
import { finishSignIn, isWayBack, loadStrava, startStrava } from './lib/strava/link';
import { startSync } from './lib/sync/auto';
import { watchForTomorrow } from './lib/today';
import './styles/base.css';
import './styles/track.css';
import './styles/screens.css';
import './styles/ride.css';
import './styles/road.css';
import { App } from './ui/app';
import { path } from './ui/router';
import { loadPlanDraft } from './ui/screens/plan/draft';
import { watchForUpdates } from './updates';

async function start() {
  // Only the Android app has this. It must be in place before anything uses Bluetooth or files.
  const shell = (window as { Capacitor?: { isNativePlatform?(): boolean } }).Capacitor;
  if (shell?.isNativePlatform?.()) (await import('./native')).startApp();

  // Ask the browser not to clear rides when it runs low on space.
  void navigator.storage?.persist?.().catch(() => {});
  await loadState();
  await Promise.all([loadDraft(), loadPlanDraft(), STRAVA_CONNECTION && loadStrava()]);
  const back = location.href;
  if (STRAVA_CONNECTION && isWayBack(back)) {
    // Strava has sent the rider back. The code in the address is only good once, so it doesn't stay there.
    history.replaceState(null, '', `${location.pathname}#/settings`);
    path.value = '/settings';
    void finishSignIn(back);
  }
  render(<App />, document.getElementById('app')!);
  watchForTomorrow();
  void catchUp().then(adaptPlan);
  void startSync();
  if (STRAVA_CONNECTION) startStrava();
  void watchForUpdates();
}

void start();
