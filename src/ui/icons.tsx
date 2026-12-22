const P: Record<string, string> = {
  select: 'M5 3l13 8-6 1.5L9 19z', hand: 'M8 12V5.5a1.5 1.5 0 013 0V11V4.5a1.5 1.5 0 013 0V11V6a1.5 1.5 0 013 0v8c0 4-2.5 6.5-6 6.5S6 18.5 4.5 15L3.5 12.5c-.6-1.5 1.5-2.3 2.3-1L8 14',
  table: 'M4 5h16v14H4zM4 10h16M10 10v9M4 14.5h16', start: 'M8 8h8a4 4 0 010 8H8a4 4 0 010-8z', end: 'M8 8h8a4 4 0 010 8H8a4 4 0 010-8zM10 10.5h4v3h-4z', process: 'M4 7h16v10H4z', decision: 'M12 3.5l8.5 8.5-8.5 8.5L3.5 12z',
  io: 'M7 7h14l-4 10H3z', db: 'M5 7c0-3 14-3 14 0v10c0 3-14 3-14 0zM5 7c0 3 14 3 14 0', sub: 'M4 7h16v10H4zM7 7v10M17 7v10', wait: 'M12 4a8 8 0 100 16 8 8 0 000-16zM12 8v4l3 2', doc: 'M5 5h14v12c-5-3-8 4-14 1z',
  text: 'M6 6h12M12 6v13M9.5 19h5', note: 'M5 5h14v9l-5 5H5zM19 14h-5v5', frame: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4',
  play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', next: 'M6 5l9 7-9 7zM18 5v14', prev: 'M18 5l-9 7 9 7zM6 5v14', restart: 'M5 5v5h5M5.5 10A7.5 7.5 0 1112 19.5',
  undo: 'M9 6L4 11l5 5M4 11h10a5 5 0 010 10h-2', redo: 'M15 6l5 5-5 5M20 11H10a5 5 0 000 10h2', plus: 'M12 5v14M5 12h14', x: 'M6 6l12 12M18 6L6 18', trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', down: 'M6 9l6 6 6-6',
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', magic: 'M4 5h6v5H4zM14 14h6v5h-6zM7 10v6.5h7', export: 'M12 15V4M8 8l4-4 4 4M5 14v6h14v-6', sun: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1 1M17.4 17.4l1 1M18.4 5.6l-1 1M6.6 17.4l-1 1', moon: 'M19 14.5A8 8 0 019.5 5a7.5 7.5 0 109.5 9.5z',
  more: 'M6 12v.01M12 12v.01M18 12v.01', library: 'M4 6h6l2 2.5h8V19H4z',
  agent: 'M5 8h14v10H5zM12 8V4.5M9 12.5v1.5M15 12.5v1.5M2.5 12v3M21.5 12v3',
  grip: 'M9 6v.01M15 6v.01M9 12v.01M15 12v.01M9 18v.01M15 18v.01', check: 'M5 12.5l4.5 4.5L19 7.5', warn: 'M12 4l9 16H3zM12 10v4.5M12 17v.01', eye: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z', swap: 'M4 8h14l-3-3M20 16H6l3 3', file: 'M6 3h8l4 4v14H6zM14 3v4h4',
}
export const Icon = ({ n, s = 18 }: { n: string; s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={n === 'grip' || n === 'more' ? 2.6 : 1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[n]} /></svg>
export const Logo = ({ s = 24 }: { s?: number }) => <svg width={s} height={s} viewBox="0 0 24 24" aria-hidden fill="none" strokeLinecap="round" strokeLinejoin="round"><path d="M4 18.5h6.5v-12H20" stroke="var(--marker)" strokeWidth="7" /><path d="M4 18.5h6.5v-12H20" stroke="var(--on-marker)" strokeWidth="2" /></svg>
