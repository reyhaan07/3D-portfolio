// Synthesised jet engine: filtered brown-noise rumble plus a turbine whine, driven
// by the throttle. Off by default; it starts only after the visitor turns it on
// (browsers require a user gesture before audio can play anyway).

export function createEngineAudio() {
  let ctx = null;
  let master = null;
  let rumble = null;
  let roar = null;
  let whine = null;
  let whineGain = null;
  let on = false;

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);

    // Two seconds of brown noise, looped.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      data[i] = last * 3.5;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    noise.loop = true;

    rumble = ctx.createBiquadFilter();
    rumble.type = 'lowpass';
    rumble.frequency.value = 260;
    rumble.Q.value = 0.7;
    roar = ctx.createBiquadFilter();
    roar.type = 'bandpass';
    roar.frequency.value = 900;
    roar.Q.value = 0.6;
    const roarGain = ctx.createGain();
    roarGain.gain.value = 0.35;
    noise.connect(rumble).connect(master);
    noise.connect(roar).connect(roarGain).connect(master);

    whine = ctx.createOscillator();
    whine.type = 'sawtooth';
    whine.frequency.value = 520;
    const whineFilter = ctx.createBiquadFilter();
    whineFilter.type = 'bandpass';
    whineFilter.frequency.value = 2400;
    whineFilter.Q.value = 8;
    whineGain = ctx.createGain();
    whineGain.gain.value = 0.012;
    whine.connect(whineFilter).connect(whineGain).connect(master);

    noise.start();
    whine.start();
  }

  return {
    get on() {
      return on;
    },
    async toggle(force) {
      const next = force ?? !on;
      if (next && !ctx) build();
      if (!ctx) return on;
      on = next;
      const t = ctx.currentTime;
      if (on) {
        await ctx.resume();
        master.gain.cancelScheduledValues(t);
        master.gain.setTargetAtTime(0.32, t, 0.4);
      } else {
        master.gain.cancelScheduledValues(t);
        master.gain.setTargetAtTime(0, t, 0.15);
        setTimeout(() => !on && ctx.suspend(), 600);
      }
      return on;
    },
    /** @param t telemetry from the experience (throttle, boost) */
    update(t) {
      if (!on || !ctx) return;
      const now = ctx.currentTime;
      const thr = Math.min(1.5, t.throttle);
      rumble.frequency.setTargetAtTime(180 + thr * 220 + t.boost * 260, now, 0.12);
      roar.frequency.setTargetAtTime(600 + thr * 500 + t.boost * 900, now, 0.12);
      whine.frequency.setTargetAtTime(420 + thr * 260 + t.boost * 180, now, 0.2);
      whineGain.gain.setTargetAtTime(0.008 + thr * 0.008, now, 0.2);
      master.gain.setTargetAtTime(0.22 + thr * 0.1 + t.boost * 0.18, now, 0.15);
    },
    dispose() {
      ctx?.close();
    },
  };
}
