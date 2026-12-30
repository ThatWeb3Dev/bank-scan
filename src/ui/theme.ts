import type { Marker } from '../lib/analytics';
export type Theme = 'dark' | 'light';
/** Canvas cannot read CSS variables, so its colours live here.
 * The radar and the graph are dark instruments in both modes; they match the .deep colours in style.css. */
const scope = {
  mark: { red: '#ff4457', orange: '#ff8c2e', yellow: '#f4cc45', cyan: '#33e5e0', green: '#1fd48b', grey: '#81918f' } as Record<Marker, string>,
  halo: '#021f1e', label: '#effffe', labelDim: '#a9bbb9', hollow: '#001a10', select: '#eafffe', glow: ['77', '44'],
  sea: '#04302f', continent: '#0a4643', land: 'rgba(12,92,87,.42)', grid: 'rgba(110,215,208,.09)', globeGrid: 'rgba(70,170,165,.13)', rim: 'rgba(51,229,224,.5)',
  state: 'rgba(120,220,213,.28)', coast: 'rgba(51,229,224,.75)', ring: 'rgba(90,235,229,.26)', ringText: 'rgba(127,190,186,.75)', centre: 'rgba(51,229,224,.5)', tick: 'rgba(170,215,211,.55)',
  beam: '51,229,224', beamA: 0.2, beamLine: 'rgba(150,255,250,.75)', dot: (v: number) => `rgba(${Math.round(34 + 150 * v)},${Math.round(158 + 97 * v)},${Math.round(152 + 98 * v)},${(0.5 + 0.5 * v).toFixed(2)})`,
  edge: 'rgba(110,190,185,.24)', edgeHot: '#33e5e0', spark: 'rgba(120,230,225,.6)', sparkHot: '#d8fffd', node: '#04302f', nodeText: '#e2f3f1',
  kind: { bank: '#33e5e0', network: '#1fd48b', vendor: '#b69cff', infra: '#7fb4ff', service: '#9fb3b0' }, sev: { critical: '#ff4457', high: '#ff8c2e', medium: '#f4cc45', low: '#7fa5a2' },
};
export const paint = { c: scope };
export function applyTheme(t: Theme) { document.documentElement.dataset.look = t; document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'light' ? '#04302f' : '#010d0c'); dispatchEvent(new Event('bankscan:look')); }
