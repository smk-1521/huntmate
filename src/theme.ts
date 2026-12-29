export const color = {
  bg: '#EDF1EF',
  surface: '#FFFFFF',
  ink: '#12312B',
  muted: '#52665F',
  line: '#D3DDD9',
  /** Only for follow-ups that are due, always as a fill behind ink text. */
  due: '#F2A900',
  danger: '#B3261E',
  positive: '#1E6B4E',
} as const;
export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;
export const radius = { s: 6, m: 8 } as const;
export const TOUCH = 48;
export const MAX_WIDTH = 560;
