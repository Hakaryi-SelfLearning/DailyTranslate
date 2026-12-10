/**
 * Short wooden "thunk" for the ink stamp, synthesized with Web Audio (no asset files).
 */
let sharedCtx: AudioContext | null = null;

export function playStampSound(volume = 0.5): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedCtx) sharedCtx = new AudioCtx();
    const ctx = sharedCtx;
    if (ctx.state === "suspended") void ctx.resume();
    const now = ctx.currentTime;

    const out = ctx.createGain();
    out.gain.value = volume;
    out.connect(ctx.destination);

    // Low body thump (pitch drop)
    const osc = ctx.createOscillator();
    osc.type = "sine";
    osc.frequency.setValueAtTime(170, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.16);
    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.exponentialRampToValueAtTime(0.9, now + 0.008);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(oscGain).connect(out);
    osc.start(now);
    osc.stop(now + 0.25);

    // Short filtered noise click (wood/paper contact)
    const len = Math.floor(ctx.sampleRate * 0.06);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1400;
    bp.Q.value = 0.8;
    const noiseGain = ctx.createGain();
    noiseGain.gain.value = 0.45;
    noise.connect(bp).connect(noiseGain).connect(out);
    noise.start(now);
  } catch {
    // Audio is a nice-to-have; ignore failures
  }
}
