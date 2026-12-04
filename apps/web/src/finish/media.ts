import {
  defaults,
  duration,
  frame,
  locate,
  sample,
  type Cut,
  type Layer,
  type Point,
  type Property,
  type Sound,
} from "./model.ts";

function once(el: HTMLMediaElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const clean = () => {
      el.removeEventListener(event, ok);
      el.removeEventListener("error", fail);
    };
    const ok = () => {
      clean();
      resolve();
    };
    const fail = () => {
      clean();
      reject(Error(el.error?.message ?? "Cannot read media"));
    };
    el.addEventListener(event, ok);
    el.addEventListener("error", fail);
  });
}
async function movie(url: string) {
  const v = document.createElement("video");
  v.muted = true;
  v.playsInline = true;
  v.preload = "auto";
  const ready = once(v, "loadeddata");
  v.src = url;
  await ready;
  return v;
}
async function position(v: HTMLVideoElement, t: number, playing: boolean) {
  const target = Math.min(Math.max(0, v.duration - 0.015), Math.max(0, t));
  if (!playing) v.pause();
  if (Math.abs(v.currentTime - target) > (playing ? 0.09 : 0.012)) {
    const ready = once(v, "seeked");
    v.currentTime = target;
    await ready;
  }
  if (playing && v.paused && target < v.duration - 0.025) await v.play();
}
export class Compositor {
  readonly base: HTMLVideoElement;
  readonly canvas: HTMLCanvasElement;
  readonly assetUrl: (path: string) => string;
  private constructor(
    base: HTMLVideoElement,
    canvas: HTMLCanvasElement,
    assetUrl: (path: string) => string,
  ) {
    this.base = base;
    this.canvas = canvas;
    this.assetUrl = assetUrl;
  }
  private assets = new Map<Layer, Promise<HTMLImageElement | HTMLVideoElement>>();
  static async open(url: string, canvas: HTMLCanvasElement, assetUrl: (path: string) => string) {
    const v = await movie(url);
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    return new Compositor(v, canvas, assetUrl);
  }
  pause() {
    this.base.pause();
    for (const asset of this.assets.values())
      void asset
        .then((el) => {
          if (el instanceof HTMLVideoElement) el.pause();
        })
        .catch(() => {});
  }
  private asset(l: Layer) {
    let a = this.assets.get(l);
    if (!a) {
      a =
        l.kind === "video"
          ? movie(this.assetUrl(l.content))
          : (async () => {
              const img = new Image();
              img.src = this.assetUrl(l.content);
              await img.decode();
              return img;
            })();
      this.assets.set(l, a);
    }
    return a;
  }
  async draw(cut: Cut, t: number, playing = false) {
    const pos = locate(cut.segments, t),
      segment = cut.segments[pos.i]!;
    await position(
      this.base,
      pos.source,
      playing &&
        pos.local >= (segment.lead ?? 0) &&
        pos.local < (segment.lead ?? 0) + segment.to - segment.from - frame,
    );
    const g = this.canvas.getContext("2d")!,
      w = this.canvas.width,
      h = this.canvas.height;
    g.fillStyle = "#101014";
    g.fillRect(0, 0, w, h);
    const active = cut.layers.filter((l) => t >= l.start && t < l.end);
    const value = (l: Layer, p: Property) => sample(l.keys[p], t, defaults[p]);
    const transform = (l: Layer) => {
      g.translate((value(l, "x") * w) / 100, (value(l, "y") * h) / 100);
      g.rotate((value(l, "rotation") * Math.PI) / 180);
      g.globalAlpha = Math.max(0, Math.min(1, value(l, "opacity") / 100));
    };
    const camera = active.findLast((l) => l.kind === "camera");
    g.save();
    if (camera) {
      transform(camera);
      const scale = value(camera, "size") / 100;
      g.scale(scale, scale);
      g.drawImage(this.base, -w / 2, -h / 2, w, h);
    } else g.drawImage(this.base, 0, 0, w, h);
    g.restore();
    for (const l of active) {
      if (l.kind === "camera") continue;
      const size = Math.max(1, (w * value(l, "size")) / 100);
      g.save();
      try {
        transform(l);
        if (l.kind === "blur") {
          g.beginPath();
          l.polygon.forEach((p, i) =>
            i ? g.lineTo(p.x * size, p.y * size) : g.moveTo(p.x * size, p.y * size),
          );
          g.closePath();
          g.clip();
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.filter = "blur(" + Math.max(8, w / 80) + "px)";
          g.drawImage(this.canvas, 0, 0);
        } else if (l.kind === "label") {
          g.font = "bold " + Math.max(12, size / 6) + "px sans-serif";
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.lineWidth = size / 40;
          g.strokeStyle = "#101014";
          g.strokeText(l.content, 0, 0);
          g.fillStyle = "white";
          g.fillText(l.content, 0, 0);
        } else if (l.kind === "arrow") {
          g.beginPath();
          for (const [i, [x, y]] of [
            [-0.5, -0.04],
            [0.18, -0.04],
            [0.18, -0.16],
            [0.5, 0],
            [0.18, 0.16],
            [0.18, 0.04],
            [-0.5, 0.04],
          ].entries()) {
            if (i) g.lineTo(x! * size, y! * size);
            else g.moveTo(x! * size, y! * size);
          }
          g.closePath();
          g.fillStyle = "#ffd34d";
          g.fill();
        } else {
          const a = await this.asset(l);
          if (a instanceof HTMLVideoElement) await position(a, t - l.start, playing);
          const ratio =
            a instanceof HTMLVideoElement ? a.videoHeight / a.videoWidth : a.height / a.width;
          g.drawImage(a, -size / 2, (-size * ratio) / 2, size, size * ratio);
        }
      } finally {
        g.restore();
      }
    }
  }
  async track(
    cut: Cut,
    l: Layer,
    start: number,
    stop: () => boolean,
    onPoint: (time: number, p: Point) => void,
  ) {
    const c = document.createElement("canvas");
    c.width = 192;
    c.height = Math.round((c.width * this.canvas.height) / this.canvas.width);
    const g = c.getContext("2d", { willReadFrequently: true })!;
    const pixels = async (t: number) => {
      await this.draw({ ...cut, layers: cut.layers.filter((x) => x.kind === "camera") }, t);
      g.drawImage(this.canvas, 0, 0, c.width, c.height);
      return g.getImageData(0, 0, c.width, c.height).data;
    };
    // Follow the patch inside the drawn mask. Its centre can be away from the layer origin.
    const centre = l.polygon.reduce(
      (sum, p) => ({ x: sum.x + p.x / l.polygon.length, y: sum.y + p.y / l.polygon.length }),
      { x: 0, y: 0 },
    );
    const offset = (time: number) => {
      const angle = (sample(l.keys.rotation, time, 0) * Math.PI) / 180;
      const scale = (sample(l.keys.size, time, 30) * c.width) / 100;
      return {
        x: scale * (centre.x * Math.cos(angle) - centre.y * Math.sin(angle)),
        y: scale * (centre.x * Math.sin(angle) + centre.y * Math.cos(angle)),
      };
    };
    const initial = offset(start);
    let prev = await pixels(start),
      x = Math.round((sample(l.keys.x, start, 50) * c.width) / 100 + initial.x),
      y = Math.round((sample(l.keys.y, start, 50) * c.height) / 100 + initial.y);
    const clamp = (x: number, limit: number) => Math.max(0, Math.min(limit - 1, x));
    for (let t = start + 0.12; t < Math.min(l.end, duration(cut)) && !stop(); t += 0.12) {
      const next = await pixels(t);
      let best = Infinity,
        dx = 0,
        dy = 0;
      for (let j = -9; j <= 9; j++)
        for (let i = -9; i <= 9; i++) {
          let cost = (i * i + j * j) * 2;
          for (let v = -5; v <= 5; v += 2)
            for (let u = -5; u <= 5; u += 2) {
              const a = 4 * (clamp(y + v, c.height) * c.width + clamp(x + u, c.width)),
                b = 4 * (clamp(y + v + j, c.height) * c.width + clamp(x + u + i, c.width));
              for (let k = 0; k < 3; k++) cost += Math.abs(prev[a + k]! - next[b + k]!);
            }
          if (cost < best) {
            best = cost;
            dx = i;
            dy = j;
          }
        }
      if (best > 6500) break;
      x = clamp(x + dx, c.width);
      y = clamp(y + dy, c.height);
      const delta = offset(t);
      onPoint(t, { x: (100 * (x - delta.x)) / c.width, y: (100 * (y - delta.y)) / c.height });
      prev = next;
    }
  }
}
export class Mixer {
  readonly context = new AudioContext();
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private sources: AudioBufferSourceNode[] = [];
  buffer(src: string) {
    let pending = this.buffers.get(src);
    if (!pending) {
      pending = (async () => {
        const res = await fetch(src);
        if (!res.ok) throw Error("Cannot load audio");
        return this.context.decodeAudioData(await res.arrayBuffer());
      })();
      this.buffers.set(src, pending);
    }
    return pending;
  }
  stop() {
    for (const n of this.sources) {
      n.stop();
      n.disconnect();
    }
    this.sources = [];
  }
  async play(sounds: Sound[], from: number, destination: AudioNode) {
    await this.context.resume();
    await Promise.all(sounds.map((s) => this.buffer(s.src)));
    const origin = this.context.currentTime;
    for (const s of sounds) {
      const elapsed = Math.max(0, from - s.start),
        remaining = s.length - elapsed;
      if (remaining <= 0) continue;
      const start = origin + Math.max(0, s.start - from),
        source = this.context.createBufferSource();
      source.buffer = await this.buffer(s.src);
      source.playbackRate.value = s.rate;
      const gain = this.context.createGain(),
        values = new Float32Array(Math.max(2, Math.ceil(remaining * 30) + 1));
      for (let i = 0; i < values.length; i++)
        values[i] = s.volume * sample(s.gain, elapsed + (remaining * i) / (values.length - 1), 1);
      gain.gain.setValueCurveAtTime(values, start, remaining);
      source.connect(gain);
      gain.connect(destination);
      source.addEventListener("ended", () => gain.disconnect());
      source.start(start, s.offset + elapsed * s.rate, remaining * s.rate);
      this.sources.push(source);
    }
    return origin;
  }
}
