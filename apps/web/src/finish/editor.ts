import "./finish.css";
import * as S from "effect/Schema";
import { Compositor, Mixer } from "./media.ts";
import {
  defaults,
  duration,
  frame,
  key,
  layerAt,
  locate,
  put,
  sample,
  span,
  split,
  type Cut,
  type Key,
  type Layer,
  type Point,
  type Property,
} from "./model.ts";

const mount = document.getElementById("app")!;
const name = decodeURIComponent(location.pathname.slice("/finish/".length));
function el<T extends keyof HTMLElementTagNameMap>(tag: T, text = "") {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
}
const notice = el("output");
notice.setAttribute("aria-live", "polite");
function report(error: unknown) {
  notice.textContent = error instanceof Error ? error.message : String(error);
}
function button(text: string, run: () => unknown) {
  const b = el("button", text);
  b.type = "button";
  b.addEventListener("click", () => {
    try {
      Promise.resolve(run()).catch(report);
    } catch (e) {
      report(e);
    }
  });
  return b;
}
function label(text: string, input: HTMLElement) {
  const l = el("label", text);
  l.append(input);
  return l;
}
function select<T extends string>(options: readonly T[], current: T, change: (v: T) => void) {
  const s = el("select");
  for (const value of options) s.add(new Option(value, value));
  s.value = current;
  s.addEventListener("change", () => change(s.value as T));
  return s;
}
function numeric(
  text: string,
  value: number,
  change: (v: number) => void,
  min = -10000,
  max = 10000,
) {
  const n = el("input");
  n.type = "number";
  n.step = "any";
  n.min = String(min);
  n.max = String(max);
  n.value = String(+value.toFixed(3));
  n.addEventListener("change", () => {
    try {
      if (!n.checkValidity() || !Number.isFinite(n.valueAsNumber))
        throw Error("Enter a valid " + text);
      change(n.valueAsNumber);
    } catch (e) {
      report(e);
    }
  });
  return label(text, n);
}
const manifestSchema = S.Struct({
  title: S.String,
  version: S.Number,
  assets: S.Array(S.String),
  scenes: S.Array(S.Struct({ start: S.Number, duration: S.Number, type: S.String })),
  clips: S.Array(
    S.Struct({
      kind: S.String,
      src: S.String,
      start: S.Number,
      length: S.Number,
      rate: S.Number,
      volume: S.Number,
      offset: S.optionalKey(S.Number),
    }),
  ),
});
const number = S.Finite;
const keys = S.Array(S.Struct({ time: number, value: number, a: number, b: number }));
const editSchema = S.Struct({
  segments: S.NonEmptyArray(
    S.Struct({ from: number, to: number, hold: number, lead: S.optionalKey(number) }),
  ),
  layers: S.Array(
    S.Struct({
      kind: S.Literals(["label", "arrow", "image", "video", "blur", "camera"]),
      content: S.String,
      start: number,
      end: number,
      keys: S.Struct({ x: keys, y: keys, size: keys, opacity: keys, rotation: keys }),
      polygon: S.Array(S.Struct({ x: number, y: number })),
    }),
  ),
  sounds: S.Array(
    S.Struct({
      kind: S.String,
      src: S.String,
      start: number,
      length: number,
      offset: number,
      rate: number,
      volume: number,
      gain: keys,
    }),
  ),
});

async function open() {
  const back = el("a", "← Script editor");
  back.href = "/v/" + encodeURIComponent(name);
  const header = el("header");
  header.append(back, el("h1", "Finishing editor"));
  mount.className = "finish";
  mount.append(header, notice);
  const res = await fetch("/api/videos/" + encodeURIComponent(name) + "/finish");
  const payload = await res.json();
  if (!res.ok) throw Error(payload.error);
  const source = S.decodeUnknownSync(manifestSchema)(payload);
  const storage = "sketchcast.finish.v1/" + name + "/" + source.version;
  const cut: Cut = {
    segments: source.scenes.map((s) => ({ from: s.start, to: s.start + s.duration, hold: 0 })),
    layers: [],
    sounds: source.clips.map((s) => ({ ...s, offset: s.offset ?? 0, gain: [] })),
  };
  const saved = localStorage.getItem(storage);
  if (saved) {
    S.decodeUnknownSync(editSchema)(JSON.parse(saved));
    Object.assign(cut, JSON.parse(saved));
  }
  const canvas = el("canvas");
  canvas.setAttribute("aria-label", "Composition preview");
  const stage = el("section");
  stage.className = "finish-stage";
  const media = "/media/" + encodeURIComponent(name);
  const renderer = await Compositor.open(
    media + "/video?v=" + source.version,
    canvas,
    (path) => media + "/file/" + path.split("/").map(encodeURIComponent).join("/"),
  );
  const mixer = new Mixer();
  let t = 0,
    segment = 0,
    layer = -1,
    sound = -1,
    property: Property = "x",
    playing = false,
    tracking = false,
    drawing = false;
  let ripple = true;
  let points: Point[] = [],
    timer = 0,
    token = 0,
    recording = false;
  let drawingFrame: Promise<void> = Promise.resolve();
  const undo: string[] = [],
    redo: string[] = [];
  let snapshot = JSON.stringify(cut);
  const clock = el("output");
  const seek = el("input");
  seek.type = "range";
  seek.step = String(frame);
  seek.min = "0";
  seek.setAttribute("aria-label", "Playhead");
  const tracks = el("section"),
    inspector = el("aside"),
    transport = el("nav");
  const grid = el("main");
  grid.append(stage, inspector);
  stage.append(canvas, transport);
  mount.append(grid, tracks);
  function paint() {
    const id = ++token;
    drawingFrame = drawingFrame.catch(report).then(async () => {
      if (id === token) await renderer.draw(cut, t, playing);
    });
    return drawingFrame;
  }
  function displayTime() {
    tracks.style.setProperty("--playhead", (100 * t) / duration(cut) + "%");
    clock.textContent = t.toFixed(2) + " / " + duration(cut).toFixed(2) + " s";
    seek.max = String(duration(cut));
    seek.value = String(t);
  }
  function go(value: number) {
    if (playing || tracking) return;
    t = Math.min(duration(cut), Math.max(0, value));
    displayTime();
    void paint().catch(report);
    panel();
  }
  function commit() {
    const next = JSON.stringify(cut);
    if (next !== snapshot) {
      undo.push(snapshot);
      if (undo.length > 75) undo.shift();
      redo.length = 0;
      snapshot = next;
      localStorage.setItem(storage, next);
    }
    refresh();
  }
  function history(from: string[], to: string[]) {
    const value = from.pop();
    if (!value) return;
    to.push(snapshot);
    Object.assign(cut, JSON.parse(value));
    snapshot = value;
    localStorage.setItem(storage, value);
    refresh();
  }
  function stop() {
    playing = false;
    mixer.stop();
    renderer.pause();
    cancelAnimationFrame(timer);
  }
  async function play(exporting: boolean) {
    if (tracking || recording) return;
    if (playing) {
      playing = false;
      return;
    }
    const from = exporting || t >= duration(cut) - frame ? 0 : t;
    let recorder: MediaRecorder | undefined,
      stream: MediaStream | undefined,
      blob: Promise<Blob> | undefined;
    const dest = exporting
      ? mixer.context.createMediaStreamDestination()
      : mixer.context.destination;
    try {
      if (exporting) {
        const mime = [
          "video/mp4;codecs=avc1.42001E,mp4a.40.2",
          "video/mp4",
          "video/webm;codecs=vp9,opus",
        ].find((x) => MediaRecorder.isTypeSupported(x));
        if (!mime) throw Error("This browser cannot encode video.");
        stream = canvas.captureStream(30);
        for (const a of (dest as MediaStreamAudioDestinationNode).stream.getAudioTracks())
          stream.addTrack(a);
        recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12000000 });
        const chunks: BlobPart[] = [];
        const r = recorder;
        blob = new Promise((resolve, reject) => {
          r.addEventListener("dataavailable", (e) => {
            if (e.data.size) chunks.push(e.data);
          });
          r.addEventListener("stop", () => resolve(new Blob(chunks, { type: r.mimeType })));
          r.addEventListener("error", () => reject(Error("Encoding failed")));
        });
      }
      playing = true;
      recording = exporting;
      t = from;
      refreshControls();
      await drawingFrame;
      await renderer.draw(cut, t);
      await Promise.all(cut.sounds.map((s) => mixer.buffer(s.src)));
      if (exporting) notice.textContent = "Exporting in real time. Keep this tab visible.";
      recorder?.start(1000);
      const start = await mixer.play(cut.sounds, from, dest);
      await new Promise<void>((resolve, reject) => {
        const tick = async () => {
          try {
            if (!playing) {
              resolve();
              return;
            }
            t = Math.min(duration(cut), from + mixer.context.currentTime - start);
            displayTime();
            await renderer.draw(cut, t, true);
            if (t >= duration(cut)) {
              resolve();
              return;
            }
            timer = requestAnimationFrame(() => void tick());
          } catch (e) {
            reject(e);
          }
        };
        void tick();
      });
      if (recorder) {
        recorder.stop();
        const result = await blob!;
        const url = URL.createObjectURL(result);
        const a = el("a");
        a.href = url;
        a.download = source.title + " - edited." + (result.type.includes("mp4") ? "mp4" : "webm");
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        notice.textContent = "Export complete.";
      }
    } finally {
      if (recorder?.state === "recording") recorder.stop();
      stream?.getTracks().forEach((track) => track.stop());
      stop();
      recording = false;
      refresh();
    }
  }
  const playButton = button("Play", () => play(false)),
    exportButton = button("Export edited video", () => play(true));
  function refreshControls() {
    playButton.textContent = playing ? "Pause" : "Play";
    playButton.disabled = recording || tracking;
    exportButton.disabled = playing || tracking;
    seek.disabled = playing || tracking;
    tools.inert = playing || tracking;
    inspector.inert = playing || tracking;
    tracks.inert = playing || tracking;
    historyButtons.inert = playing || tracking;
  }
  const historyButtons = el("span");
  historyButtons.append(
    button("Undo", () => history(undo, redo)),
    button("Redo", () => history(redo, undo)),
  );
  transport.append(playButton, seek, clock);
  header.append(el("strong", source.title), historyButtons, exportButton);
  seek.addEventListener("input", () => go(+seek.value));
  function refresh() {
    segment = Math.min(segment, cut.segments.length - 1);
    layer = Math.min(layer, cut.layers.length - 1);
    sound = Math.min(sound, cut.sounds.length - 1);
    t = Math.min(t, duration(cut));
    displayTime();
    refreshControls();
    timeline();
    panel();
    void paint().catch(report);
  }
  function timeline() {
    tracks.replaceChildren(el("h2", "Timeline"));
    const total = duration(cut);
    function row(
      title: string,
      items: { name: string; at: number; len: number; pick: () => void; active: boolean }[],
    ) {
      const line = el("div");
      line.className = "finish-track";
      line.append(el("strong", title));
      const lane = el("div");
      lane.className = "finish-lane";
      line.append(lane);
      for (const item of items) {
        const b = button(item.name, item.pick);
        b.title = item.name + " · " + item.at.toFixed(2) + " s";
        b.style.left = (100 * item.at) / total + "%";
        b.style.width = Math.max(0.5, (100 * item.len) / total) + "%";
        b.classList.toggle("selected", item.active);
        lane.append(b);
      }
      tracks.append(line);
    }
    let at = 0;
    row(
      "Picture",
      cut.segments.map((s, i) => {
        const start = at;
        at += span(s);
        return {
          name: "Clip " + (i + 1),
          at: start,
          len: span(s),
          active: segment === i && layer < 0 && sound < 0,
          pick: () => {
            segment = i;
            layer = sound = -1;
            go(start);
            timeline();
          },
        };
      }),
    );
    cut.layers.forEach((l, i) =>
      row("Overlay " + (i + 1), [
        {
          name: l.content || l.kind,
          at: l.start,
          len: l.end - l.start,
          active: layer === i,
          pick: () => {
            layer = i;
            sound = -1;
            go(Math.max(l.start, Math.min(t, l.end - frame)));
            timeline();
          },
        },
      ]),
    );
    for (const kind of new Set(cut.sounds.map((s) => s.kind)))
      row(
        kind,
        cut.sounds.flatMap((s, i) =>
          s.kind !== kind
            ? []
            : [
                {
                  name: kind + " " + (i + 1),
                  at: s.start,
                  len: s.length,
                  active: sound === i,
                  pick: () => {
                    sound = i;
                    layer = -1;
                    go(s.start);
                    timeline();
                  },
                },
              ],
        ),
      );
  }
  function add(kind: Layer["kind"], content = "") {
    const l = layerAt(kind, content, t, Math.max(t + frame, Math.min(t + 3, duration(cut))));
    cut.layers.push(l);
    layer = cut.layers.length - 1;
    sound = -1;
    commit();
  }
  const tools = el("section");
  tools.className = "finish-tools";
  stage.append(tools);
  tools.append(
    button("Split at playhead", () => {
      split(cut, t);
      segment = locate(cut.segments, t).i;
      layer = sound = -1;
      commit();
    }),
  );
  for (const [text, kind] of [
    ["Text", "label"],
    ["Arrow", "arrow"],
    ["Zoom / pan", "camera"],
    ["Blur mask", "blur"],
  ] as const)
    tools.append(button(text, () => add(kind, kind === "label" ? "Label" : "")));
  const assets = [...source.assets];
  const assetPicker = el("select");
  assetPicker.setAttribute("aria-label", "Overlay media");
  function options() {
    assetPicker.replaceChildren(...assets.map((a) => new Option(a, a)));
  }
  options();
  tools.append(
    assetPicker,
    button("Add media overlay", () => {
      const path = assetPicker.value;
      if (!path) throw Error("Import a picture or video first.");
      add(path.startsWith("clips/") ? "video" : "image", path);
    }),
  );
  const upload = el("input");
  upload.type = "file";
  upload.accept = "image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime";
  upload.addEventListener("change", async () => {
    try {
      const file = upload.files?.[0];
      if (!file) return;
      const response = await fetch("/api/videos/" + encodeURIComponent(name) + "/media", {
        method: "POST",
        headers: { "x-filename": file.name },
        body: file,
      });
      if (!response.ok) throw Error("Import failed.");
      const { image } = S.decodeUnknownSync(S.Struct({ image: S.String }))(await response.json());
      if (!assets.includes(image)) assets.push(image);
      options();
      assetPicker.value = image;
      add(image.startsWith("clips/") ? "video" : "image", image);
    } catch (e) {
      report(e);
    }
  });
  tools.append(label("Import overlay", upload));
  function changeKey(list: Key[], time: number, value: number) {
    const existing = list.find((k) => Math.abs(k.time - time) < frame / 2);
    put(list, { ...key(time, value), ...existing, time, value });
    commit();
  }
  function curve(list: Key[], time: number, fallback: number, unit: string) {
    const box = el("div");
    const current = list.findLast((k) => k.time <= time + 0.001);
    box.append(
      numeric(unit, sample(list, time, fallback), (v) => changeKey(list, time, v)),
      button("Add keyframe", () => changeKey(list, time, sample(list, time, fallback))),
    );
    for (const k of list) {
      const entry = button(k.time.toFixed(2) + " s · " + k.value.toFixed(2), () =>
        go(sound >= 0 ? k.time + cut.sounds[sound]!.start : k.time),
      );
      box.append(entry);
    }
    if (current) {
      const graph = el("canvas");
      graph.width = 240;
      graph.height = 80;
      graph.className = "curve";
      graph.setAttribute("aria-label", "Interpolation curve");
      const g = graph.getContext("2d")!;
      g.strokeStyle = "#78dbba";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, 75);
      g.bezierCurveTo(80, 75 - 70 * current.a, 160, 75 - 70 * current.b, 240, 5);
      g.stroke();
      for (const [x, y] of [
        [80, 75 - 70 * current.a],
        [160, 75 - 70 * current.b],
      ]) {
        g.fillStyle = "#ffc965";
        g.beginPath();
        g.arc(x!, y!, 4, 0, Math.PI * 2);
        g.fill();
      }
      graph.title = "Drag either curve handle vertically";
      graph.addEventListener("pointerdown", (e) => graph.setPointerCapture(e.pointerId));
      graph.addEventListener("pointerup", (e) => {
        const r = graph.getBoundingClientRect(),
          handle = (e.clientX - r.left) / r.width < 0.5 ? "a" : "b";
        current[handle] = Math.max(
          -2,
          Math.min(3, (75 - (80 * (e.clientY - r.top)) / r.height) / 70),
        );
        commit();
      });
      box.append(
        graph,
        numeric(
          "Keyframe time (s)",
          current.time,
          (v) => {
            list.splice(list.indexOf(current), 1);
            put(list, { ...current, time: v });
            t = sound >= 0 ? v + cut.sounds[sound]!.start : v;
            commit();
          },
          0,
          sound >= 0 ? cut.sounds[sound]!.length : duration(cut),
        ),
        numeric(
          "Outgoing control",
          current.a,
          (v) => {
            current.a = v;
            commit();
          },
          -2,
          3,
        ),
        numeric(
          "Incoming control",
          current.b,
          (v) => {
            current.b = v;
            commit();
          },
          -2,
          3,
        ),
        button("Delete keyframe", () => {
          list.splice(list.indexOf(current), 1);
          commit();
        }),
      );
    }
    return box;
  }
  function panel() {
    inspector.replaceChildren();
    const l = cut.layers[layer],
      s = cut.sounds[sound];
    if (l) {
      inspector.append(
        el("h2", l.kind === "camera" ? "Picture transform" : l.kind + " overlay"),
        numeric(
          "Start (s)",
          l.start,
          (v) => {
            l.start = v;
            commit();
          },
          0,
          l.end - frame,
        ),
        numeric(
          "End (s)",
          l.end,
          (v) => {
            l.end = v;
            commit();
          },
          l.start + frame,
        ),
      );
      if (l.kind === "label") {
        const txt = el("input");
        txt.value = l.content;
        txt.addEventListener("change", () => {
          l.content = txt.value;
          commit();
        });
        inspector.append(label("Text", txt));
      }
      inspector.append(
        label(
          "Animated property",
          select(Object.keys(defaults) as Property[], property, (v) => {
            property = v;
            panel();
          }),
        ),
        curve(
          l.keys[property],
          t,
          defaults[property],
          property === "rotation" ? "Degrees" : "Percent",
        ),
      );
      if (l.kind === "blur")
        inspector.append(
          button(drawing ? "Finish polygon" : "Draw polygon", () => {
            if (drawing) {
              if (points.length < 3) throw Error("Click at least three points on the picture.");
              l.polygon = points;
              drawing = false;
              commit();
            } else {
              drawing = true;
              points = [];
              notice.textContent =
                "Click the mask corners on the picture, then finish the polygon.";
              panel();
            }
          }),
          button("Track forward", async () => {
            tracking = true;
            refreshControls();
            notice.textContent = "Tracking the mask. Press Escape to stop.";
            let count = 0;
            try {
              await renderer.track(
                cut,
                l,
                Math.max(t, l.start),
                () => !tracking,
                (at, p) => {
                  put(l.keys.x, key(at, p.x));
                  put(l.keys.y, key(at, p.y));
                  count++;
                },
              );
              notice.textContent =
                "Tracked " + count + " positions. Scrub to review and correct any drift.";
            } finally {
              tracking = false;
              commit();
            }
          }),
        );
      inspector.append(
        button("Remove layer", () => {
          cut.layers.splice(layer, 1);
          layer = -1;
          drawing = false;
          commit();
        }),
      );
      return;
    }
    if (s) {
      inspector.append(
        el("h2", s.kind + " audio"),
        numeric(
          "Timeline start (s)",
          s.start,
          (v) => {
            s.start = v;
            commit();
          },
          0,
        ),
        numeric(
          "Source in (s)",
          s.offset,
          (v) => {
            s.offset = v;
            commit();
          },
          0,
        ),
        numeric(
          "Duration (s)",
          s.length,
          (v) => {
            s.length = v;
            commit();
          },
          frame,
        ),
        numeric(
          "Gain",
          s.volume,
          (v) => {
            s.volume = v;
            commit();
          },
          0,
          4,
        ),
      );
      const wave = el("canvas");
      wave.width = 500;
      wave.height = 92;
      wave.className = "wave";
      wave.title = "Drag across the waveform to keep that range";
      inspector.append(wave, el("small", wave.title));
      void mixer
        .buffer(s.src)
        .then((buffer) => {
          if (!wave.isConnected) return;
          const data = buffer.getChannelData(0),
            g = wave.getContext("2d")!;
          g.fillStyle = "#74c9df";
          for (let x = 0; x < wave.width; x++) {
            const first = Math.floor(
              (s.offset + (s.length * s.rate * x) / wave.width) * buffer.sampleRate,
            );
            const samples = Math.max(
              1,
              Math.ceil((s.length * s.rate * buffer.sampleRate) / wave.width),
            );
            let peak = 0;
            for (let i = 0; i < samples; i += Math.max(1, Math.floor(samples / 100)))
              peak = Math.max(peak, Math.abs(data[first + i] ?? 0));
            g.fillRect(x, 46 - peak * 45, 1, Math.max(1, peak * 90));
          }
        })
        .catch(report);
      const frac = (e: PointerEvent) =>
        Math.min(
          1,
          Math.max(0, (e.clientX - wave.getBoundingClientRect().left) / wave.clientWidth),
        );
      let anchor = 0;
      wave.addEventListener("pointerdown", (e) => {
        anchor = frac(e);
        wave.setPointerCapture(e.pointerId);
      });
      wave.addEventListener("pointerup", (e) => {
        const a = Math.min(anchor, frac(e)) * s.length,
          b = Math.max(anchor, frac(e)) * s.length;
        if (b - a < frame) return;
        const initial = sample(s.gain, a, 1);
        s.gain = s.gain.filter((k) => k.time > a).map((k) => ({ ...k, time: k.time - a }));
        put(s.gain, key(0, initial));
        s.offset += a * s.rate;
        s.start += a;
        s.length = b - a;
        commit();
      });
      inspector.append(
        el("h3", "Volume automation"),
        curve(s.gain, Math.max(0, t - s.start), 1, "Gain multiplier"),
      );
      return;
    }
    const clip = cut.segments[segment];
    if (!clip) return;
    const rippleControl = el("input");
    rippleControl.type = "checkbox";
    rippleControl.checked = ripple;
    rippleControl.addEventListener("change", () => {
      ripple = rippleControl.checked;
      panel();
    });
    inspector.append(
      el("h2", "Picture clip " + (segment + 1)),
      label("Ripple picture trims", rippleControl),
      numeric(
        "Source in (s)",
        clip.from,
        (v) => {
          if (!ripple) clip.lead = (clip.lead ?? 0) + v - clip.from;
          clip.from = v;
          commit();
        },
        ripple ? 0 : Math.max(0, clip.from - (clip.lead ?? 0)),
        clip.to - frame,
      ),
      numeric(
        "Source out (s)",
        clip.to,
        (v) => {
          if (!ripple) clip.hold += clip.to - v;
          clip.to = v;
          commit();
        },
        clip.from + frame,
        ripple ? renderer.base.duration : Math.min(renderer.base.duration, clip.to + clip.hold),
      ),
      numeric(
        "Hold final frame (s)",
        clip.hold,
        (v) => {
          clip.hold = v;
          commit();
        },
        0,
      ),
      button("Ripple delete picture", () => {
        if (cut.segments.length < 2) throw Error("Keep one picture clip.");
        cut.segments.splice(segment, 1);
        commit();
      }),
      button("Replace with freeze", () => {
        const length = span(clip);
        clip.to = Math.min(clip.to, clip.from + frame);
        clip.lead = 0;
        clip.hold = length - (clip.to - clip.from);
        commit();
      }),
    );
  }
  canvas.addEventListener("pointerdown", (e) => {
    const l = cut.layers[layer];
    if (!l || playing || tracking) return;
    const r = canvas.getBoundingClientRect(),
      x = (e.clientX - r.left) / r.width,
      y = (e.clientY - r.top) / r.height;
    if (drawing && l.kind === "blur") {
      const scale = sample(l.keys.size, t, 30) / 100,
        dx = (x - sample(l.keys.x, t, 50) / 100) / scale,
        dy = ((y - sample(l.keys.y, t, 50) / 100) * canvas.height) / canvas.width / scale,
        angle = (-sample(l.keys.rotation, t, 0) * Math.PI) / 180;
      points.push({
        x: dx * Math.cos(angle) - dy * Math.sin(angle),
        y: dx * Math.sin(angle) + dy * Math.cos(angle),
      });
      const g = canvas.getContext("2d")!;
      g.fillStyle = "#ffce52";
      g.fillRect(x * canvas.width - 4, y * canvas.height - 4, 8, 8);
      return;
    }
    put(l.keys.x, key(t, x * 100));
    put(l.keys.y, key(t, y * 100));
    commit();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      drawing = false;
      tracking = false;
      if (!recording && playing) {
        playing = false;
      }
      panel();
    }
  });
  refresh();
  notice.textContent = "Edits save in this browser for this render.";
}
void open().catch(report);
