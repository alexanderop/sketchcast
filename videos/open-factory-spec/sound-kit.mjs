// Original, sample-free Foley. Each instrument returns a mono buffer at 48 kHz.
export const rate = 48000;
const tau = 2 * Math.PI;
const buffer = seconds => new Float32Array(Math.ceil(seconds * rate));

function noise(seed) {
  let state = seed + 137;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2147483648 - 1;
  };
}

function layer(out, start, duration, sample) {
  const offset = Math.round(start * rate);
  const count = Math.min(out.length - offset, Math.ceil(duration * rate));
  for (let i = 0; i < count; i++) {
    out[i + offset] += sample(i / rate) * Math.min(1, (count - i) / 140);
  }
}

// The impact excites a few short, irregular resonances in the casing.
function impact(out, start, hz, decay, gain, seed) {
  const random = noise(seed);
  let low = 0;
  layer(out, start, decay * 6, t => {
    low += 0.39 * (random() - low);
    const phase = tau * hz * (t + .0007 * (1 - Math.exp(-t * 210)));
    const body = Math.sin(phase) + .42 * Math.sin(phase * 2.67) + .23 * Math.sin(phase * 4.12);
    return gain * Math.min(1, t * 1700) *
      (body * Math.exp(-t / decay) + low * 1.65 * Math.exp(-t * 290));
  });
}

export function touch(kind, seed = 0) {
  const out = buffer(.35);
  const pitch = 1 + .045 * noise(seed * 227)();
  if (kind === 'switch') {
    impact(out, 0, 890, .006, .45, seed);
    impact(out, .029, 341, .014, 1, seed+8);
    impact(out, .04, 680, .006, .22, seed+4);
  } else if (kind === 'mouse') {
    impact(out, 0, 1220, .004, .75, seed);
    impact(out, .047, 732, .007, .49, seed+8);
  } else if (kind === 'type') {
    [.0, .089, .151, .262].forEach((t,i) => {
      impact(out,t,[490,370,610,403][i],.01,[1,.61,.8,.67][i],i+seed);
      impact(out,t+.038,990,.004,.26,i+8);
    });
  } else {
    impact(out, 0, 292 * pitch, .028, .87, seed);
    impact(out, .003, 611 * pitch, .013, .42, seed+5);
  }
  return out;
}

// Air and textured graphite, with a different pressure curve on each stroke.
export function brush(seconds, seed, paper = false) {
  const out = buffer(seconds), random = noise(seed);
  let slow = 0, fast = 0, pressure = 0;
  layer(out, 0, seconds, t => {
    const u = t / seconds;
    const input = random();
    slow += .036 * (input - slow);
    fast += (paper ? .11 + .07 * u : .35 + .14 * u) * (input - fast);
    pressure += .003 * (random() - pressure);
    const texture = paper ? 1 : .86 + .21 * Math.sin(32*u) + 3 * pressure;
    return (fast - slow) * texture * Math.sin(Math.PI * u) ** 1.55;
  });
  return out;
}

// Felt-damped strings. Upper partials fade faster than the fundamental.
export function strings(notes) {
  const out = buffer(notes.at(-1)[0] + 1.65);
  for (const [at, midi, level] of notes) {
    const hz = 440 * 2 ** ((midi - 69) / 12);
    impact(out, at, hz * .77, .018, level * .17, midi);
    for (const [i, weight] of [1,.41,.16,.085,.03].entries()) {
      const k = i + 1, omega = tau * hz * k * (1 + k*k*.00006);
      layer(out, at, 1.6, t => level * weight * (1 - Math.exp(-t*105)) *
        Math.exp(-t * (4 + 2.6*i)) * (.76*Math.sin(omega*t) + .24*Math.sin(omega*t*1.003)));
    }
  }
  return out;
}
