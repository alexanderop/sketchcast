# Voice

`narrate.py` clones the voice in `ref.wav` with Qwen3-TTS and speaks one sentence per file. It runs locally and costs nothing.

- `ref.wav`: 20 to 30 seconds of you speaking. It must start and end on a full sentence. A clip that ends mid-sentence makes the voice loop its last words.
- `ref.txt`: the exact transcript of `ref.wav`. Transcribe it with Whisper so it matches.

Both files are in `.gitignore`. A voice sample is enough to clone you, so keep it out of a public repo.

The first run downloads the model (about 4 GB).
