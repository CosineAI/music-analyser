// Main entry: wires UI to analysis and rendering

import { decodeAudio, analyzeAudioBuffer } from "./analysis.js";
import { fmtTime } from "./utils.js";
import { renderChordTimeline, renderChordFrequency, updatePlayheadPosition, startPlayheadAnimation, stopPlayheadAnimation } from "./render.js";

const fileInput = document.getElementById("fileInput");
const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");
const bpmEl = document.getElementById("bpmResults");
const structureEl = document.getElementById("structureResults");
const chordTimelineEl = document.getElementById("chordTimeline");
const chordFrequencyEl = document.getElementById("chordFrequency");
const audioPlayer = document.getElementById("audioPlayer");
const playerSection = document.getElementById("playerSection");

const timelineScaleInput = document.getElementById("timelineScale");
const timelineScaleValueEl = document.getElementById("timelineScaleValue");
const timelinePlayButton = document.getElementById("timelinePlay");

let audioCtx;
let lastAnalysis = null;
let rafId = null;

function getTimelineScale() {
  if (!timelineScaleInput) return null;
  const v = parseFloat(timelineScaleInput.value || "18");
  return isNaN(v) ? null : v;
}

function updateTimelineScaleLabel() {
  if (timelineScaleInput && timelineScaleValueEl) {
    const v = getTimelineScale() || 0;
    timelineScaleValueEl.textContent = `${v} px/s`;
  }
}

if (timelineScaleInput) {
  timelineScaleInput.addEventListener("input", () => {
    updateTimelineScaleLabel();
    if (lastAnalysis && lastAnalysis.chords && lastAnalysis.chords.length) {
      renderChordTimeline(lastAnalysis.chords, lastAnalysis.duration, getTimelineScale(), chordTimelineEl);
      updatePlayheadPosition(chordTimelineEl, audioPlayer);
    }
  });
  updateTimelineScaleLabel();
}

function updateTimelinePlayButton() {
  if (!timelinePlayButton) return;
  timelinePlayButton.textContent = audioPlayer && !audioPlayer.paused ? "Pause" : "Play";
}

if (timelinePlayButton) {
  timelinePlayButton.addEventListener("click", () => {
    if (!audioPlayer) return;
    if (audioPlayer.paused) audioPlayer.play();
    else audioPlayer.pause();
  });
}

function onPlay() {
  updateTimelinePlayButton();
  if (chordTimelineEl && audioPlayer) {
    rafId = startPlayheadAnimation(chordTimelineEl, audioPlayer);
  }
}

function onPauseOrEnd() {
  updateTimelinePlayButton();
  if (rafId) {
    stopPlayheadAnimation(rafId);
    rafId = null;
  }
}

if (audioPlayer) {
  audioPlayer.addEventListener("play", onPlay);
  audioPlayer.addEventListener("pause", onPauseOrEnd);
  audioPlayer.addEventListener("ended", onPauseOrEnd);
  audioPlayer.addEventListener("timeupdate", () => updatePlayheadPosition(chordTimelineEl, audioPlayer));
  audioPlayer.addEventListener("seeked", () => updatePlayheadPosition(chordTimelineEl, audioPlayer));
}

if (!fileInput) {
  console.warn("Audio analyzer UI not present.");
} else {
  fileInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    resetUI();

    // Show audio preview
    const objectURL = URL.createObjectURL(file);
    audioPlayer.src = objectURL;
    playerSection.style.display = "block";

    setStatus("Decoding audio...");

    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      await audioCtx.resume(); // ensure unlocked on user gesture

      const arrayBuffer = await file.arrayBuffer();
      const audioBuffer = await decodeAudio(arrayBuffer, audioCtx);

      setStatus("Analyzing... This can take a few seconds for longer files.");

      const analysis = await analyzeAudioBuffer(audioBuffer);
      lastAnalysis = analysis;

      renderResults(analysis);
      clearStatus();
    } catch (err) {
      console.error(err);
      setStatus("Error: " + (err && err.message ? err.message : String(err)));
    }
  });
}

function resetUI() {
  if (bpmEl) bpmEl.textContent = "";
  if (structureEl) structureEl.textContent = "";
  if (statusEl) statusEl.style.display = "none";
  if (resultsEl) resultsEl.style.display = "none";
  if (chordTimelineEl) chordTimelineEl.innerHTML = "";
  if (chordFrequencyEl) chordFrequencyEl.innerHTML = "";
  if (timelinePlayButton) {
    timelinePlayButton.disabled = true;
    timelinePlayButton.textContent = "Play";
  }
  lastAnalysis = null;
}

function setStatus(text) {
  statusEl.style.display = "block";
  statusEl.textContent = text;
}

function clearStatus() {
  statusEl.style.display = "none";
  statusEl.textContent = "";
}

function renderResults(analysis) {
  resultsEl.style.display = "block";

  // BPM
  const bpmLines = [];
  if (analysis.mainBpm) {
    bpmLines.push(`Estimated BPM: ${analysis.mainBpm.toFixed(1)}`);
  } else {
    bpmLines.push("Estimated BPM: Not found");
  }
  if (analysis.bpmCandidates && analysis.bpmCandidates.length > 0) {
    const alts = analysis.bpmCandidates
      .slice(0, 5)
      .map((b) => `${b.bpm.toFixed(1)} (${(b.confidence * 100).toFixed(0)}%)`)
      .join(", ");
    bpmLines.push(`Other candidates: ${alts}`);
  }
  bpmEl.innerHTML = `<p class="small">${bpmLines.join("<br>")}</p>`;

  // Structure
  if (analysis.segments && analysis.segments.length > 0) {
    const items = analysis.segments.map((seg) => {
      return `<li><span class="badge">${seg.label}</span> ${fmtTime(seg.start)} – ${fmtTime(seg.end)}</li>`;
    });
    structureEl.innerHTML = `<ul class="list">${items.join("")}</ul>`;
  } else {
    structureEl.textContent = "No clear segments detected.";
  }

  // Chords visualizations only (no textual progression)
  if (analysis.chords && analysis.chords.length > 0) {
    const scale = getTimelineScale();
    renderChordTimeline(analysis.chords, analysis.duration, scale, chordTimelineEl);
    renderChordFrequency(analysis.chords, analysis.duration, chordFrequencyEl);

    if (timelinePlayButton) {
      timelinePlayButton.disabled = false;
      updateTimelinePlayButton();
    }
    updatePlayheadPosition(chordTimelineEl, audioPlayer);
  } else {
    if (chordTimelineEl) chordTimelineEl.innerHTML = "<p class='small'>No chords detected.</p>";
    if (chordFrequencyEl) chordFrequencyEl.innerHTML = "";
    if (timelinePlayButton) {
      timelinePlayButton.disabled = true;
      timelinePlayButton.textContent = "Play";
    }
  }
}