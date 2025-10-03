// Utility functions

export function fmtTime(seconds) {
  seconds = Math.max(0, seconds || 0);
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function normalizeArray(arr) {
  const out = new Float32Array(arr.length);
  let max = -Infinity, min = Infinity;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (v > max) max = v;
    if (v < min) min = v;
  }
  const range = (max - min) || 1;
  for (let i = 0; i < arr.length; i++) {
    out[i] = (arr[i] - min) / range;
  }
  return out;
}

export function smoothArray(arr, win) {
  const out = new Float32Array(arr.length);
  const w = Math.max(1, win | 0);
  let acc = 0;
  for (let i = 0; i < arr.length; i++) {
    acc += arr[i];
    if (i >= w) acc -= arr[i - w];
    out[i] = acc / Math.min(i + 1, w);
  }
  return out;
}

export function dynamicThreshold(arr) {
  let mean = 0;
  for (let i = 0; i < arr.length; i++) mean += arr[i];
  mean /= arr.length;
  let v2 = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mean;
    v2 += d * d;
  }
  const std = Math.sqrt(v2 / arr.length);
  return mean + 0.6 * std;
}

export function pickPeaks(arr, minDistance, threshold) {
  const peaks = [];
  for (let i = 1; i < arr.length - 1; i++) {
    if (arr[i] > threshold && arr[i] > arr[i - 1] && arr[i] > arr[i + 1]) {
      peaks.push(i);
      i += minDistance; // enforce minimum gap
    }
  }
  return peaks;
}