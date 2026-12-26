import type { ComponentChildren } from 'preact';
import { session } from '../lib/ride/session';
import { loaded } from '../lib/store/state';
import { todayKey } from '../lib/today';
import { ChooserSheet } from './components/Chooser';
import { DeviceButton } from './components/DeviceButton';
import { IconHealth, IconHistory, IconPlan, IconRide, IconSettings, IconWorkouts, Logo } from './icons';
import { href, path } from './router';
import { Body } from './screens/Body';
import { Fitness } from './screens/Fitness';
import { FitnessAbout } from './screens/FitnessAbout';
import { History } from './screens/History';
import { Home } from './screens/Home';
import { MorningCheck } from './screens/MorningCheck';
import { PlanAbout } from './screens/plan/About';
import { PlanHome } from './screens/plan/Plan';
import { SessionPage } from './screens/plan/SessionPage';
import { isStep, Setup } from './screens/plan/Setup';
import { Races } from './screens/Races';
import { RideDetail } from './screens/RideDetail';
import { RideScreen } from './screens/Ride';
import { Settings } from './screens/Settings';
import { WorkoutDetail } from './screens/WorkoutDetail';
import { WorkoutEditor } from './screens/WorkoutEditor';
import { Workouts } from './screens/Workouts';
import { ToastHost } from './toast';

const NAV = [
  { to: '/', label: 'Ride', icon: <IconRide />, match: /^\/$/ },
  { to: '/plan', label: 'Plan', icon: <IconPlan />, match: /^\/plan/ },
  { to: '/workouts', label: 'Workouts', icon: <IconWorkouts />, match: /^\/workouts/ },
  { to: '/history', label: 'History', icon: <IconHistory />, match: /^\/history/ },
  { to: '/fitness', label: 'Fitness', icon: <IconHealth />, match: /^\/(fitness|health)/ },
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
  if (a === 'plan') {
    if (b === 'setup') return <Setup key={c} step={isStep(c) ? c : 'goal'} />;
    if (b === 'about') return <PlanAbout />;
    return b ? <SessionPage key={b} id={b} /> : <PlanHome />;
  }
  if (a === 'workouts') {
    if (b === 'new') return <WorkoutEditor key="new" id={null} />;
    if (b && c === 'edit') return <WorkoutEditor key={b} id={b} />;
    if (b) return <WorkoutDetail key={b} id={b} />;
    return <Workouts />;
  }
  if (a === 'history') return b ? <RideDetail key={b} id={b} /> : <History />;
  if (a === 'fitness') {
    if (b === 'races') return <Races />;
    if (b === 'body') return <Body />;
    if (b === 'check') return <MorningCheck />;
    if (b === 'about') return <FitnessAbout />;
    return <Fitness />;
  }
  // Where these pages were before version 1.6.
  if (a === 'health') return b === 'check' ? <MorningCheck /> : <Body />;
  if (a === 'settings') return <Settings />;
  return <Home />;
}

export function App() {
  if (!loaded.value) return null;
  todayKey(); // draws everything anew when the day changes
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
