// Audio analysis module

import { toMono, makeHannWindow, fftInPlace, computeChroma, chromaDistance } from "./dsp.js";
import { normalizeArray, smoothArray, dynamicThreshold, pickPeaks } from "./utils.js";

export async function decodeAudio(arrayBuffer, ctx) {
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } catch (e) {
    return new Promise((resolve, reject) => {
      ctx.decodeAudioData(arrayBuffer, resolve, reject);
    });
  }
}

export async function analyzeAudioBuffer(audioBuffer) {
  const sampleRate = audioBuffer.sampleRate;
  const duration = audioBuffer.duration;

  // Convert to mono
  const mono = toMono(audioBuffer);

  // Analysis params
  const frameSize = 2048;
  const hopSize = 1024;
  const window = makeHannWindow(frameSize);
  const nFrames = Math.max(0, 1 + Math.floor((mono.length - frameSize) / hopSize));

  // Buffers reused to reduce allocations
  const real = new Float32Array(frameSize);
  const imag = new Float32Array(frameSize);
  const mags = new Float32Array(frameSize / 2);

  const spectralFlux = new Float32Array(nFrames);
  const chromaSeries = new Array(nFrames);
  let prevMags = null;

  const minFreq = 50;
  const maxFreq = 5000;

  // Precompute bin ranges
  const binHz = sampleRate / frameSize;
  const minBin = Math.max(1, Math.floor(minFreq / binHz));
  const maxBin = Math.min(mags.length - 1, Math.floor(maxFreq / binHz));

  for (let i = 0; i < nFrames; i++) {
    const start = i * hopSize;

    // Copy and window
    for (let j = 0; j < frameSize; j++) {
      real[j] = (mono[start + j] || 0) * window[j];
      imag[j] = 0;
    }

    // FFT
    fftInPlace(real, imag);

    // Magnitudes (half spectrum)
    for (let k = 0; k < mags.length; k++) {
      const re = real[k];
      const im = imag[k];
      mags[k] = Math.sqrt(re * re + im * im);
    }

    // Spectral flux (positive changes)
    let flux = 0;
    if (prevMags) {
      for (let k = minBin; k <= maxBin; k++) {
        const diff = mags[k] - prevMags[k];
        if (diff > 0) flux += diff;
      }
    }
    spectralFlux[i] = flux;
    prevMags = Float32Array.from(mags); // make a copy

    // Chroma features per frame
    chromaSeries[i] = computeChroma(mags, sampleRate, frameSize);
  }

  // Normalize and smooth onset envelope
  const onsetEnv = smoothArray(normalizeArray(spectralFlux), 4);

  // BPM estimation via autocorrelation
  const bpmEst = estimateTempo(onsetEnv, sampleRate, hopSize);

  // Novelty from frame-to-frame chroma change
  const chromaNovelty = new Float32Array(nFrames);
  for (let i = 1; i < nFrames; i++) {
    const a = chromaSeries[i - 1];
    const b = chromaSeries[i];
    chromaNovelty[i] = chromaDistance(a, b);
  }
  const noveltySm = smoothArray(normalizeArray(chromaNovelty), 6);

  // Segment boundaries: peaks in novelty above a dynamic threshold
  const minSegGapFrames = Math.max(12, Math.floor((sampleRate / hopSize) * 2)); // ~2s min gap
  const segIdxs = pickPeaks(noveltySm, minSegGapFrames, dynamicThreshold(noveltySm));
  // Ensure 0 and end are included
  if (segIdxs.length === 0 || segIdxs[0] !== 0) segIdxs.unshift(0);
  if (segIdxs[segIdxs.length - 1] !== nFrames - 1) segIdxs.push(nFrames - 1);

  // Build segments in seconds
  const segmentsRaw = [];
  for (let i = 0; i < segIdxs.length - 1; i++) {
    const s = segIdxs[i] * hopSize / sampleRate;
    const e = segIdxs[i + 1] * hopSize / sampleRate;
    segmentsRaw.push({ start: s, end: e });
  }

  // Label segments by chroma centroid similarity (A/B/C...)
  const segLabels = labelSegmentsByChroma(segmentsRaw, chromaSeries);
  const segments = segmentsRaw.map((seg, idx) => ({ ...seg, label: segLabels[idx] }));

  // Chord progression: windowed chroma -> template match
  const mainBpm = bpmEst.mainBpm || bpmEst.bpmCandidates[0]?.bpm || null;
  const chords = detectChords(chromaSeries, sampleRate, hopSize, mainBpm);

  return {
    sampleRate,
    duration,
    mainBpm: bpmEst.mainBpm || null,
    bpmCandidates: bpmEst.bpmCandidates || [],
    segments,
    chords
  };
}

function estimateTempo(onsetEnv, sampleRate, hopSize) {
  const lMin = Math.max(2, Math.floor((sampleRate / hopSize) * (60 / 220)));
  const lMax = Math.min(onsetEnv.length - 2, Math.floor((sampleRate / hopSize) * (60 / 50)));

  const ac = new Float32Array(lMax + 1);
  for (let lag = lMin; lag <= lMax; lag++) {
    let sum = 0;
    for (let t = lag; t < onsetEnv.length; t++) {
      sum += onsetEnv[t] * onsetEnv[t - lag];
    }
    ac[lag] = sum;
  }

  // Find peaks
  const peaks = [];
  for (let lag = lMin + 1; lag <= lMax - 1; lag++) {
    const v = ac[lag];
    if (v > ac[lag - 1] && v > ac[lag + 1]) {
      peaks.push({ lag, score: v });
    }
  }
  peaks.sort((a, b) => b.score - a.score);

  const candidates = peaks.slice(0, 8).map(p => ({
    bpm: (60 * sampleRate) / (hopSize * p.lag),
    confidence: p.score / (peaks[0]?.score || 1)
  }));

  // Adjust for double/half tempo redundancies
  const merged = mergeTempoCandidates(candidates);

  return {
    mainBpm: merged[0]?.bpm || null,
    bpmCandidates: merged
  };
}

function mergeTempoCandidates(cands) {
  const out = [];
  for (const c of cands) {
    let bpm = c.bpm;
    // Bring into 60-200 range
    while (bpm < 60) bpm *= 2;
    while (bpm > 200) bpm /= 2;
    const existing = out.find(x => Math.abs(x.bpm - bpm) < 1.0);
    if (existing) {
      existing.confidence = Math.max(existing.confidence, c.confidence);
    } else {
      out.push({ bpm, confidence: c.confidence });
    }
  }
  out.sort((a, b) => b.confidence - a.confidence);
  return out;
}

function labelSegmentsByChroma(segments, chromaSeries) {
  const labels = [];
  const centroids = [];

  const labelChars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let nextLabelIdx = 0;

  const totalDuration = segments[segments.length - 1].end || 1;
  const framesPerSecond = chromaSeries.length / totalDuration;

  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const sFrame = Math.max(0, Math.floor(seg.start * framesPerSecond));
    const eFrame = Math.min(chromaSeries.length - 1, Math.max(sFrame + 1, Math.floor(seg.end * framesPerSecond)));

    const centroid = new Float32Array(12);
    let count = 0;
    for (let f = sFrame; f <= eFrame; f++) {
      const c = chromaSeries[f];
      if (!c) continue;
      for (let k = 0; k < 12; k++) centroid[k] += c[k];
      count++;
    }
    if (count > 0) for (let k = 0; k < 12; k++) centroid[k] /= count;

    // Compare with previous centroids
    let matchedLabel = null;
    for (let j = 0; j < centroids.length; j++) {
      const sim = 1 - chromaDistance(centroid, centroids[j]);
      if (sim >= 0.95) {
        matchedLabel = labels[j];
        break;
      }
    }
    if (!matchedLabel) {
      matchedLabel = labelChars[nextLabelIdx] || `S${nextLabelIdx + 1}`;
      nextLabelIdx++;
      centroids.push(centroid);
    }
    labels.push(matchedLabel);
  }

  return labels;
}

function detectChords(chromaSeries, sampleRate, hopSize, bpm) {
  const names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];

  const majorTemplate = new Array(12).fill(0);
  majorTemplate[0] = 1; // root
  majorTemplate[4] = 1; // major third
  majorTemplate[7] = 1; // perfect fifth

  const minorTemplate = new Array(12).fill(0);
  minorTemplate[0] = 1;
  minorTemplate[3] = 1; // minor third
  minorTemplate[7] = 1;

  const framesPerSecond = sampleRate / hopSize;
  const beatSec = bpm ? (60 / bpm) : 0.5; // fallback window 0.5s
  const winFrames = Math.max(8, Math.floor(framesPerSecond * beatSec)); // at least ~8 frames

  const chords = [];
  let lastLabel = null;

  for (let i = 0; i < chromaSeries.length; i += winFrames) {
    const end = Math.min(chromaSeries.length - 1, i + winFrames - 1);
    const cMean = new Float32Array(12);
    let count = 0;
    for (let f = i; f <= end; f++) {
      const c = chromaSeries[f];
      if (!c) continue;
      for (let k = 0; k < 12; k++) cMean[k] += c[k];
      count++;
    }
    if (count > 0) for (let k = 0; k < 12; k++) cMean[k] /= count;

    // Normalize mean chroma
    let sum = 0;
    for (let k = 0; k < 12; k++) sum += cMean[k];
    sum = sum || 1;
    for (let k = 0; k < 12; k++) cMean[k] /= sum;

    // Match to templates across all roots
    let best = { chord: "N", score: 0 };
    for (let r = 0; r < 12; r++) {
      let scoreMaj = 0, scoreMin = 0;
      for (let k = 0; k < 12; k++) {
        const idxMaj = (k + r) % 12;
        scoreMaj += cMean[idxMaj] * majorTemplate[k];
        const idxMin = (k + r) % 12;
        scoreMin += cMean[idxMin] * minorTemplate[k];
      }
      if (scoreMaj > best.score) best = { chord: `${names[r]} major`, score: scoreMaj };
      if (scoreMin > best.score) best = { chord: `${names[r]} minor`, score: scoreMin };
    }

    // Confidence threshold to mark "N" (no chord)
    const conf = best.score; // already normalized-ish by chroma sum
    const label = conf >= 0.12 ? best.chord : "N";

    // Only emit when the chord changes from the last emitted label
    if (label !== lastLabel) {
      const startSec = i / framesPerSecond;
      chords.push({ start: startSec, chord: label, confidence: Math.min(1, conf) });
      lastLabel = label;
    }
  }

  return chords;
}