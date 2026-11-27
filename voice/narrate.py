# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["qwen-tts==0.1.1", "soundfile", "numpy"]
# ///
"""Speak sentences in the cloned voice, one mp3 per sentence.

Usage: uv run voice/narrate.py <jobs.json>
<jobs.json> is a JSON array of {"out": "<path>.mp3", "text": "<sentence>", "tempo": 1.2}.
"tempo" is optional: how much faster than generated the clip plays.

The voice comes from voice/ref.wav and its exact transcript voice/ref.txt:
20 to 30 seconds of speech that starts and ends on a full sentence.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import soundfile as sf
import torch
from qwen_tts import Qwen3TTSModel

VOICE = Path(__file__).parent
BATCH = 4


def tempo_filter(job: dict) -> str:
    """Speeds the clip up or slows it down without changing its pitch."""
    tempo = float(job.get("tempo", 1))
    return "" if tempo == 1 else f"atempo={tempo},"


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    jobs = json.loads(Path(sys.argv[1]).read_text())
    if not (VOICE / "ref.wav").exists():
        sys.exit("voice/ref.wav is missing. See voice/README.md.")

    model = Qwen3TTSModel.from_pretrained(
        "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
        device_map="mps" if torch.backends.mps.is_available() else "cpu",
        dtype=torch.bfloat16,
        attn_implementation="sdpa",
    )
    prompt = model.create_voice_clone_prompt(
        ref_audio=str(VOICE / "ref.wav"), ref_text=(VOICE / "ref.txt").read_text().strip()
    )

    for start in range(0, len(jobs), BATCH):
        batch = jobs[start : start + BATCH]
        wavs, rate = model.generate_voice_clone(
            text=[job["text"] for job in batch],
            language=["English"] * len(batch),
            voice_clone_prompt=prompt * len(batch),
        )
        for wav, job in zip(wavs, batch):
            out = Path(job["out"])
            out.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
                sf.write(tmp.name, wav, rate)
                subprocess.run(
                    ["ffmpeg", "-loglevel", "error", "-y", "-i", tmp.name,
                     "-af", tempo_filter(job) + "loudnorm=I=-16:TP=-1.5", "-ac", "1", "-b:a", "96k", str(out)],
                    check=True,
                )
            print(f"[{start + len(batch)}/{len(jobs)}] {job['text'][:60]}", flush=True)


if __name__ == "__main__":
    main()
