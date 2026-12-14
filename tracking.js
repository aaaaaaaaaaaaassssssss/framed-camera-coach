"use strict";

function grayscale(rgba) {
  const gray = new Uint8Array(rgba.length / 4);
  for (let source = 0, target = 0; source < rgba.length; source += 4, target++) {
    gray[target] = (rgba[source] * 3 + rgba[source + 1] * 6 + rgba[source + 2]) / 10;
  }
  return gray;
}

function patchAt(gray, width, height, centerX, centerY, size) {
  const half = Math.floor(size / 2);
  const left = Math.round(centerX) - half;
  const top = Math.round(centerY) - half;
  if (left < 0 || top < 0 || left + size > width || top + size > height) return null;
  const values = new Float32Array(size * size);
  let sum = 0;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const value = gray[(top + y) * width + left + x];
    values[y * size + x] = value;
    sum += value;
  }
  const mean = sum / values.length;
  let energy = 0;
  for (let i = 0; i < values.length; i++) {
    values[i] -= mean;
    energy += values[i] * values[i];
  }
  if (energy < values.length * 100) return null;
  const norm = Math.sqrt(energy);
  for (let i = 0; i < values.length; i++) values[i] /= norm;
  return { x: left + half, y: top + half, size, values };
}

function selectTemplate(gray, width, height, bounds, size = 11) {
  const half = Math.floor(size / 2);
  const left = Math.max(half, Math.ceil(bounds.x + half));
  const top = Math.max(half, Math.ceil(bounds.y + half));
  const right = Math.min(width - half, Math.floor(bounds.x + bounds.width - half));
  const bottom = Math.min(height - half, Math.floor(bounds.y + bounds.height - half));
  let best = null, bestScore = -1;
  for (let y = top; y <= bottom; y += 3) for (let x = left; x <= right; x += 3) {
    const patch = patchAt(gray, width, height, x, y, size);
    if (!patch) continue;
    let score = 0;
    for (let i = 1; i < patch.values.length; i++) score += Math.abs(patch.values[i] - patch.values[i - 1]);
    if (score > bestScore) { best = patch; bestScore = score; }
  }
  return best;
}

function trackTemplate(gray, width, height, template, predicted, radius = 10) {
  if (!template || !predicted) return null;
  const scoreAt = (x, y) => {
    const patch = patchAt(gray, width, height, x, y, template.size);
    if (!patch) return -1;
    let score = 0;
    for (let i = 0; i < patch.values.length; i++) score += template.values[i] * patch.values[i];
    return score;
  };
  const predictedX = Math.round(predicted.x), predictedY = Math.round(predicted.y);
  let best = {
    x: predictedX,
    y: predictedY,
    score: scoreAt(predictedX, predictedY),
  };
  for (let y = Math.round(predicted.y - radius); y <= predicted.y + radius; y += 2) {
    for (let x = Math.round(predicted.x - radius); x <= predicted.x + radius; x += 2) {
      const score = scoreAt(x, y);
      if (score > best.score) best = { x, y, score };
    }
  }
  const coarse = best;
  for (let y = coarse.y - 2; y <= coarse.y + 2; y++) for (let x = coarse.x - 2; x <= coarse.x + 2; x++) {
    const score = scoreAt(x, y);
    if (score > best.score) best = { x, y, score };
  }
  return best.score >= 0 ? best : null;
}

function zoomForFrame(current, range, frameWidth, frameHeight, viewWidth, viewHeight) {
  if (!range || !Number.isFinite(range.max) || !Number.isFinite(current) ||
      frameWidth <= 0 || frameHeight <= 0) return null;
  const fill = Math.min(viewWidth / frameWidth, viewHeight / frameHeight);
  const target = Math.min(range.max, Math.max(range.min || 1, current * fill));
  return target > current * 1.05 ? target : null;
}

const FrameTracker = { grayscale, selectTemplate, trackTemplate, zoomForFrame };
if (typeof module !== "undefined") module.exports = FrameTracker;
if (typeof window !== "undefined") window.FrameTracker = FrameTracker;
