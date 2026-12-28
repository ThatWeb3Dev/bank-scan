import type { Marker } from '../lib/analytics';
export type Theme = 'dark' | 'light';
/** Canvas cannot read CSS variables, so its colours live here. The matching page colours are at the top of style.css. */
const dark = {
  mark: { red: '#ff4457', orange: '#ff8c2e', yellow: '#f4cc45', cyan: '#33e5e0', green: '#1fd48b', grey: '#81918f' } as Record<Marker, string>,
  halo: '#000', label: '#effffe', labelDim: '#a9bbb9', hollow: '#001a10', select: '#eafffe', glow: ['77', '44'],
  sea: '#04100f', continent: '#0a1f1e', land: 'rgba(10,40,38,.5)', grid: 'rgba(70,170,165,.10)', globeGrid: 'rgba(70,170,165,.13)', rim: 'rgba(51,229,224,.5)',
  state: 'rgba(90,190,184,.26)', coast: 'rgba(51,229,224,.75)', ring: 'rgba(51,229,224,.24)', ringText: 'rgba(127,190,186,.75)', centre: 'rgba(51,229,224,.5)', tick: 'rgba(170,215,211,.55)',
  beam: '51,229,224', beamA: 0.2, beamLine: 'rgba(150,255,250,.75)', dot: (v: number) => `rgba(${Math.round(34 + 150 * v)},${Math.round(158 + 97 * v)},${Math.round(152 + 98 * v)},${(0.5 + 0.5 * v).toFixed(2)})`,
  edge: 'rgba(110,190,185,.24)', edgeHot: '#33e5e0', spark: 'rgba(120,230,225,.6)', sparkHot: '#d8fffd', node: '#03100f', nodeText: '#e2f3f1',
  kind: { bank: '#33e5e0', network: '#1fd48b', vendor: '#b69cff', infra: '#7fb4ff', service: '#9fb3b0' }, sev: { critical: '#ff4457', high: '#ff8c2e', medium: '#f4cc45', low: '#7fa5a2' },
};
const light: typeof dark = {
  mark: { red: '#c8203c', orange: '#d9641a', yellow: '#d9a80f', cyan: '#008587', green: '#12804e', grey: '#6d827d' },
  halo: '#f1f6ef', label: '#0b2625', labelDim: '#3f5f5b', hollow: '#eef5ee', select: '#0b2625', glow: ['50', '2a'],
  sea: '#c6d8d3', continent: '#b3c9c1', land: 'rgba(238,244,234,.92)', grid: 'rgba(0,95,97,.13)', globeGrid: 'rgba(0,95,97,.16)', rim: 'rgba(0,95,97,.6)',
  state: 'rgba(0,95,97,.3)', coast: 'rgba(0,90,92,.85)', ring: 'rgba(0,95,97,.34)', ringText: 'rgba(11,70,70,.85)', centre: 'rgba(0,95,97,.7)', tick: 'rgba(11,60,58,.6)',
  beam: '0,133,135', beamA: 0.3, beamLine: 'rgba(0,95,97,.85)', dot: (v) => `rgba(0,${Math.round(125 - 45 * v)},${Math.round(122 - 40 * v)},${(0.26 + 0.7 * v).toFixed(2)})`,
  edge: 'rgba(11,80,78,.34)', edgeHot: '#00686a', spark: 'rgba(0,104,106,.6)', sparkHot: '#00686a', node: '#eef4ea', nodeText: '#0b2625',
  kind: { bank: '#008587', network: '#12804e', vendor: '#6a45b8', infra: '#2b62b5', service: '#5d736f' }, sev: { critical: '#c8203c', high: '#d9641a', medium: '#d9a80f', low: '#5f807b' },
};
export const paint = { c: dark, theme: 'dark' as Theme };
export function applyTheme(t: Theme) { paint.theme = t; paint.c = t === 'light' ? light : dark; document.documentElement.dataset.look = t; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#dce6de' : '#000000'); dispatchEvent(new Event('bankscan:look')); }
