// All sound is synthesized with WebAudio (no files, no licences). Both channels start off and only a tap turns them on.
let ctx = null;
const on = { sfx: false, music: false };
let timer = null;

const ac = () => {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
};
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);

function bell(midi, t, { vol = 0.18, len = 1.1 } = {}) {
  const c = ac();
  for (const [mult, v] of [[1, 1], [2.76, 0.25], [5.4, 0.08]]) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = "sine";
    o.frequency.value = hz(midi) * mult;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol * v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len / mult ** 0.5);
    o.connect(g).connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.1);
  }
}

function noise(t, len, from, to, vol) {
  const c = ac();
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf;
  f.type = "bandpass";
  f.Q.value = 1.5;
  f.frequency.setValueAtTime(from, t);
  f.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.value = vol;
  src.connect(f).connect(g).connect(c.destination);
  src.start(t);
}

export const sfx = {
  tick() { if (on.sfx) bell(88, ac().currentTime, { vol: 0.08, len: 0.25 }); },
  jingle() { if (on.sfx) { const t = ac().currentTime; [84, 88, 91, 96, 91, 96].forEach((m, i) => bell(m, t + i * 0.07, { vol: 0.1, len: 0.5 })); } },
  rip() {
    if (!on.sfx) return;
    const t = ac().currentTime;
    noise(t, 0.35, 1200, 5000, 0.5);
    noise(t + 0.18, 0.3, 800, 4000, 0.35);
    [72, 76, 79, 84, 88].forEach((m, i) => bell(m, t + 0.45 + i * 0.09, { vol: 0.16, len: 1.4 }));
  },
  oops() { if (on.sfx) { const t = ac().currentTime; bell(60, t, { vol: 0.15, len: 0.4 }); bell(57, t + 0.12, { vol: 0.15, len: 0.5 }); } },
};

// Jingle Bells (public domain) as a music box: [midi, eighths]
const E = 76, G = 79, C = 72, D = 74, F = 77, A = 69, B = 71;
const SONG = [[E, 2], [E, 2], [E, 4], [E, 2], [E, 2], [E, 4], [E, 2], [G, 2], [C, 3], [D, 1], [E, 8],
  [F, 2], [F, 2], [F, 3], [F, 1], [F, 2], [E, 2], [E, 2], [E, 1], [E, 1], [E, 2], [D, 2], [D, 2], [E, 2], [D, 4], [G, 4]];
const EIGHTH = 0.2;

function loopMusic() {
  let t = ac().currentTime + 0.1;
  for (const [m, n] of SONG) { bell(m, t, { vol: 0.12, len: 1.2 }); t += n * EIGHTH; }
  timer = setTimeout(loopMusic, (t - ac().currentTime - 0.3) * 1000 + 1200);
}

export function setChannel(name, value) {
  on[name] = value;
  if (name === "music") {
    clearTimeout(timer);
    timer = null;
    if (value) loopMusic();
  }
  if (name === "sfx" && value) sfx.jingle();
  if (name === "music" && !value && ctx) { ctx.close(); ctx = null; if (on.sfx) ac(); }
}
export const isOn = (name) => on[name];
