// Rendering and timeline helpers

export function chordColor(label) {
  if (!label || label === "N") {
    return "hsl(0, 0%, 78%)";
  }
  const parts = label.split(" ");
  const root = parts[0];
  const quality = (parts[1] || "").toLowerCase();
  const names = ["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"];
  const pc = names.indexOf(root);
  const hue = pc >= 0 ? Math.round((pc / 12) * 360) : 0;
  const sat = quality === "minor" ? 55 : 65;
  const light = quality === "minor" ? 45 : 60;
  return `hsl(${hue}, ${sat}%, ${light}%)`;
}

export function shortChordLabel(label) {
  if (!label || label === "N") return "N";
  const parts = label.split(" ");
  const root = parts[0];
  const quality = (parts[1] || "").toLowerCase();
  return quality === "minor" ? `${root}min` : `${root}maj`;
}

export function renderChordTimeline(chords, duration, forcedScale, tl) {
  if (!tl) return;
  tl.innerHTML = "";

  const dur = Math.max(0.1, duration || (chords[chords.length - 1]?.start || 0));
  const pxPerSec = (typeof forcedScale === "number" && forcedScale > 0)
    ? forcedScale
    : Math.min(22, Math.max(8, 1200 / dur));
  const height = Math.max(600, Math.round(pxPerSec * dur));
  tl.style.height = `${height}px`;

  // Expose metrics for playhead updates
  tl.dataset.pxPerSec = String(pxPerSec);
  tl.dataset.duration = String(dur);

  // Minute ticks
  const minutes = Math.floor(dur / 60);
  for (let m = 1; m <= minutes; m++) {
    const tick = document.createElement("div");
    tick.className = "timeline-tick";
    tick.style.top = `${Math.round(m * 60 * pxPerSec)}px`;
    tick.textContent = `${m}m`;
    tl.appendChild(tick);
  }

  // Blocks + alternating labels
  let sideLeft = true; // alternate between left/right for labels
  const MIN_LABEL_GAP = 18;
  let lastLeftY = -Infinity;
  let lastRightY = -Infinity;

  for (let i = 0; i < chords.length; i++) {
    const start = chords[i].start;
    const end = i < chords.length - 1 ? chords[i + 1].start : dur;
    const h = Math.max(6, Math.round((end - start) * pxPerSec));
    const top = Math.round(start * pxPerSec);
    const color = chordColor(chords[i].chord);
    const short = shortChordLabel(chords[i].chord);
    const neutral = short === "N";

    // Segment block
    const block = document.createElement("div");
    block.className = "timeline-block";
    if (neutral) block.classList.add("neutral");
    block.style.top = `${top}px`;
    block.style.height = `${h}px`;
    block.style.background = neutral ? "" : color;
    tl.appendChild(block);

    // Label (outside, alternating sides)
    const side = sideLeft ? "left" : "right";
    sideLeft = !sideLeft;

    let labelTop = top + Math.round(h / 2);
    if (side === "left") {
      if (labelTop - lastLeftY < MIN_LABEL_GAP) {
        labelTop = lastLeftY + MIN_LABEL_GAP;
      }
      lastLeftY = labelTop;
    } else {
      if (labelTop - lastRightY < MIN_LABEL_GAP) {
        labelTop = lastRightY + MIN_LABEL_GAP;
      }
      lastRightY = labelTop;
    }

    const label = document.createElement("div");
    label.className = `timeline-label ${side}${neutral ? " neutral" : ""}`;
    label.style.top = `${labelTop}px`;
    if (!neutral) {
      if (side === "left") label.style.borderLeftColor = color;
      else label.style.borderRightColor = color;
    }
    label.textContent = short;
    tl.appendChild(label);

    // Connector line from center to label (aligned to labelTop)
    const connector = document.createElement("div");
    connector.className = `timeline-connector ${side}`;
    connector.style.top = `${labelTop}px`;
    connector.style.background = neutral ? "rgba(35,39,47,0.12)" : color;
    tl.appendChild(connector);
  }

  // Add playhead line
  const ph = document.createElement("div");
  ph.className = "timeline-playhead";
  ph.style.top = "0px";
  tl.appendChild(ph);
}

export function renderChordFrequency(chords, duration, fq) {
  if (!fq) return;
  fq.innerHTML = "";

  const dur = Math.max(0.1, duration || (chords[chords.length - 1]?.start || 0));
  const totals = new Map();

  for (let i = 0; i < chords.length; i++) {
    const start = chords[i].start;
    const end = i < chords.length - 1 ? chords[i + 1].start : dur;
    const d = Math.max(0, end - start);
    const key = chords[i].chord;
    totals.set(key, (totals.get(key) || 0) + d);
  }

  // Sort by total duration desc and limit to top 12
  const sorted = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]).slice(0, 12);

  // Build bars
  fq.style.display = "flex";
  fq.style.alignItems = "flex-end";

  if (sorted.length === 0) {
    fq.innerHTML = "<p class=\"small\">No chord frequency data.</p>";
    return;
  }

  // Scale to max bar = 100%
  const maxVal = sorted.reduce((m, [, v]) => Math.max(m, v), 0) || 1;

  for (const [label, total] of sorted) {
    const item = document.createElement("div");
    item.className = "freq-item";

    // Wrap for full-height bar area
    const barWrap = document.createElement("div");
    barWrap.className = "freq-barwrap";

    const line = document.createElement("div");
    line.className = "freq-line";
    const heightPct = Math.max(0, Math.round((total / maxVal) * 100));
    line.style.height = `${heightPct}%`;
    line.style.minHeight = heightPct > 0 ? "4px" : "0px";
    line.style.background = chordColor(label);

    const pct = document.createElement("div");
    pct.className = "freq-percentage";
    const sharePct = Math.max(0, Math.round((total / dur) * 100));
    pct.textContent = `${sharePct}%`;

    const cap = document.createElement("div");
    cap.className = "freq-label";
    cap.textContent = shortChordLabel(label);

    barWrap.appendChild(line);
    item.appendChild(barWrap);
    item.appendChild(pct);
    item.appendChild(cap);
    fq.appendChild(item);
  }
}

export function updatePlayheadPosition(tl, audioPlayer) {
  if (!tl || !audioPlayer) return;
  const ph = tl.querySelector(".timeline-playhead");
  if (!ph) return;

  const pxPerSec = parseFloat(tl.dataset.pxPerSec || "0") || 0;
  const dur = parseFloat(tl.dataset.duration || "0") || (audioPlayer?.duration || 0);
  const ct = Math.max(0, Math.min(dur, audioPlayer?.currentTime || 0));
  const y = Math.round(ct * pxPerSec);
  ph.style.top = `${y}px`;
}

export function startPlayheadAnimation(tl, audioPlayer) {
  let rafId = null;
  const step = () => {
    updatePlayheadPosition(tl, audioPlayer);
    rafId = requestAnimationFrame(step);
  };
  rafId = requestAnimationFrame(step);
  return rafId;
}

export function stopPlayheadAnimation(rafId) {
  cancelAnimationFrame(rafId);
}