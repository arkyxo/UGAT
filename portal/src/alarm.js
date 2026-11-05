let ctx = null;
let osc = null;
let osc2 = null;
let lfo = null;
let gain = null;
let enabled = false;
let wanted = false;
let testing = false;

function ensureCtx() {
  if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function startSound() {
  try {
    const c = ensureCtx();
    osc = c.createOscillator();
    osc2 = c.createOscillator();
    gain = c.createGain();
    lfo = c.createOscillator();
    const lfoGain = c.createGain();
    osc.type = "sawtooth";
    osc.frequency.value = 950;
    osc2.type = "sawtooth";
    osc2.frequency.value = 945;
    lfo.type = "sine";
    lfo.frequency.value = 0.35;
    lfoGain.gain.value = 420;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfoGain.connect(osc2.frequency);
    gain.gain.value = 0.12;
    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(c.destination);
    osc.start();
    osc2.start();
    lfo.start();
  } catch {
    stopSound();
  }
}

function stopSound() {
  try { osc?.stop(); } catch {}
  try { osc2?.stop(); } catch {}
  try { lfo?.stop(); } catch {}
  try { osc?.disconnect(); osc2?.disconnect(); lfo?.disconnect(); gain?.disconnect(); } catch {}
  osc = osc2 = lfo = gain = null;
}

function sync() {
  const on = enabled && (wanted || testing);
  if (on && !osc) startSound();
  if (!on) stopSound();
}

export function enableAlarm() {
  try {
    ensureCtx();
    enabled = true;
  } catch {
    enabled = false;
  }
  sync();
  return enabled;
}

export const alarmEnabled = () => enabled;

export function startAlarm() {
  wanted = true;
  sync();
}

export function stopAlarm() {
  wanted = false;
  testing = false;
  sync();
}

export function testAlarm(ms = 1600) {
  if (!enabled) return;
  testing = true;
  sync();
  setTimeout(() => { testing = false; sync(); }, ms);
}

export const alarmRinging = () => Boolean(osc);
