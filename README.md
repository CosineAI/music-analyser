# Audio Analyzer — Client‑side BPM, Structure and Chord Estimation

A lightweight, no‑build web app that analyzes an audio file entirely in your browser. It estimates:
- Tempo (BPM) with confidence-ranked alternatives
- Rough song structure (segment boundaries labeled A/B/C…)
- Likely chord progression over time
- Two visualizations:
  - A vertical chord timeline with a synced playhead
  - A chord frequency chart (duration share per chord)

All processing is client‑side using the Web Audio API and simple DSP—your audio never leaves your device.

---

## Quick start

You can use this project without any build step.

- Option 1: Double‑click `index.html` and open it in a modern browser.
- Option 2: Serve the folder locally (recommended for development):
  - Python: `python3 -m http.server 8080`
  - Node: `npx serve .`
  - VS Code: “Live Server” extension

Then upload an audio file (mp3, wav, m4a, etc.). Decoding and analysis happen locally.

---

## Features

- Client‑side only: No uploads, no backend, privacy‑friendly
- BPM estimation via onset envelope autocorrelation (with half/double tempo handling)
- Rough segmentation (A/B/C labels) using chroma novelty peaks
- Chord detection using 12‑bin chroma with simple major/minor templates
- Interactive UI
  - Audio preview player (play/pause)
  - Vertical chord timeline with minute ticks and synced playhead
  - Adjustable timeline scale (px per second)
  - Chord frequency bars with percentage of total duration
- Works with common formats supported by your browser (mp3, wav, m4a, etc.)

---

## How to use

1. Open the app and click the file input to choose an audio file.
2. Wait for “Decoding audio…” followed by “Analyzing…” (longer files take more time).
3. Use the audio controls to play/pause the preview; the timeline playhead moves with playback.
4. Adjust the “Scale” slider to change the timeline’s vertical density.
5. Review the results:
   - BPM: Main estimate + top alternative candidates with confidence
   - Structure: A/B/C labels with start–end times
   - Chord Timeline: Colored segments per chord, “N” = no clear chord
   - Chord Frequency: Top chords by total duration and share (%)

Tip: Clean, rhythmically steady recordings yield better results. Complex mixes, heavy effects, or very noisy sources can reduce accuracy.

---

## Project structure

- `index.html` — Page markup and UI sections (uploader, status, results, player)
- `assets/style.css` — UI styling, timeline and frequency chart styles
- `assets/script.js` — Analysis pipeline and UI logic

IDs/classes used across the app:
- Uploader: `#fileInput`
- Status: `#status`
- Results sections: `#bpmResults`, `#structureResults`, `#chordTimeline`, `#chordFrequency`
- Audio preview: `#audioPlayer` (shown after upload)
- Timeline controls: `#timelineScale` (slider), `#timelinePlay` (play/pause)

---

## Technical details (DSP overview)

The analysis runs in `assets/script.js`. Key steps and parameters:

- Audio decode and preprocessing
  - Decoding via `AudioContext.decodeAudioData` (promise or callback fallback)
  - Mono mixdown from channels (`toMono`)
- Framing and windowing
  - Frame size: `2048`
  - Hop size: `1024`
  - Hann window (`makeHannWindow`)
- FFT and magnitude spectrum
  - In‑place radix‑2 Cooley–Tukey FFT (`fftInPlace`)
  - Magnitude array (half spectrum)
  - Frequency range focus: ~50–5000 Hz
- Onset envelope and BPM
  - Spectral flux across frames (positive changes only)
  - Normalize + smooth (`smoothArray`), then autocorrelation
  - Peak picking → candidates; adjust for half/double tempo; merge near‑duplicates
  - Main BPM = highest confidence candidate in ~60–200 BPM range
- Chroma and segmentation
  - 12‑bin chroma per frame via frequency→MIDI→pitch‑class mapping
  - Novelty = frame‑to‑frame chroma “distance” (1 − cosine similarity)
  - Dynamic threshold + min gap to choose boundaries
  - Segment labeling by chroma centroid similarity (A/B/C…)
- Chord detection (major/minor only)
  - Windowed mean chroma (aligned to beat duration when BPM is available)
  - Template match across all 12 roots (major/minor)
  - Confidence threshold; “N” for no chord
  - Emit only on chord change to avoid rapid flicker
- Visualizations
  - Vertical timeline: blocks per chord, alternating labels (left/right), minute ticks
  - Playhead synchronized with the audio preview (requestAnimationFrame)
  - Frequency chart: top chords by total duration, bars scaled to the max

All heuristics are intentionally simple to keep CPU usage low and avoid dependencies.

---

## Browser support and limitations

- Modern browsers (Chrome, Firefox, Safari) are supported.
- Codec support depends on the browser:
  - mp3 and wav are widely supported
  - m4a/AAC may not decode in some browsers (e.g., certain Firefox builds)
- Mobile browsers may impose stricter audio unlocking rules; the app resumes the AudioContext on user interaction.
- Analysis quality varies with source material; this is not a studio‑grade analyzer.

---

## Performance notes

- Long files (e.g., >10 minutes) will take longer to process and use more memory.
- FFT size and hop settings balance speed vs. resolution; increasing them can slow down analysis.
- The app avoids third‑party DSP libraries and runs on the main thread; consider Web Workers for heavy use cases.

---

## Accessibility and UX

- Timeline uses both color and text labels (e.g., `Cmaj`, `Amin`, `N`).
- The playhead and minute ticks help orient time visually.
- Future improvements could include keyboard shortcuts, better focus states, and reduced color reliance.

---

## Extending the analyzer

Ideas if you want to go further:
- Add seventh/diminished/augmented chord templates and HMM/Viterbi smoothing
- Use beat tracking to align segmentation with bars
- Add textual chord progression output alongside the timeline
- Move heavy DSP to a Web Worker or WASM for smoother UI
- Allow exporting results (JSON) for downstream use

Key places to tweak:
- `estimateTempo`, `mergeTempoCandidates`
- `labelSegmentsByChroma`, `detectChords`
- Thresholds and ranges (`dynamicThreshold`, confidence cutoffs)

---

## Deployment

This is a static site—you can host it on:
- GitHub Pages, Netlify, Vercel, Cloudflare Pages
- Any static file host or your own server

No build step is required.

---

## License

No license has been specified yet. Choose a license (e.g., MIT, Apache‑2.0) based on your needs.

---

## Credits

Built using the Web Audio API and vanilla JS/CSS.
Initial template generated by Genie (https://cosine.sh).
