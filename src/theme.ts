import type { Stage } from './domain/types';

export const color = {
  bg: '#F0F4F2',
  surface: '#FFFFFF',
  ink: '#12312B',
  muted: '#566962',
  line: '#DCE4E0',
  /** Quiet tint for fields, selected rows and avatars. */
  mist: '#E3ECE8',
  /** Only for follow-ups that are due. */
  due: '#F2A900',
  dueSoft: '#FCEFCB',
  danger: '#B3261E',
  positive: '#1E6B4E',
  onDark: '#ECF1EF',
  onDarkMuted: '#A7BDB5',
  darkLine: '#2C4C45',
} as const;

export const stageTint: Record<Stage, { bg: string; fg: string }> = {
  saved: { bg: '#E8ECEA', fg: '#4A5B55' },
  applied: { bg: '#DCEBE5', fg: '#1C5344' },
  task: { bg: '#EAE4F5', fg: '#563A87' },
  interview: { bg: '#DDE8F6', fg: '#1E4C80' },
  offer: { bg: '#CDEFD9', fg: '#14603F' },
  rejected: { bg: '#F6E1DE', fg: '#8E2C23' },
  withdrawn: { bg: '#E8ECEA', fg: '#4A5B55' },
};

/** Each weight is its own font file, so styles name a family and never set fontWeight. */
export const font = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semi: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  display: 'BricolageGrotesque_700Bold',
} as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { s: 10, m: 14, l: 20, xl: 28, pill: 999 } as const;
export const TOUCH = 48;
export const MAX_WIDTH = 600;
