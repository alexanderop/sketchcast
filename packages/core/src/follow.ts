// Follows your voice through a part while you record, so the teleprompter
// moves to the next sentence when you finish one, not when a clock says so.
//
// It only listens to how loud the microphone is. A sentence is over when you
// have spoken for a believable share of its length and then pause.

export interface Follower {
  /** Feed the current input level (0 to 1) and the seconds since the last call. Returns the sentence you are on. */
  step: (level: number, seconds: number) => number;
  /** Move by hand. The follower carries on from there. */
  jump: (to: number) => void;
}

// A pause this long ends a sentence. Shorter gaps are commas and breaths: a reader who stops at a
// comma for a third of a second must not be moved on.
const PAUSE = 0.55;
// You must have spoken at least this share of a sentence's expected length before a pause can end
// it. Below two thirds, a pause is far more often a comma than the end.
const ENOUGH = 0.65;
// Speech dips between syllables. A gap shorter than this still counts as speaking.
const SYLLABLE_GAP = 0.25;
// If you never pause, move on after this many times the expected length, so the guide cannot get stuck.
const TOO_LONG = 2.2;
// Speech counts as speech above this share of the loudest you have been. A quiet microphone is
// then followed as well as a loud one.
const OF_LOUDEST = 0.3;

/**
 * @param expected How long each sentence takes to say, in seconds, from the draft voice.
 */
export function createFollower(expected: number[]): Follower {
  let index = 0;
  let voiced = 0;
  let quiet = 0;
  // How loud the room is when nobody speaks. Speech has to be clearly above it.
  let floor = 0.01;
  // The loudest you have been lately. It fades slowly, so one cough does not set the bar.
  let loudest = 0;
  // How fast you read compared to the draft. It is learned from the sentences you have finished.
  let pace = 1;
  let finished = 0;

  function advance() {
    if (expected[index]! > 0 && voiced > 0.3) {
      const ratio = Math.min(1.8, Math.max(0.55, voiced / expected[index]!));
      pace = (pace * finished + ratio) / (finished + 1);
      finished++;
    }
    index++;
    voiced = 0;
    quiet = 0;
  }

  return {
    step(level, seconds) {
      loudest = Math.max(level, loudest * 0.999);
      // Clearly above the room, and a fair share of your own voice: never more than a level a
      // normal voice reaches, so a quiet one is not taken for silence.
      const threshold = Math.max(floor * 3, Math.min(0.07, loudest * OF_LOUDEST));
      if (level > threshold) {
        // The short dip before this sound was part of the same word or phrase.
        voiced += seconds + (voiced > 0 && quiet < SYLLABLE_GAP ? quiet : 0);
        quiet = 0;
      } else {
        quiet += seconds;
        floor = floor * 0.98 + level * 0.02;
      }
      if (index < expected.length - 1) {
        const length = expected[index]! * pace;
        if ((quiet >= PAUSE && voiced >= length * ENOUGH) || voiced >= length * TOO_LONG) {
          advance();
        }
      }
      return index;
    },
    jump(to) {
      index = Math.min(expected.length - 1, Math.max(0, to));
      voiced = 0;
      quiet = 0;
    },
  };
}
