// DSP helpers

export function toMono(audioBuffer) {
  const { numberOfChannels, length } = audioBuffer;
  if (numberOfChannels === 1) {
    return audioBuffer.getChannelData(0);
  }
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / numberOfChannels;
    }
  }
  return mono;
}

export function makeHannWindow(N) {
  const w = new Float32Array(N);
  for (let n = 0; n < N; n++) {
    w[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (N - 1));
  }
  return w;
}

// In-place iterative Cooley-Tukey FFT (radix-2)
export function fftInPlace(real, imag) {
  const n = real.length;

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      const tr = real[i]; real[i] = real[j]; real[j] = tr;
      const ti = imag[i]; imag[i] = imag[j]; imag[j] = ti;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  // Danielson-Lanczos section
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len;
    const wcos = Math.cos(ang);
    const wsin = Math.sin(ang);

    for (let i = 0; i < n; i += len) {
      let wr = 1.0, wi = 0.0;
      const half = len >>> 1;
      for (let k = 0; k < half; k++) {
        const j2 = i + k + half;

        const tr = real[j2] * wr - imag[j2] * wi;
        const ti = real[j2] * wi + imag[j2] * wr;

        const ur = real[i + k];
        const ui = imag[i + k];

        real[i + k] = ur + tr;
        imag[i + k] = ui + ti;

        real[j2] = ur - tr;
        imag[j2] = ui - ti;

        // rotate twiddle
        const tmp = wr;
        wr = tmp * wcos - wi * wsin;
        wi = tmp * wsin + wi * wcos;
      }
    }
  }
}

// Compute 12-bin chroma from magnitude spectrum
export function computeChroma(mags, sampleRate, frameSize) {
  const chroma = new Float32Array(12);
  const binHz = sampleRate / frameSize;

  for (let k = 1; k < mags.length; k++) {
    const f = k * binHz;
    if (f < 50 || f > 5000) continue; // focus on typical musical range
    const m = mags[k];
    // Map frequency -> MIDI -> pitch class
    const midi = 69 + 12 * Math.log2(f / 440);
    const pc = Math.round(midi) % 12;
    if (pc >= 0 && pc < 12) {
      // log compression to balance harmonics
      chroma[pc] += Math.log1p(m);
    }
  }

  // Normalize
  const sum = chroma.reduce((a, b) => a + b, 0) || 1;
  for (let i = 0; i < 12; i++) chroma[i] /= sum;

  return chroma;
}

export function chromaDistance(a, b) {
  // 1 - cosine similarity
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < 12; i++) {
    const ai = a[i], bi = b[i];
    dot += ai * bi;
    na += ai * ai;
    nb += bi * bi;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb) || 1;
  return 1 - (dot / denom);
}