import type { ComponentChildren } from 'preact';
import { session } from '../lib/ride/session';
import { loaded } from '../lib/store/state';
import { ChooserSheet } from './components/Chooser';
import { DeviceButton } from './components/DeviceButton';
import { IconHealth, IconHistory, IconRide, IconSettings, IconWorkouts, Logo } from './icons';
import { href, path } from './router';
import { Health } from './screens/Health';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { MorningCheck } from './screens/MorningCheck';
import { RideDetail } from './screens/RideDetail';
import { RideScreen } from './screens/Ride';
import { Settings } from './screens/Settings';
import { WorkoutDetail } from './screens/WorkoutDetail';
import { WorkoutEditor } from './screens/WorkoutEditor';
import { Workouts } from './screens/Workouts';
import { ToastHost } from './toast';

const NAV = [
  { to: '/', label: 'Ride', icon: <IconRide />, match: /^\/$/ },
  { to: '/workouts', label: 'Workouts', icon: <IconWorkouts />, match: /^\/workouts/ },
  { to: '/history', label: 'History', icon: <IconHistory />, match: /^\/history/ },
  { to: '/health', label: 'Health', icon: <IconHealth />, match: /^\/health/ },
];

function Shell({ children }: { children: ComponentChildren }) {
  const p = path.value;
  return (
    <div class="shell">
      <header class="topbar">
        <a class="brand" href={href('/')}>
          <Logo />
          Derny
        </a>
        <nav class="topnav" aria-label="Main">
          {NAV.map((n) => (
            <a key={n.to} href={href(n.to)} aria-current={n.match.test(p) ? 'page' : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
        <div class="topbar-end">
          <DeviceButton />
          <a class="icon-btn" href={href('/settings')} aria-label="Settings" aria-current={p === '/settings' ? 'page' : undefined}>
            <IconSettings />
          </a>
        </div>
      </header>
      <main class="page">{children}</main>
      <nav class="tabs" aria-label="Main">
        {NAV.map((n) => (
          <a key={n.to} class="tab" href={href(n.to)} aria-current={n.match.test(p) ? 'page' : undefined}>
            {n.icon}
            {n.label}
          </a>
        ))}
      </nav>
    </div>
  );
}

function screen(p: string) {
  const [, a, b, c] = p.split('/');
  if (!a) return <Home />;
  if (a === 'workouts') {
    if (b === 'new') return <WorkoutEditor key="new" id={null} />;
    if (b && c === 'edit') return <WorkoutEditor key={b} id={b} />;
    if (b) return <WorkoutDetail key={b} id={b} />;
    return <Workouts />;
  }
  if (a === 'history') return b ? <RideDetail key={b} id={b} /> : <History />;
  if (a === 'health') return b === 'check' ? <MorningCheck /> : <Health />;
  if (a === 'settings') return <Settings />;
  return <Home />;
}

export function App() {
  if (!loaded.value) return null;
  const p = path.value;
  const riding = p.startsWith('/ride') && session.value;
  return (
    <>
      {riding ? <RideScreen session={session.value!} /> : <Shell>{screen(p)}</Shell>}
      <ChooserSheet />
      <ToastHost />
    </>
  );
}
