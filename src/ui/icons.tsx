const P: Record<string, string> = {
  overview: 'M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z',
  'live-radar': 'M12 3a9 9 0 1 0 9 9M12 7.5a4.5 4.5 0 1 0 4.5 4.5M12 12l7-7',
  incidents: 'M12 4 21 19.5H3zM12 10v4.5M12 17v.2',
  banks: 'M3.5 9.5 12 4l8.5 5.5zM5.5 10v7M10 10v7M14 10v7M18.5 10v7M3.5 20h17',
  'threat-index': 'M4 17a8.5 8.5 0 1 1 16 0M12 15l4-5M12 15.2v.1',
  graph: 'M6 7.5a2 2 0 1 0 0-.1M18 6a2 2 0 1 0 0-.1M13 18a2 2 0 1 0 0-.1M7.8 8.4l3.6 7.8M8 7l6-1M15.4 7.6l-1.8 8.4',
  newsroom: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M7 9h7M7 12.5h7M7 16h4',
  analyst: 'M4 5h16v11h-8l-4.5 4V16H4zM9 10.5h.1M12 10.5h.1M15 10.5h.1',
  reports: 'M6 3.5h8l4 4V20.5H6zM14 3.5v4h4M9 12h6M9 15.5h6',
  alerts: 'M6.5 16V11a5.5 5.5 0 0 1 11 0v5l1.5 2H5zM10.5 20.5h3',
  preferences: 'M4 7h9M17 7h3M15 5v4M4 12h3M11 12h9M9 10v4M4 17h9M17 17h3M15 15v4',
  search: 'M10.5 4a6.5 6.5 0 1 0 .1 0M15.4 15.4 20 20', sun: 'M12 8a4 4 0 1 0 .1 0M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z', sound: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11', mute: 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  full: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', arrow: 'M5 12h14M13 6l6 6-6 6',
};
export const Icon = ({ n, size = 20 }: { n: string; size?: number }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[n]} /></svg>;
