import { decodeAudio, analyzeAudioBuffer } from "./analysis.js";
import { fmtTime } from "./utils.js";
import {
  renderChordTimeline,
  renderChordFrequency,
  startPlayheadAnimation,
  stopPlayheadAnimation,
  updatePlayheadPosition
} from "./timeline.js";

const fileInput = document.getElementById("fileInput");
const statusEl = document.getElementById("status");
const resultsEl = document.getElementById("results");
const bpmEl = document.getElementById("bpmResults");
const structureEl = document.getElementById("structureResults");
const audioPlayer = document.getElementById("audioPlayer");
const playerSection = document.getElementById("playerSection");

const timelineScaleInput = document.getElementById("timelineScale");
const timelineScaleValueEl = document.getElementById("timelineScaleValue");
const timelinePlayButton = document.getElementById("timelinePlay");

let audioCtx;
let lastAnalysis = null;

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
      renderChordTimeline(lastAnalysis.chords, lastAnalysis.duration, getTimelineScale());
      updatePlayheadPosition(audioPlayer);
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

if (audioPlayer) {
  audioPlayer.addEventListener("play", () => {
    updateTimelinePlayButton();
    startPlayheadAnimation(audioPlayer);
  });
  audioPlayer.addEventListener("pause", () => {
    updateTimelinePlayButton();
    stopPlayheadAnimation();
  });
  audioPlayer.addEventListener("ended", () => {
    updateTimelinePlayButton();
    stopPlayheadAnimation();
  });
  audioPlayer.addEventListener("timeupdate", () => updatePlayheadPosition(audioPlayer));
  audioPlayer.addEventListener("seeked", () => updatePlayheadPosition(audioPlayer));
}

if (!fileInput) {
  console.warn("Audio analyzer UI not present.");
} else {
  fileInput.addEventListener("change", async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;

    resetUI();

    const objectURL = URL.createObjectURL(file);
    audioPlayer.src = objectURL;
    playerSection.style.display = "block";

    setStatus("Decoding audio...");

    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      await audioCtx.resume();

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
  bpmEl.textContent = "";
  structureEl.textContent = "";
  statusEl.style.display = "none";
  resultsEl.style.display = "none";
  const chordTimelineEl = document.getElementById("chordTimeline");
  const chordFrequencyEl = document.getElementById("chordFrequency");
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

  if (analysis.segments && analysis.segments.length > 0) {
    const items = analysis.segments.map((seg) => {
      return `<li><span class="badge">${seg.label}</span> ${fmtTime(seg.start)} – ${fmtTime(seg.end)}</li>`;
    });
    structureEl.innerHTML = `<ul class="list">${items.join("")}</ul>`;
  } else {
    structureEl.textContent = "No clear segments detected.";
  }

  if (analysis.chords && analysis.chords.length > 0) {
    const scale = getTimelineScale();
    renderChordTimeline(analysis.chords, analysis.duration, scale);
    renderChordFrequency(analysis.chords, analysis.duration);

    if (timelinePlayButton) {
      timelinePlayButton.disabled = false;
      updateTimelinePlayButton();
    }
    updatePlayheadPosition(audioPlayer);
  } else {
    const tl = document.getElementById("chordTimeline");
    const fq = document.getElementById("chordFrequency");
    if (tl) tl.innerHTML = "<p class='small'>No chords detected.</p>";
    if (fq) fq.innerHTML = "";
    if (timelinePlayButton) {
      timelinePlayButton.disabled = true;
      timelinePlayButton.textContent = "Play";
    }
  }
}