// Run node score.mjs after updating the narration timing in out/plans.json.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { rate, touch, brush, strings } from './sound-kit.mjs';
const plans = JSON.parse(readFileSync(new URL('out/plans.json', import.meta.url)));
const end = plans.at(-1).start + plans.at(-1).duration;
const track = new Float32Array(Math.ceil((end + .1)*rate));
function beat(scene, index = 0, word) {
  const plan = plans[scene-1], b = plan.beats[index];
  const offset = word ? b.words.find(w => w.word.toLowerCase().replace(/[^a-z]/g,'') === word)?.start : 0;
  if (offset === undefined) throw Error('Missing cue '+word+' in scene '+scene);
  return plan.start + b.at + offset;
}
function cue(t, samples, peakDb) {
  const peak = samples.reduce((p,s) => Math.max(p, Math.abs(s)),0);
  const gain = 10 ** (peakDb/20) / peak, start = Math.round(t*rate);
  for (let i=0; i<samples.length && start+i<track.length; i++) track[start+i] += samples[i]*gain;
}
// Gains include another 6 dB of headroom in the script's music fader.
cue(beat(1,1)+.23, touch('wood',1), -12);
cue(beat(2,0,'dark')+.035, touch('switch'), -11);
cue(beat(2,1)+.34, touch('mouse'), -12);
cue(beat(2,1)+.84, strings([[0,55,.8],[.13,50,1]]), -17);
cue(beat(3,0,'request'), brush(.45,3), -18);
cue(beat(5,0,'keep'), touch('type'), -16);
cue(beat(9)-.37, brush(.38,8,true), -17);
cue(beat(11), brush(.4,12), -19);
cue(beat(17)+.4, brush(.42,17), -19);
cue(beat(23)+1.25, brush(.42,24), -19);
cue(beat(26,0,'sends'), brush(.43,26), -17);
cue(beat(26,1,'time')+.22, touch('wood',27), -13);
cue(beat(31)-.36, brush(.36,31,true), -18);
cue(beat(35)+.63, brush(.43,35,true), -17);
cue(beat(36,2)+.82, touch('wood',36), -12);
cue(beat(37,0,'pick')+.035, touch('switch'), -11);
cue(beat(37,0,'refresh'), touch('mouse'), -12);
cue(beat(37,1)+.74, strings([[0,55,.76],[.145,62,1],[.21,66,.53]]), -15);
cue(end-1.26, strings([[0,50,.72],[.12,57,.51],[.23,62,.8],[.28,66,.45]]), -15);
execFileSync('ffmpeg',['-v','error','-y','-f','f32le','-ar',String(rate),'-ac','1','-i','-','-b:a','192k','chapter-cues.mp3'],{cwd:import.meta.dirname,input:Buffer.from(track.buffer)});
