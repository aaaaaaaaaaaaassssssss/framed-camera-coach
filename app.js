"use strict";

const $ = (id) => document.getElementById(id);
const camera = document.querySelector(".camera");
function restoreKey() {
  try {
    const key = localStorage.getItem("framed_key");
    if (key) return key;
  } catch {}
  try {
    return sessionStorage.getItem("framed_key") || "";
  } catch {
    return "";
  }
}
const state = {
  stream: null,
  video: $("cam"),
  overlay: $("ov"),
  ctx: $("ov").getContext("2d"),
  frameW: 0,
  frameH: 0,
  rect: null,
  target: null,
  manualRect: null,
  drawMode: false,
  key: restoreKey(),
  advice: "",
  facingMode: "environment",
  aspectRatio: "3:4",
  timer: 0,
  torch: false,
  photo: null,
  photoRect: null,
  photoRated: false,
  tracker: null,
  suggestedFrame: null,
  edit: { look: "original", brightness: 100, contrast: 100, warmth: 0, effect: "none", frame: "none" },
};

function setStatus(message) {
  $("status").textContent = message;
  if (camera.classList.contains("is-live")) $("topNote").hidden = Boolean(message);
}

function fitOverlay() {
  const width = state.overlay.clientWidth;
  const height = state.overlay.clientHeight;
  const pixelRatio = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(width * pixelRatio);
  const pixelHeight = Math.round(height * pixelRatio);
  if (state.overlay.width !== pixelWidth || state.overlay.height !== pixelHeight) {
    state.overlay.width = pixelWidth;
    state.overlay.height = pixelHeight;
  }
  state.ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  drawRects();
}

// Video uses object-fit: cover, so the same crop/scale must be applied to guides.
function rectToDisplay(rect) {
  if (!state.frameW || !state.frameH) return null;
  const width = state.overlay.clientWidth;
  const height = state.overlay.clientHeight;
  const scale = Math.max(width / state.frameW, height / state.frameH);
  const offsetX = (width - state.frameW * scale) / 2;
  const offsetY = (height - state.frameH * scale) / 2;
  return {
    x: rect.x * state.frameW * scale + offsetX,
    y: rect.y * state.frameH * scale + offsetY,
    width: rect.width * state.frameW * scale,
    height: rect.height * state.frameH * scale,
  };
}

function viewfinderCrop() {
  const scale = Math.max(
    state.overlay.clientWidth / state.frameW,
    state.overlay.clientHeight / state.frameH,
  );
  const width = state.overlay.clientWidth / scale;
  const height = state.overlay.clientHeight / scale;
  return {
    x: (state.frameW - width) / 2,
    y: (state.frameH - height) / 2,
    width,
    height,
  };
}

function traceSuperellipseCorner(ctx, cx, cy, radius, from, to) {
  const steps = 48;
  for (let i = 1; i <= steps; i++) {
    const angle = from + (to - from) * i / steps;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.lineTo(
      cx + Math.sign(cos) * Math.sqrt(Math.abs(cos)) * radius,
      cy + Math.sign(sin) * Math.sqrt(Math.abs(sin)) * radius,
    );
  }
}

function traceSuperellipseRect(ctx, { x, y, width, height }) {
  const radius = Math.max(0, Math.min(12, width / 4, height / 4));
  if (!radius) {
    ctx.rect(x, y, width, height);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  traceSuperellipseCorner(ctx, x + width - radius, y + radius, radius, -Math.PI / 2, 0);
  ctx.lineTo(x + width, y + height - radius);
  traceSuperellipseCorner(ctx, x + width - radius, y + height - radius, radius, 0, Math.PI / 2);
  ctx.lineTo(x + radius, y + height);
  traceSuperellipseCorner(ctx, x + radius, y + height - radius, radius, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + radius);
  traceSuperellipseCorner(ctx, x + radius, y + radius, radius, Math.PI, Math.PI * 1.5);
  ctx.closePath();
}

function drawRects() {
  if (!state.ctx) return;
  state.ctx.clearRect(0, 0, state.overlay.clientWidth, state.overlay.clientHeight);
  const width = state.overlay.clientWidth;
  const height = state.overlay.clientHeight;
  state.ctx.save();
  state.ctx.strokeStyle = "rgba(255,255,255,.28)";
  state.ctx.lineWidth = 1;
  state.ctx.setLineDash([]);
  state.ctx.beginPath();
  state.ctx.moveTo(width / 3, 0); state.ctx.lineTo(width / 3, height);
  state.ctx.moveTo(width * 2 / 3, 0); state.ctx.lineTo(width * 2 / 3, height);
  state.ctx.moveTo(0, height / 3); state.ctx.lineTo(width, height / 3);
  state.ctx.moveTo(0, height * 2 / 3); state.ctx.lineTo(width, height * 2 / 3);
  state.ctx.stroke();
  state.ctx.restore();
  state.ctx.save();
  state.ctx.strokeStyle = "#35e58a";
  state.ctx.fillStyle = "#35e58a";
  state.ctx.lineWidth = 1.5;
  state.ctx.beginPath();
  state.ctx.moveTo(width / 2 - 13, height / 2);
  state.ctx.lineTo(width / 2 - 4, height / 2);
  state.ctx.moveTo(width / 2 + 4, height / 2);
  state.ctx.lineTo(width / 2 + 13, height / 2);
  state.ctx.moveTo(width / 2, height / 2 - 13);
  state.ctx.lineTo(width / 2, height / 2 - 4);
  state.ctx.moveTo(width / 2, height / 2 + 4);
  state.ctx.lineTo(width / 2, height / 2 + 13);
  state.ctx.stroke();
  state.ctx.beginPath();
  state.ctx.arc(width / 2, height / 2, 1.5, 0, Math.PI * 2);
  state.ctx.fill();
  state.ctx.restore();
  if (state.rect) {
    const rect = rectToDisplay(state.rect);
    if (rect) {
      const origin = { x: width / 2, y: height / 2 };
      const target = state.target
        ? rectToDisplay({ x: state.target.x, y: state.target.y, width: 0, height: 0 })
        : { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const dx = target.x - origin.x;
      const dy = target.y - origin.y;
      const distance = Math.hypot(dx, dy);
      if (distance > 24) {
        const originInside = origin.x >= rect.x && origin.x <= rect.x + rect.width &&
          origin.y >= rect.y && origin.y <= rect.y + rect.height;
        const edge = Math.min(
          dx ? rect.width / 2 / Math.abs(dx) : Infinity,
          dy ? rect.height / 2 / Math.abs(dy) : Infinity,
        );
        const end = originInside ? target : { x: origin.x + dx * edge, y: origin.y + dy * edge };
        const start = { x: origin.x + dx / distance * 13, y: origin.y + dy / distance * 13 };
        const angle = Math.atan2(dy, dx);
        state.ctx.save();
        state.ctx.strokeStyle = "#ffd51f";
        state.ctx.fillStyle = "#ffd51f";
        state.ctx.lineWidth = 2;
        state.ctx.setLineDash([6, 6]);
        state.ctx.beginPath();
        state.ctx.moveTo(start.x, start.y);
        state.ctx.lineTo(end.x, end.y);
        state.ctx.stroke();
        state.ctx.setLineDash([]);
        state.ctx.beginPath();
        state.ctx.moveTo(end.x, end.y);
        state.ctx.lineTo(end.x - 8 * Math.cos(angle - .55), end.y - 8 * Math.sin(angle - .55));
        state.ctx.lineTo(end.x - 8 * Math.cos(angle + .55), end.y - 8 * Math.sin(angle + .55));
        state.ctx.closePath();
        state.ctx.fill();
        state.ctx.restore();
      }
      if (state.target) {
        const point = rectToDisplay({ x: state.target.x, y: state.target.y, width: 0, height: 0 });
        state.ctx.save();
        state.ctx.fillStyle = "#ffd51f";
        state.ctx.strokeStyle = "#171717";
        state.ctx.lineWidth = 2;
        state.ctx.beginPath();
        state.ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);
        state.ctx.fill();
        state.ctx.stroke();
        state.ctx.restore();
      }
      state.ctx.save();
      state.ctx.strokeStyle = "#ffd51f";
      state.ctx.lineWidth = 2;
      state.ctx.setLineDash([]);
      state.ctx.beginPath();
      traceSuperellipseRect(state.ctx, rect);
      state.ctx.stroke();
      state.ctx.beginPath();
      state.ctx.arc(rect.x + rect.width, rect.y + rect.height, 6, 0, Math.PI * 2);
      state.ctx.fillStyle = "#ffd51f";
      state.ctx.fill();
      state.ctx.strokeStyle = "#171717";
      state.ctx.lineWidth = 2;
      state.ctx.stroke();
      state.ctx.restore();
    }
  }
  if (state.manualRect) {
    const rect = {
      x: state.manualRect.x * state.overlay.clientWidth,
      y: state.manualRect.y * state.overlay.clientHeight,
      width: state.manualRect.width * state.overlay.clientWidth,
      height: state.manualRect.height * state.overlay.clientHeight,
    };
    state.ctx.save();
    state.ctx.strokeStyle = "#ffd51f";
    state.ctx.lineWidth = 2;
    state.ctx.setLineDash([7, 5]);
    state.ctx.beginPath();
    traceSuperellipseRect(state.ctx, rect);
    state.ctx.stroke();
    state.ctx.restore();
  }
}

function manualRectToImage(rect) {
  const displayRect = {
    x: rect.x * state.overlay.clientWidth,
    y: rect.y * state.overlay.clientHeight,
    width: rect.width * state.overlay.clientWidth,
    height: rect.height * state.overlay.clientHeight,
  };
  const scale = Math.max(state.overlay.clientWidth / state.frameW, state.overlay.clientHeight / state.frameH);
  const offsetX = (state.overlay.clientWidth - state.frameW * scale) / 2;
  const offsetY = (state.overlay.clientHeight - state.frameH * scale) / 2;
  const left = Math.max(0, Math.min(state.frameW, (displayRect.x - offsetX) / scale));
  const top = Math.max(0, Math.min(state.frameH, (displayRect.y - offsetY) / scale));
  const right = Math.max(left, Math.min(state.frameW, (displayRect.x + displayRect.width - offsetX) / scale));
  const bottom = Math.max(top, Math.min(state.frameH, (displayRect.y + displayRect.height - offsetY) / scale));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function updateZoomControls() {
  const track = state.stream?.getVideoTracks()[0];
  const capabilities = track?.getCapabilities?.() || {};
  const range = capabilities.zoom;
  const flash = $("flashBtn");
  flash.disabled = !capabilities.torch;
  flash.setAttribute("aria-label", capabilities.torch ? `Turn flash ${state.torch ? "off" : "on"}` : "Flash unavailable");
  flash.title = capabilities.torch ? `Flash ${state.torch ? "on" : "off"}` : "Flash is not supported by this camera";
  const values = range
    ? [...new Set([range.min, 1, 2, 4, 8, range.max].filter((value) => value >= range.min && value <= range.max))]
    : [1];
  const current = track?.getSettings?.().zoom || 1;
  $("zoomRow").innerHTML = values.map((value) =>
    `<button class="zoom-choice${Math.abs(current - value) < 0.05 ? " is-active" : ""}" data-zoom="${value}" ${range ? "" : "disabled"}>${value}x</button>`
  ).join("");
  $("zoomRow").querySelectorAll("[data-zoom]").forEach((button) => {
    button.addEventListener("click", async () => {
      try {
        await track.applyConstraints({ advanced: [{ zoom: Number(button.dataset.zoom) }] });
        updateZoomControls();
      } catch {
        setStatus("That zoom level isn't available on this camera.");
      }
    });
  });
}

function stopTargetTracking() {
  if (state.tracker?.raf) cancelAnimationFrame(state.tracker.raf);
  state.tracker = null;
}

async function zoomToTrackedFrame(tracker, rect) {
  if (tracker.zoomRequested) return false;
  tracker.zoomRequested = true;
  const track = state.stream?.getVideoTracks()[0];
  if (!track?.getCapabilities || !track.applyConstraints) return false;
  const capabilities = track.getCapabilities();
  const current = track.getSettings?.().zoom || 1;
  const displayed = rectToDisplay(rect);
  const target = FrameTracker.zoomForFrame(
    current, capabilities.zoom, displayed.width, displayed.height,
    state.overlay.clientWidth, state.overlay.clientHeight,
  );
  if (!target) return false;
  try {
    await track.applyConstraints({ advanced: [{ zoom: target }] });
    if (state.tracker !== tracker) return false;
    const zoomFactor = target / current;
    const rectCenterX = state.rect.x + state.rect.width / 2;
    const rectCenterY = state.rect.y + state.rect.height / 2;
    state.rect = {
      x: 0.5 + (rectCenterX - 0.5) * zoomFactor - state.rect.width * zoomFactor / 2,
      y: 0.5 + (rectCenterY - 0.5) * zoomFactor - state.rect.height * zoomFactor / 2,
      width: state.rect.width * zoomFactor,
      height: state.rect.height * zoomFactor,
    };
    state.target = {
      x: 0.5 + (state.target.x - 0.5) * zoomFactor,
      y: 0.5 + (state.target.y - 0.5) * zoomFactor,
    };
    drawRects();
    updateZoomControls();
    startTargetTracking(state.rect, state.target, true);
    setStatus("Zoomed to the guide. Capture when the framing looks right.");
    return true;
  } catch {
    return false;
  }
}

function trackingFrame(now) {
  const tracker = state.tracker;
  if (!tracker || !state.stream) return;
  tracker.raf = requestAnimationFrame(trackingFrame);
  if (now - tracker.lastTime < 80 || state.video.readyState < 2) return;
  tracker.lastTime = now;
  tracker.ctx.drawImage(state.video, 0, 0, tracker.width, tracker.height);
  const pixels = tracker.ctx.getImageData(0, 0, tracker.width, tracker.height);
  const gray = FrameTracker.grayscale(pixels.data);
  const match = FrameTracker.trackTemplate(
    gray, tracker.width, tracker.height, tracker.template, tracker.point, 18,
  );
  if (!match || match.score < 0.58) {
    tracker.misses++;
    if (tracker.misses >= 5) {
      stopTargetTracking();
      setStatus("Target lost. Hold steady and scan again.");
    }
    return;
  }
  tracker.misses = 0;
  tracker.point = { x: match.x, y: match.y };
  const crop = viewfinderCrop();
  const minX = crop.x / state.frameW;
  const minY = crop.y / state.frameH;
  const maxX = (crop.x + crop.width) / state.frameW - tracker.frame.width;
  const maxY = (crop.y + crop.height) / state.frameH - tracker.frame.height;
  const x = Math.max(minX, Math.min(maxX, tracker.frame.x + (match.x - tracker.anchor.x) / tracker.width));
  const y = Math.max(minY, Math.min(maxY, tracker.frame.y + (match.y - tracker.anchor.y) / tracker.height));
  state.rect = { ...tracker.frame, x, y };
  state.target = {
    x: tracker.target.x + (match.x - tracker.anchor.x) / tracker.width,
    y: tracker.target.y + (match.y - tracker.anchor.y) / tracker.height,
  };
  state.suggestedFrame = { ...state.rect };
  drawRects();

  const displayed = rectToDisplay(state.rect);
  const aimPoint = state.target
    ? rectToDisplay({ x: state.target.x, y: state.target.y, width: 0, height: 0 })
    : { x: displayed.x + displayed.width / 2, y: displayed.y + displayed.height / 2 };
  const aligned = Math.abs(aimPoint.x - state.overlay.clientWidth / 2) < state.overlay.clientWidth * 0.06 &&
    Math.abs(aimPoint.y - state.overlay.clientHeight / 2) < state.overlay.clientHeight * 0.06;
  if (aligned !== tracker.aligned) {
    tracker.aligned = aligned;
    if (aligned) {
      zoomToTrackedFrame(tracker, state.rect).then((zoomed) => {
        if (!zoomed && state.tracker === tracker) setStatus("On target. Capture to save the exact yellow-frame crop.");
      });
    } else {
      setStatus("Follow the yellow pointer to center the subject.");
    }
  }
}

function startTargetTracking(frame, target, alreadyZoomed = false) {
  stopTargetTracking();
  const scale = Math.min(240 / state.frameW, 240 / state.frameH);
  const width = Math.max(32, Math.round(state.frameW * scale));
  const height = Math.max(32, Math.round(state.frameH * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(state.video, 0, 0, width, height);
  const gray = FrameTracker.grayscale(ctx.getImageData(0, 0, width, height).data);
  const frameBounds = {
    x: frame.x * width, y: frame.y * height,
    width: frame.width * width, height: frame.height * height,
  };
  const focusWidth = Math.min(frameBounds.width, Math.max(28, frameBounds.width * 0.22));
  const focusHeight = Math.min(frameBounds.height, Math.max(28, frameBounds.height * 0.22));
  const targetX = target.x * width, targetY = target.y * height;
  const focus = {
    x: Math.max(frameBounds.x, Math.min(frameBounds.x + frameBounds.width - focusWidth, targetX - focusWidth / 2)),
    y: Math.max(frameBounds.y, Math.min(frameBounds.y + frameBounds.height - focusHeight, targetY - focusHeight / 2)),
    width: focusWidth, height: focusHeight,
  };
  const template = FrameTracker.selectTemplate(gray, width, height, focus, 17);
  if (!template) {
    setStatus("Keep the camera steady; this frame has little detail to track.");
    return;
  }
  state.tracker = {
    canvas, ctx, width, height, template, target: { ...target },
    anchor: { x: template.x, y: template.y },
    point: { x: template.x, y: template.y },
    frame: { ...frame },
    lastTime: 0,
    misses: 0,
    aligned: alreadyZoomed,
    zoomRequested: alreadyZoomed,
    raf: requestAnimationFrame(trackingFrame),
  };
}

async function startCamera() {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus("Camera access isn't available here. Open this page in Safari over HTTPS.");
    return;
  }
  $("startBtn").disabled = true;
  setStatus("Opening camera…");
  try {
    stopTargetTracking();
    state.torch = false;
    state.stream?.getTracks().forEach((track) => track.stop());
    state.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: state.facingMode } },
      audio: false,
    });
    state.video.srcObject = state.stream;
    await state.video.play();
    state.frameW = state.video.videoWidth;
    state.frameH = state.video.videoHeight;
    camera.classList.add("is-live");
    $("intro").hidden = true;
    $("toolbar").hidden = false;
    $("topNote").hidden = false;
    $("liveControls").hidden = false;
    window.scrollTo(0, 0);
    setStatus("");
    updateZoomControls();
    fitOverlay();
  } catch (error) {
    setStatus(error?.name === "NotAllowedError"
      ? "Camera permission is off. Allow camera access in Safari Settings and try again."
      : `Couldn't start the camera. ${error?.message || "Try again in Safari."}`);
  } finally {
    $("startBtn").disabled = false;
  }
}

function parseModelReply(reply) {
  const text = Array.isArray(reply)
    ? reply.map((part) => part.text || "").join("")
    : String(reply || "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The model didn't return framing data. Try scanning again.");
  let result;
  try {
    result = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("The model returned an unreadable frame. Try scanning again.");
  }
  const r = result.rectangle;
  if (!r || !["x", "y", "width", "height"].every((key) => Number.isFinite(r[key]))) {
    throw new Error("The model didn't include a valid frame. Try scanning again.");
  }
  const x = Math.max(0, Math.min(1, r.x));
  const y = Math.max(0, Math.min(1, r.y));
  const right = Math.max(x, Math.min(1, r.x + r.width));
  const bottom = Math.max(y, Math.min(1, r.y + r.height));
  if (right - x < 0.03 || bottom - y < 0.03) throw new Error("The suggested frame was too small. Try scanning again.");
  const point = result.target;
  const target = point && Number.isFinite(point.x) && Number.isFinite(point.y)
    ? { x: Math.max(x, Math.min(right, point.x)), y: Math.max(y, Math.min(bottom, point.y)) }
    : { x: (x + right) / 2, y: (y + bottom) / 2 };
  return { rect: { x, y, width: right - x, height: bottom - y }, target, advice: result.advice || "" };
}

function readFramePreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem("framed_feedback_v1") || "{}");
    const finite = (key) => Number.isFinite(saved[key]) && saved[key] >= 0 ? saved[key] : 0;
    return {
      likes: finite("likes"),
      dislikes: finite("dislikes"),
      likedAspect: finite("likedAspect"),
      likedArea: finite("likedArea"),
      dislikedAspect: finite("dislikedAspect"),
      dislikedArea: finite("dislikedArea"),
    };
  } catch {
    return { likes: 0, dislikes: 0, likedAspect: 0, likedArea: 0, dislikedAspect: 0, dislikedArea: 0 };
  }
}

function framePreferenceHint() {
  const preferences = readFramePreferences();
  const hints = [];
  if (preferences.likes) {
    hints.push(`The user has liked frames averaging aspect ${ (preferences.likedAspect / preferences.likes).toFixed(2) } and area ${Math.round(preferences.likedArea / preferences.likes * 100)}% of the image.`);
  }
  if (preferences.dislikes) {
    hints.push(`The user has disliked frames averaging aspect ${(preferences.dislikedAspect / preferences.dislikes).toFixed(2)} and area ${Math.round(preferences.dislikedArea / preferences.dislikes * 100)}% of the image.`);
  }
  return hints.length ? `Treat these on-device framing preferences as a gentle tie-breaker, not a rule: ${hints.join(" ")}` : "";
}

async function scan() {
  if (!state.stream) { setStatus("Start the camera first."); return; }
  if (!state.key) {
    setStatus("Add your OpenRouter key in Settings to use AI framing.");
    $("settingsPanel").showModal();
    return;
  }
  if (state.video.readyState < 2 || !state.video.videoWidth) {
    setStatus("Waiting for a camera frame…");
    return;
  }

  const button = $("scanBtn");
  button.disabled = true;
  button.querySelector(".scan-label").textContent = "Reading scene…";
  stopTargetTracking();
  try {
    state.frameW = state.video.videoWidth;
    state.frameH = state.video.videoHeight;
    const crop = viewfinderCrop();
    const scale = Math.min(1, 768 / Math.max(crop.width, crop.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(crop.width * scale);
    canvas.height = Math.round(crop.height * scale);
    canvas.getContext("2d").drawImage(
      state.video,
      crop.x, crop.y, crop.width, crop.height,
      0, 0, canvas.width, canvas.height,
    );
    const image = canvas.toDataURL("image/jpeg", 0.68);
    setStatus("Finding a thoughtful composition…");

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${state.key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openrouter/free",
        max_tokens: 180,
        temperature: 0.2,
        messages: [
          { role: "system", content: "You are a thoughtful photography composition coach. Return only valid JSON with no markdown." },
          { role: "user", content: [
            { type: "text", text: `Look at this live camera scene. Suggest one useful crop rectangle and one point on the main subject to track while the camera moves. Return JSON exactly like {"rectangle":{"x":0.1,"y":0.1,"width":0.8,"height":0.8},"target":{"x":0.5,"y":0.5},"advice":"Short practical camera-position advice."}. Coordinates are normalized 0..1 relative to the image, origin top-left. The rectangle must fit inside the image and target must lie on the main subject inside that rectangle. Avoid claiming there is one objectively perfect composition. ${framePreferenceHint()}` },
            { type: "image_url", image_url: { url: image } },
          ] },
        ],
      }),
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(error?.error?.message || `OpenRouter returned ${response.status}. Check your key or try again later.`);
    }
    const body = await response.json();
    const parsed = parseModelReply(body?.choices?.[0]?.message?.content);
    state.rect = {
      x: (crop.x + parsed.rect.x * crop.width) / state.frameW,
      y: (crop.y + parsed.rect.y * crop.height) / state.frameH,
      width: parsed.rect.width * crop.width / state.frameW,
      height: parsed.rect.height * crop.height / state.frameH,
    };
    state.target = {
      x: (crop.x + parsed.target.x * crop.width) / state.frameW,
      y: (crop.y + parsed.target.y * crop.height) / state.frameH,
    };
    state.advice = parsed.advice;
    state.manualRect = null;
    state.suggestedFrame = { ...state.rect };
    drawRects();
    setStatus(`${parsed.advice ? `${parsed.advice} ` : ""}Follow the yellow pointer to center the subject.`);
    startTargetTracking(state.rect, state.target);
  } catch (error) {
    setStatus(error?.message || "Scan failed. Check your connection and try again.");
  } finally {
    button.disabled = false;
    button.querySelector(".scan-label").textContent = "Find a frame";
  }
}

let dragStart = null;
state.overlay.addEventListener("pointerdown", (event) => {
  if (!state.drawMode) return;
  state.overlay.setPointerCapture(event.pointerId);
  const bounds = state.overlay.getBoundingClientRect();
  dragStart = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
});
state.overlay.addEventListener("pointerup", (event) => {
  if (!dragStart) return;
  const bounds = state.overlay.getBoundingClientRect();
  const x = Math.max(0, Math.min(bounds.width, event.clientX - bounds.left));
  const y = Math.max(0, Math.min(bounds.height, event.clientY - bounds.top));
  const width = Math.abs(x - dragStart.x);
  const height = Math.abs(y - dragStart.y);
  if (width > 12 && height > 12) {
    state.manualRect = {
      x: Math.min(dragStart.x, x) / bounds.width,
      y: Math.min(dragStart.y, y) / bounds.height,
      width: width / bounds.width,
      height: height / bounds.height,
    };
    state.rect = null;
    drawRects();
    setStatus("Your frame is set. Move the camera to compose the shot.");
  }
  dragStart = null;
  state.drawMode = false;
  state.overlay.classList.remove("draw-active");
  $("drawBtn").setAttribute("aria-pressed", "false");
  $("drawLabel").textContent = "My frame";
});
state.overlay.addEventListener("pointercancel", () => { dragStart = null; });

$("startBtn").addEventListener("click", startCamera);
$("homeBtn").addEventListener("click", (event) => {
  event.preventDefault();
  stopTargetTracking();
  if (state.stream) {
    state.stream.getTracks().forEach((track) => track.stop());
    state.stream = null;
  }
  state.video.srcObject = null;
  state.rect = null;
  state.target = null;
  state.suggestedFrame = null;
  state.manualRect = null;
  state.drawMode = false;
  state.overlay.classList.remove("draw-active");
  camera.classList.remove("is-live");
  $("intro").hidden = false;
  $("toolbar").hidden = true;
  $("topNote").hidden = true;
  $("liveControls").hidden = true;
  $("drawBtn").setAttribute("aria-pressed", "false");
  $("drawLabel").textContent = "My frame";
  setStatus("");
  window.scrollTo(0, 0);
  fitOverlay();
});
$("scanBtn").addEventListener("click", scan);
$("ratioBtn").addEventListener("click", () => {
  const ratios = ["3:4", "4:3", "1:1", "9:16"];
  state.aspectRatio = ratios[(ratios.indexOf(state.aspectRatio) + 1) % ratios.length];
  $("ratioBtn").textContent = `${state.aspectRatio}⌄`;
  $("viewfinder").style.setProperty("--view-ratio", state.aspectRatio.replace(":", " / "));
  fitOverlay();
});
$("switchBtn").addEventListener("click", async () => {
  state.facingMode = state.facingMode === "environment" ? "user" : "environment";
  await startCamera();
});
$("timerBtn").addEventListener("click", () => {
  state.timer = state.timer === 0 ? 3 : state.timer === 3 ? 10 : 0;
  $("timerBtn").textContent = state.timer ? `${state.timer}s` : "◷";
  setStatus(state.timer ? `${state.timer}-second timer set.` : "Timer off.");
});
$("flashBtn").addEventListener("click", async () => {
  const track = state.stream?.getVideoTracks()[0];
  if (!track?.getCapabilities?.().torch) return;
  try {
    state.torch = !state.torch;
    await track.applyConstraints({ advanced: [{ torch: state.torch }] });
    $("flashBtn").setAttribute("aria-label", `Turn flash ${state.torch ? "off" : "on"}`);
    setStatus(`Flash ${state.torch ? "on" : "off"}.`);
  } catch {
    state.torch = false;
    setStatus("Flash could not be changed on this camera.");
  }
});
$("drawBtn").addEventListener("click", () => {
  if (state.drawMode) {
    stopTargetTracking();
    state.manualRect = { x: 0.2, y: 0.2, width: 0.6, height: 0.6 };
    state.rect = null;
    state.target = null;
    state.suggestedFrame = null;
    state.drawMode = false;
    state.overlay.classList.remove("draw-active");
    $("drawBtn").setAttribute("aria-pressed", "false");
    $("drawLabel").textContent = "My frame";
    drawRects();
    setStatus("A centered guide is set. Move the camera to compose the shot.");
    return;
  }
  stopTargetTracking();
  state.rect = null;
  state.target = null;
  state.suggestedFrame = null;
  drawRects();
  state.drawMode = true;
  state.overlay.classList.add("draw-active");
  $("drawBtn").setAttribute("aria-pressed", "true");
  $("drawLabel").textContent = "Center frame";
  setStatus("Drag to place a frame, or tap again for a centered guide.");
});
$("captureBtn").addEventListener("click", async () => {
  if (!state.stream || state.video.readyState < 2) { setStatus("Start the camera first."); return; }
  if (state.timer) {
    for (let seconds = state.timer; seconds > 0; seconds--) {
      setStatus(`Taking photo in ${seconds}…`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  stopTargetTracking();
  const captureMotion = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (captureMotion) {
    camera.classList.add("is-capturing");
    setTimeout(() => camera.classList.remove("is-capturing"), 170);
  }
  const crop = state.rect
    ? { x: state.rect.x * state.frameW, y: state.rect.y * state.frameH, width: state.rect.width * state.frameW, height: state.rect.height * state.frameH }
    : state.manualRect
      ? manualRectToImage(state.manualRect)
      : viewfinderCrop();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(crop.width);
  canvas.height = Math.round(crop.height);
  canvas.getContext("2d").drawImage(state.video, crop.x, crop.y, crop.width, crop.height, 0, 0, canvas.width, canvas.height);
  state.photo = canvas.toDataURL("image/jpeg", 0.94);
  state.photoRect = state.suggestedFrame ? { ...state.rect } : null;
  state.photoRated = false;
  state.edit = { look: "original", brightness: 100, contrast: 100, warmth: 0, effect: "none", frame: "none" };
  $("editImage").src = state.photo;
  renderEditOptions("looks");
  updateEditPreview();
  renderFrameFeedback();
  setStatus("");
  setTimeout(() => {
    $("editScreen").hidden = false;
    camera.classList.add("is-editing");
  }, captureMotion ? 150 : 0);
});

const editLooks = [
  ["original", "Original", "none"],
  ["cine", "CINE", "contrast(1.08) saturate(.86)"],
  ["honey", "HONEY", "sepia(.22) saturate(1.12)"],
  ["sienna", "SIENNA", "sepia(.34) contrast(1.04)"],
  ["arc", "ARC", "contrast(1.18) saturate(.72)"],
  ["mono", "MONO", "grayscale(1) contrast(1.08)"],
];
function editFilter() {
  const look = editLooks.find(([id]) => id === state.edit.look)?.[2] || "none";
  return `${look} brightness(${state.edit.brightness}%) contrast(${state.edit.contrast}%) sepia(${state.edit.warmth}%)`;
}
function updateEditPreview() {
  $("editImage").style.filter = editFilter();
  $("frameOverlay").className = `frame-${state.edit.frame}${state.edit.effect === "vignette" ? " has-vignette" : ""}${state.edit.effect === "grain" ? " has-grain" : ""}`;
}
function renderEditOptions(tab) {
  document.querySelectorAll(".edit-tab").forEach((button) => button.classList.toggle("is-selected", button.dataset.tab === tab));
  const options = $("editOptions");
  if (tab === "looks") {
    options.innerHTML = editLooks.map(([id, label, filter]) => `<button class="look-option${state.edit.look === id ? " is-active" : ""}" data-look="${id}"><span class="look-thumb" style="background-image:url('${state.photo}');filter:${filter}"></span><span>${label}</span></button>`).join("");
    options.querySelectorAll("[data-look]").forEach((button) => button.addEventListener("click", () => {
      state.edit.look = button.dataset.look; renderEditOptions("looks"); updateEditPreview();
    }));
  } else if (tab === "adjust") {
    options.innerHTML = [["brightness","Brightness",state.edit.brightness,50,150],["contrast","Contrast",state.edit.contrast,50,150],["warmth","Warmth",state.edit.warmth,0,50]].map(([key,label,value,min,max]) =>
      `<label class="adjust-control"><span>${label}</span><input type="range" min="${min}" max="${max}" value="${value}" data-adjust="${key}"></label>`
    ).join("");
    options.querySelectorAll("[data-adjust]").forEach((input) => input.addEventListener("input", () => {
      state.edit[input.dataset.adjust] = Number(input.value); updateEditPreview();
    }));
  } else {
    const choices = tab === "effects" ? [["none","None"],["vignette","Vignette"],["grain","Grain"]] : [["none","None"],["white","White"],["instant","Instant"]];
    const key = tab === "effects" ? "effect" : "frame";
    options.innerHTML = choices.map(([id,label]) => `<button class="edit-choice${tab === "frames" ? " frame-choice" : ""}${state.edit[key] === id ? " is-active" : ""}" data-choice="${id}">${tab === "frames" ? `<span class="frame-choice-preview frame-${id}" style="background-image:url('${state.photo}')"></span>` : ""}<span>${label}</span></button>`).join("");
    options.querySelectorAll("[data-choice]").forEach((button) => button.addEventListener("click", () => {
      state.edit[key] = button.dataset.choice; renderEditOptions(tab); updateEditPreview();
    }));
  }
}
function renderFrameFeedback() {
  const preferences = readFramePreferences();
  $("frameFeedback").hidden = !state.photoRect;
  $("likeCount").textContent = String(preferences.likes);
  $("dislikeCount").textContent = String(preferences.dislikes);
  $("likeFrame").disabled = state.photoRated;
  $("dislikeFrame").disabled = state.photoRated;
  $("likeFrame").setAttribute("aria-pressed", String(state.photoRated === "like"));
  $("dislikeFrame").setAttribute("aria-pressed", String(state.photoRated === "dislike"));
}
function rateFrame(liked) {
  if (!state.photoRect || state.photoRated) return;
  const preferences = readFramePreferences();
  const area = state.photoRect.width * state.photoRect.height;
  const aspect = state.photoRect.width / state.photoRect.height;
  if (liked) {
    preferences.likes++;
    preferences.likedArea += area;
    preferences.likedAspect += aspect;
  } else {
    preferences.dislikes++;
    preferences.dislikedArea += area;
    preferences.dislikedAspect += aspect;
  }
  try {
    localStorage.setItem("framed_feedback_v1", JSON.stringify(preferences));
  } catch {
    setStatus("The rating could not be saved on this device.");
    return;
  }
  state.photoRated = liked ? "like" : "dislike";
  renderFrameFeedback();
  setStatus("Thanks — your framing preference is saved on this device.");
}
document.querySelectorAll(".edit-tab").forEach((button) => button.addEventListener("click", () => renderEditOptions(button.dataset.tab)));
function saveEditedPhoto() {
  if (!state.photo) return;
  const image = new Image();
  image.onload = () => {
    const border = state.edit.frame === "none" ? 0 : Math.round(image.width * (state.edit.frame === "instant" ? 0.055 : 0.025));
    const caption = state.edit.frame === "instant" ? Math.round(image.width * 0.035) : 0;
    const canvas = document.createElement("canvas");
    canvas.width = image.width + border * 2;
    canvas.height = image.height + border * 2 + caption;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = state.edit.frame === "none" ? "#000" : "#f6f5f0";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = editFilter();
    ctx.drawImage(image, border, border, image.width, image.height);
    ctx.filter = "none";
    if (state.edit.effect === "vignette") {
      const gradient = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.width * .18, canvas.width / 2, canvas.height / 2, canvas.width * .72);
      gradient.addColorStop(0, "transparent"); gradient.addColorStop(1, "rgba(0,0,0,.42)");
      ctx.fillStyle = gradient; ctx.fillRect(border, border, image.width, image.height);
    }
    if (state.edit.effect === "grain") {
      const tile = document.createElement("canvas");
      tile.width = 64; tile.height = 64;
      const tileCtx = tile.getContext("2d");
      const noise = tileCtx.createImageData(tile.width, tile.height);
      for (let i = 0; i < noise.data.length; i += 4) {
        const shade = Math.random() > .5 ? 255 : 0;
        noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = shade;
        noise.data[i + 3] = 18;
      }
      tileCtx.putImageData(noise, 0, 0);
      ctx.fillStyle = ctx.createPattern(tile, "repeat");
      ctx.fillRect(border, border, image.width, image.height);
    }
    if (state.edit.frame === "instant") {
      ctx.fillStyle = "#777"; ctx.textAlign = "center"; ctx.font = `${Math.round(image.width * .025)}px sans-serif`;
      ctx.fillText("Shot on Frame", canvas.width / 2, image.height + border * 1.55);
    }
    canvas.toBlob((blob) => {
      if (!blob) { setStatus("Couldn't save this photo."); return; }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url; link.download = `frame-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      $("editScreen").hidden = true; camera.classList.remove("is-editing");
      setStatus("Photo saved.");
    }, "image/jpeg", .94);
  };
  image.src = state.photo;
}
$("saveEditBottom").addEventListener("click", saveEditedPhoto);
$("likeFrame").addEventListener("click", () => rateFrame(true));
$("dislikeFrame").addEventListener("click", () => rateFrame(false));
$("editBack").addEventListener("click", () => { $("editScreen").hidden = true; camera.classList.remove("is-editing"); setStatus(""); });
$("discardEdit").addEventListener("click", () => { $("editScreen").hidden = true; camera.classList.remove("is-editing"); setStatus("Ready for another shot."); });
$("settingsBtn").addEventListener("click", () => {
  $("keyInput").value = state.key;
  try {
    $("rememberKey").checked = Boolean(localStorage.getItem("framed_key"));
  } catch {
    $("rememberKey").checked = false;
  }
  $("settingsPanel").showModal();
});
$("keySave").addEventListener("click", () => {
  const key = $("keyInput").value.trim();
  if (!key) { setStatus("Paste an OpenRouter key first."); return; }
  const remember = $("rememberKey").checked;
  try {
    if (remember) {
      localStorage.setItem("framed_key", key);
      sessionStorage.removeItem("framed_key");
    } else {
      localStorage.removeItem("framed_key");
      sessionStorage.setItem("framed_key", key);
    }
  } catch {
    setStatus("This browser blocked key storage. Check its storage/privacy settings.");
    return;
  }
  state.key = key;
  $("settingsPanel").close();
  setStatus(remember ? "Key remembered on this device." : "Key saved for this browser session.");
});
$("keyClear").addEventListener("click", () => {
  try {
    localStorage.removeItem("framed_key");
    sessionStorage.removeItem("framed_key");
  } catch {
    setStatus("This browser blocked key removal. Check its storage/privacy settings.");
    return;
  }
  state.key = "";
  $("keyInput").value = "";
  $("settingsPanel").close();
  setStatus("Key cleared.");
});

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && state.stream &&
      !state.stream.getVideoTracks().some((track) => track.readyState === "live")) {
    startCamera();
  }
});
window.addEventListener("pagehide", () => {
  stopTargetTracking();
  state.stream?.getTracks().forEach((track) => track.stop());
});
window.addEventListener("resize", fitOverlay);
