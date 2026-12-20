// Synthesised sound: engine, wind, chimes and thuds from WebAudio
// oscillators and filtered noise. No audio files, nothing to load.

export function makeAudio() {
  let ctx = null, master = null, engineOsc = null, engineGain = null;
  let windSrc = null, windGain = null, windFilter = null;
  let muted = false;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);

    // Engine: a low sawtooth through a muffling filter, pitch by throttle.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 62;
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc.connect(engineFilter).connect(engineGain).connect(master);
    engineOsc.start();

    // Wind: looped noise, louder and brighter with airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    windSrc = ctx.createBufferSource();
    windSrc.buffer = buffer;
    windSrc.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 600;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windFilter).connect(windGain).connect(master);
    windSrc.start();
    return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.22, when = 0, glideTo = null) {
    if (!ensure()) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(gain).connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  return {
    unlock() { ensure(); },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : 0.5;
    },
    get muted() { return muted; },
    // Continuous engine/wind bed, called every frame while flying.
    bed(throttle, speed, flying) {
      if (!ctx) return;
      const t = ctx.currentTime;
      engineOsc.frequency.setTargetAtTime(52 + throttle * 88, t, 0.08);
      engineGain.gain.setTargetAtTime(flying ? 0.028 + throttle * 0.05 : 0, t, 0.1);
      windFilter.frequency.setTargetAtTime(380 + speed * 9, t, 0.1);
      windGain.gain.setTargetAtTime(flying ? Math.min(0.11, speed / 900) : 0, t, 0.12);
    },
    ring(centre) {
      tone(centre ? 1318 : 1046, 0.35, 'sine', 0.24);
      tone(centre ? 1975 : 1568, 0.45, 'sine', 0.18, 0.07);
    },
    thud() { tone(72, 0.4, 'sine', 0.5, 0, 38); },
    crash() {
      tone(120, 0.9, 'sawtooth', 0.3, 0, 30);
      tone(58, 1.1, 'sine', 0.55, 0, 26);
    },
    stallBeep() { tone(880, 0.14, 'square', 0.07); },
    click() { tone(660, 0.07, 'triangle', 0.14); },
    fanfare() {
      [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.5, 'triangle', 0.22, i * 0.13));
    },
  };
}
