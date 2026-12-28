let ctx: AudioContext | null = null;
export const sound = { on: false };
function tone(freq: number, len: number, gain: number, type: OscillatorType = 'sine', slide = 1) {
  if (!sound.on) return;
  try {
    ctx ??= new AudioContext(); void ctx.resume();
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(freq * slide, t + len);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
  } catch { /* audio is optional */ }
}
export const ping = () => tone(1180, 0.5, 0.012, 'sine', 0.94);
export const sweepTick = () => tone(210, 0.9, 0.018, 'sine', 0.7);
export const alertTone = () => { tone(660, 0.18, 0.05, 'triangle'); setTimeout(() => tone(880, 0.3, 0.05, 'triangle'), 160); };
