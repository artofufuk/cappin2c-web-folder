/* Run with node check_camera.cjs from any directory. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scene = vm.createContext({ Math, Float32Array, Uint32Array });
vm.runInContext(
  fs.readFileSync(path.join(__dirname, '../../assets/scripts/circuit-board.js'), 'utf8'),
  scene
);
const mesh = scene.cappBoardGeometry();
const panelAspect = (1960 * 0.53) / 711;
const vertices = mesh.vertices;
const points = [];
const unique = new Set();
let floor = Infinity;
for (let i = 0; i < vertices.length; i += 10) {
  if (Math.floor(vertices[i + 9] / 8) < 6) floor = Math.min(floor, vertices[i + 2]);
}
function push(x, y, z) {
  const key = x + ',' + y + ',' + z;
  if (unique.has(key)) return;
  points.push(x, y, z);
  unique.add(key);
}
for (let i = 0; i < vertices.length; i += 10) {
  const x = vertices[i],
    y = vertices[i + 1],
    z = vertices[i + 2];
  const birth = Math.floor(vertices[i + 9] / 8);
  // The assembly shader translates only these groups. Both endpoints bound
  // every intermediate point along the translation in perspective projection.
  const rise = birth === 4 || birth === 5 ? 0.235 : 0;
  for (const depth of [z, z + rise]) {
    push(x, y, depth);
    if (birth < 6) {
      const height = depth - floor + 0.03;
      push(x + 0.21 * height, y - 0.24 * height, floor - 0.012);
    }
  }
}
const positions = new Float64Array(points);
const epsilon = 0.00001;
function bounds(camera, xyz) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  const { eye, right, up, forward, scale, offset } = camera;
  for (let i = 0; i < xyz.length; i += 3) {
    const x = xyz[i] - eye[0],
      y = xyz[i + 1] - eye[1],
      z = xyz[i + 2] - eye[2];
    const depth = x * forward[0] + y * forward[1] + z * forward[2];
    if (depth <= 0) throw new Error('Geometry behind the camera');
    const px =
      (1 + offset[0] + (scale[0] * (x * right[0] + y * right[1] + z * right[2])) / depth) / 2;
    const py = (1 - offset[1] - (scale[1] * (x * up[0] + y * up[1] + z * up[2])) / depth) / 2;
    x0 = Math.min(x0, px);
    x1 = Math.max(x1, px);
    y0 = Math.min(y0, py);
    y1 = Math.max(y1, py);
  }
  return [x0, y0, 1 - x1, 1 - y1];
}
const minimum = [1, 1, 1, 1];
const samplesPerStage = 120;
for (let j = 0; j <= samplesPerStage * 5; j++) {
  const time = j / samplesPerStage;
  const camera = scene.cappBoardCamera(time, 'panel', panelAspect);
  const margin = bounds(camera, positions);
  margin.forEach((v, i) => {
    assert(v >= (i % 2 === 0 ? 0.06 : 0.08) - epsilon, 'Edge margin at stage ' + time);
    minimum[i] = Math.min(minimum[i], v);
  });
  const hero = scene.cappBoardCamera(time, 'hero', 1960 / 711);
  assert(Math.abs(hero.scale[0] - 0.53 * camera.scale[0]) < epsilon);
  assert(Math.abs(hero.offset[0] - (0.47 + 0.53 * camera.offset[0])) < epsilon);
}
// Scale to the available space without cropping either axis. These include
// the site's 320px phone, narrow tablet, wide tablet and desktop envelopes.
for (const [w, h] of [
  [232, 200],
  [302, 218],
  [612, 336],
  [314, 375],
  [373, 360],
  [700, 523],
  [954, 697],
  [1295, 929],
]) {
  const k = Math.min(w / 1038.8, h / 711);
  const px = [(w - 1038.8 * k) / 2, (h - 711 * k) / 2];
  const actual = minimum.map((v, i) => px[i % 2] + v * (i % 2 ? 711 : 1038.8) * k);
  assert(Math.min(...actual) > 12);
  console.log(
    w + 'x' + h,
    'minimum four margins (px)',
    actual.map((v) => v.toFixed(1)).join(' / ')
  );
}
console.log(
  '601 sampled camera positions,',
  positions.length / 3,
  'distinct model and shadow positions.'
);
console.log(
  'Minimum fractions, left / top / right / bottom:',
  minimum.map((v) => v.toFixed(4)).join(' / ')
);
