import type { ComponentChildren } from 'preact';

const Icon = ({ children, size = 24, width = 2 }: { children: ComponentChildren; size?: number; width?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width={width} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const Logo = ({ size = 34 }: { size?: number }) => (
  <svg width={size} height={(size * 22) / 34} viewBox="0 0 34 22" fill="none" aria-hidden="true">
    <rect x="2" y="2" width="30" height="18" rx="9" stroke="currentColor" stroke-width="4" />
    <circle cx="26.5" cy="17.4" r="4.6" fill="var(--redline)" stroke="var(--asphalt)" stroke-width="1.6" />
  </svg>
);

export const IconRide = () => (
  <Icon>
    <rect x="2.5" y="6" width="19" height="12" rx="6" />
    <circle cx="16" cy="18" r="2.4" fill="currentColor" stroke="none" />
  </Icon>
);
export const IconWorkouts = () => (
  <Icon>
    <path d="M3 20v-6h4v6M10 20V5h4v15M17 20v-9h4v9" />
  </Icon>
);
export const IconHistory = () => (
  <Icon>
    <path d="M4 6h16M4 12h16M4 18h9" />
  </Icon>
);
export const IconHealth = () => (
  <Icon>
    <path d="M3 12h4l2.5-6 4.5 12 2.5-6H21" />
  </Icon>
);
export const IconPlan = () => (
  <Icon>
    <path d="M6 21V4M6 4.500h12.500l-3 4 3 4H6" />
  </Icon>
);
export const IconCheck = ({ size = 24 }: { size?: number }) => (
  <Icon size={size} width={3}>
    <path d="m5 12.500 4.500 4.500L19 7.500" />
  </Icon>
);

/* Sports: drawn inside small laps, so they are simple. */
const SPORTS = {
  bike: (
    <>
      <circle cx="6" cy="16" r="3.700" />
      <circle cx="18" cy="16" r="3.700" />
      <path d="M6 16 9.500 8.500H16L18 16M9.500 8.500 13 16H6M8 6h3M16 8.500 15.300 5.500H18" />
    </>
  ),
  run: (
    <>
      <circle cx="15" cy="4.300" r="2.100" fill="currentColor" stroke="none" />
      <path d="m13 8.500-4 .800-2 3.200M13 8.500l-2.200 5 3.700 2.700-.700 5.300M10.800 13.500l-1.600 3.300-4.200.700M13 8.500l2.500 3h3.200" />
    </>
  ),
  swim: (
    <>
      <circle cx="17.500" cy="9.500" r="2.200" fill="currentColor" stroke="none" />
      <path d="M3 14l6.500-6 5.500 5.500M2.500 18c1.600 1.500 3.200 1.500 4.800 0s3.200-1.500 4.700 0 3.200 1.500 4.700 0 3.200-1.500 4.800 0" />
    </>
  ),
  strength: <path d="M3 10v4M6.500 7v10M17.500 7v10M21 10v4M6.500 12h11" />,
  race: <path d="M6 21V4M6 4.500h12.500l-3 4 3 4H6" />,
};
/** Drawn into a surrounding SVG, centred on a point. */
export const SportMark = ({ sport, x, y, size }: { sport: keyof typeof SPORTS; x: number; y: number; size: number }) => (
  <g transform={`translate(${x - size / 2} ${y - size / 2}) scale(${size / 24})`} fill="none" stroke="currentColor" stroke-width="2.300" stroke-linecap="round" stroke-linejoin="round">
    {SPORTS[sport]}
  </g>
);
export const IconSport = ({ sport }: { sport: keyof typeof SPORTS }) => <Icon>{SPORTS[sport]}</Icon>;
export const IconSettings = () => (
  <Icon>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Icon>
);
export const IconLeft = () => (
  <Icon width={2.4}>
    <path d="M14.5 5.5 8 12l6.5 6.5" />
  </Icon>
);
export const IconRight = () => (
  <Icon width={2.4}>
    <path d="M9.5 5.5 16 12l-6.5 6.5" />
  </Icon>
);
export const IconPlus = () => (
  <Icon width={2.4}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
);
export const IconMinus = () => (
  <Icon width={2.4}>
    <path d="M5 12h14" />
  </Icon>
);
export const IconClose = () => (
  <Icon width={2.2}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
);
export const IconPlay = () => (
  <Icon>
    <path d="M8 5v14l11-7z" fill="currentColor" />
  </Icon>
);
export const IconPause = () => (
  <Icon width={3.4}>
    <path d="M8.5 6v12M15.5 6v12" />
  </Icon>
);
export const IconSkip = () => (
  <Icon>
    <path d="M6 6v12l9-6z" fill="currentColor" />
    <path d="M18.5 6v12" width="3" />
  </Icon>
);
export const IconBack = () => (
  <Icon>
    <path d="M18 6v12l-9-6z" fill="currentColor" />
    <path d="M5.5 6v12" />
  </Icon>
);
export const IconSound = ({ on }: { on: boolean }) => (
  <Icon>
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" />
    {on ? <path d="M15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
  </Icon>
);
export const IconPopOut = () => (
  <Icon>
    <path d="M10 5H5.5A1.5 1.5 0 0 0 4 6.500v11A1.500 1.500 0 0 0 5.500 19h13a1.500 1.500 0 0 0 1.500-1.500V14" />
    <rect x="13" y="5" width="7" height="5.500" rx="1" fill="currentColor" />
  </Icon>
);
export const IconTrainer = () => (
  <Icon>
    <circle cx="12" cy="11" r="7" />
    <circle cx="12" cy="11" r="1.600" fill="currentColor" />
    <path d="M5 21h14M12 18v3" />
  </Icon>
);
export const IconHeart = () => (
  <Icon>
    <path d="M12 20S4 15 4 9.300A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8 2.300C20 15 12 20 12 20z" />
  </Icon>
);
