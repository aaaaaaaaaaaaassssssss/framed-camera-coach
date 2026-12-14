const test = require("node:test");
const assert = require("node:assert/strict");
const { grayscale, selectTemplate, trackTemplate, zoomForFrame } = require("../tracking.js");

function texture(width, height) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  let seed = 41;
  for (let i = 0; i < width * height; i++) {
    seed = (seed * 48271) % 2147483647;
    rgba[i * 4] = seed % 256;
    rgba[i * 4 + 1] = rgba[i * 4];
    rgba[i * 4 + 2] = rgba[i * 4];
    rgba[i * 4 + 3] = 255;
  }
  return grayscale(rgba);
}

test("tracker locates a textured patch after camera motion", () => {
  const width = 96, height = 72;
  const first = texture(width, height);
  const template = selectTemplate(first, width, height, { x: 20, y: 15, width: 50, height: 40 }, 9);
  assert.ok(template, "should choose a textured anchor within the suggested frame");

  const dx = 5, dy = -3;
  const moved = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const sx = x - dx, sy = y - dy;
    if (sx >= 0 && sx < width && sy >= 0 && sy < height) moved[y * width + x] = first[sy * width + sx];
  }
  const found = trackTemplate(moved, width, height, template, template, 9);
  assert.ok(found);
  assert.ok(found.score > 0.9);
  assert.equal(found.x, template.x + dx);
  assert.equal(found.y, template.y + dy);
});

test("tracker declines featureless frames", () => {
  const flat = new Uint8Array(64 * 48).fill(128);
  assert.equal(selectTemplate(flat, 64, 48, { x: 8, y: 8, width: 48, height: 32 }, 9), null);
  const lowTexture = new Uint8Array(64 * 48);
  for (let i = 0; i < lowTexture.length; i++) lowTexture[i] = i % 2 ? 135 : 121;
  assert.equal(selectTemplate(lowTexture, 64, 48, { x: 8, y: 8, width: 48, height: 32 }, 9), null);
});

test("tracker stays on its current position when repeated texture is ambiguous", () => {
  const width = 64, height = 48;
  const pattern = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    pattern[y * width + x] = (Math.floor(x / 4) + Math.floor(y / 4)) % 2 ? 230 : 24;
  }
  const template = selectTemplate(pattern, width, height, { x: 16, y: 12, width: 32, height: 24 }, 9);
  assert.ok(template);
  const found = trackTemplate(pattern, width, height, template, template, 10);
  assert.equal(found.x, template.x);
  assert.equal(found.y, template.y);
});

test("frame zoom uses only supported optical zoom and clamps to device maximum", () => {
  assert.equal(zoomForFrame(1, { min: 1, max: 4 }, 100, 200, 300, 400), 2);
  assert.equal(zoomForFrame(1, undefined, 100, 200, 300, 400), null);
  assert.equal(zoomForFrame(1, { min: 1, max: 1.5 }, 100, 200, 300, 400), 1.5);
});
