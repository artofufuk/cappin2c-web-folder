'use strict';

/* Five test locations on the C2 measurement board, in model coordinates. */
const CAPP_BOARD_ANCHORS = [
  [-1.836, -1.12, 0.092],
  [-1.33, -0.5655, 0.109],
  [0.94, -0.418, 0.092],
  [-0.03, -0.005, 0.298],
  [1.58, -0.8, 0.097],
];
let cappBoardMesh = null;
function cappBoardGeometry() {
  if (cappBoardMesh) return cappBoardMesh;
  const vertices = [],
    indices = [];
  let birth = 1;
  const mask = [0.702, 0.704, 0.672],
    underside = [0.145, 0.151, 0.153],
    core = [0.228, 0.239, 0.243];
  const steel = [0.66, 0.7, 0.72],
    solder = [0.4, 0.43, 0.45],
    gold = [0.525, 0.538, 0.545],
    darkGold = [0.263, 0.276, 0.282];
  const black = [0.067, 0.073, 0.078],
    graphite = [0.122, 0.13, 0.138],
    print = [0.275, 0.287, 0.293];
  const amber = [0.414, 0.411, 0.39],
    red = [0.215, 0.224, 0.228],
    wire = [0.336, 0.353, 0.36];
  const Z = 0.089;
  const anchors = CAPP_BOARD_ANCHORS.map((p) => p.slice());
  function face(points, color, id = 0) {
    const [a, b, c] = points;
    const u = b.map((x, i) => x - a[i]),
      v = c.map((x, i) => x - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n);
    if (len < 1e-10) return;
    const start = vertices.length / 10;
    for (const p of points)
      vertices.push(...p, n[0] / len, n[1] / len, n[2] / len, ...color, id + 8 * birth);
    for (let i = 1; i < points.length - 1; i++) indices.push(start, start + i, start + i + 1);
  }
  function polygon(x, y, w, h, chamfer) {
    const a = w / 2,
      b = h / 2,
      c = Math.min(chamfer, a * 0.7, b * 0.7);
    return [
      [-a + c, -b],
      [a - c, -b],
      [a, -b + c],
      [a, b - c],
      [a - c, b],
      [-a + c, b],
      [-a, b - c],
      [-a, -b + c],
    ].map((p) => [p[0] + x, p[1] + y]);
  }
  function band(lower, upper, c, id = 0) {
    for (let i = 0; i < lower.length; i++) {
      const j = (i + 1) % lower.length;
      face([lower[i], lower[j], upper[j], upper[i]], c, id);
    }
  }
  function box(x, y, z, w, h, d, color, chamfer = 0.012, bevel = 0.006, id = 0) {
    const xy = polygon(x, y, w, h, chamfer);
    const b = Math.min(bevel, d * 0.35, w * 0.16, h * 0.16);
    const lower = xy.map((p) => [...p, z]),
      mid = xy.map((p) => [...p, z + d - b]);
    const upper = polygon(x, y, w - b * 2, h - b * 2, Math.max(0.001, chamfer - b * 0.3)).map(
      (p) => [...p, z + d]
    );
    band(lower, mid, color, id);
    band(mid, upper, color, id);
    face(upper, color, id);
  }
  function stroke(path, width, z, color, id = 0) {
    const h = width / 2;
    const side = (p, q) => {
      const x = q[0] - p[0],
        y = q[1] - p[1],
        l = Math.hypot(x, y) || 1;
      return [-y / l, x / l];
    };
    const borders = path.map((p, i) => {
      const a = side(path[Math.max(0, i - 1)], p),
        b = side(p, path[Math.min(i + 1, path.length - 1)]);
      let nx = a[0] + b[0],
        ny = a[1] + b[1],
        len = Math.hypot(nx, ny) || 1;
      nx /= len;
      ny /= len;
      const neighbor = i ? a : b,
        length = h / Math.max(0.4, nx * neighbor[0] + ny * neighbor[1]);
      return [
        [p[0] + nx * length, p[1] + ny * length, z],
        [p[0] - nx * length, p[1] - ny * length, z],
      ];
    });
    for (let i = 1; i < path.length; i++)
      face([borders[i - 1][0], borders[i - 1][1], borders[i][1], borders[i][0]], color, id);
  }
  function ring(cx, cy, rIn, rOut, z, color, id = 0, segments = 30) {
    for (let i = 0; i < segments; i++) {
      const a = (i * 2 * Math.PI) / segments,
        b = ((i + 1) * 2 * Math.PI) / segments;
      const p = (r, t) => [cx + r * Math.cos(t), cy + r * Math.sin(t), z];
      face([p(rIn, a), p(rOut, a), p(rOut, b), p(rIn, b)], color, id);
    }
  }
  function disc(cx, cy, r, z, color, id = 0) {
    const p = Array.from({ length: 22 }, (_, i) => [
      cx + r * Math.cos((2 * Math.PI * i) / 22),
      cy + r * Math.sin((2 * Math.PI * i) / 22),
      z,
    ]);
    face(p, color, id);
  }
  function via(x, y, size = 0.035, id = 0) {
    disc(x, y, size, Z + 0.003, darkGold, id);
    ring(x, y, size * 0.49, size, Z + 0.004, gold, id, 14);
    disc(x, y, size * 0.42, Z + 0.005, underside, id);
  }
  const halfW = 2.25,
    halfH = 1.4,
    rad = 0.17,
    hole = 0.097;
  const signed = (x, y) => {
    let a = Math.abs(x) - halfW + rad,
      b = Math.abs(y) - halfH + rad;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - rad;
  };
  const xs = [-halfW, -1.68, 1.68, halfW],
    ys = [-halfH, -0.82, 0.82, halfH];
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 3; i++) {
      const x0 = xs[i],
        x1 = xs[i + 1],
        y0 = ys[j],
        y1 = ys[j + 1];
      if (i === 1 || j === 1) {
        const p = [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ];
        face(
          p.map((a) => [...a, Z]),
          mask
        );
        face(
          p
            .slice()
            .reverse()
            .map((a) => [...a, -0.055]),
          underside
        );
        continue;
      }
      const cx = i ? 1.97 : -1.97,
        cy = j ? 1.12 : -1.12;
      const cornerAngles = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ].map(([x, y]) => (Math.atan2(y - cy, x - cx) + 2 * Math.PI) % (2 * Math.PI));
      const angles = [
        ...Array.from({ length: 64 }, (_, k) => (2 * Math.PI * k) / 64),
        ...cornerAngles,
      ].sort((a, b) => a - b);
      function edge(a, depth) {
        const dx = Math.cos(a),
          dy = Math.sin(a);
        let high = Math.min(
            dx > 0 ? (x1 - cx) / dx : dx < 0 ? (x0 - cx) / dx : 999,
            dy > 0 ? (y1 - cy) / dy : dy < 0 ? (y0 - cy) / dy : 999
          ),
          low = 0;
        if (signed(cx + dx * high, cy + dy * high) > 0) {
          for (let k = 0; k < 18; k++) {
            const m = (high + low) / 2;
            if (signed(cx + dx * m, cy + dy * m) > 0) high = m;
            else low = m;
          }
        }
        return [cx + dx * high, cy + dy * high, depth];
      }
      const inner = (a, z) => [cx + hole * Math.cos(a), cy + hole * Math.sin(a), z];
      for (let k = 0; k < angles.length; k++) {
        const a = angles[k],
          b = angles[(k + 1) % angles.length];
        face([inner(a, Z), edge(a, Z), edge(b, Z), inner(b, Z)], mask);
        face([inner(b, -0.055), edge(b, -0.055), edge(a, -0.055), inner(a, -0.055)], underside);
        face([inner(a, -0.055), inner(a, Z), inner(b, Z), inner(b, -0.055)], darkGold);
      }
      ring(cx, cy, hole, 0.16, Z + 0.002, solder, 1, 50);
      ring(cx, cy, 0.147, 0.159, Z + 0.003, steel, 1, 50);
      ring(cx, cy, 0.103, 0.115, Z + 0.003, gold, 1, 50);
    }
  function perimeter(z) {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 2,
        cx = i < 2 ? halfW - rad : -halfW + rad,
        cy = i === 0 || i === 3 ? -halfH + rad : halfH - rad;
      for (let k = 0; k <= 14; k++) {
        const a = angle + (Math.PI * 0.5 * k) / 14;
        out.push([cx + rad * Math.cos(a), cy + rad * Math.sin(a), z]);
      }
    }
    return out;
  }
  const laminate = [
    [-0.055, underside],
    [-0.04, darkGold],
    [-0.034, core],
    [-0.001, darkGold],
    [0.006, core],
    [0.065, darkGold],
    [0.072, mask],
    [Z, mask],
  ];
  for (let i = 1; i < laminate.length; i++)
    band(perimeter(laminate[i - 1][0]), perimeter(laminate[i][0]), laminate[i][1]);

  const alphabet = {
    A: ['06 23 46', '15 35'],
    B: ['06 00 30 41 42 33 03', '33 44 45 36 06'],
    C: ['40 10 01 05 16 46'],
    D: ['06 00 20 41 45 26 06'],
    E: ['40 00 06 46', '03 33'],
    F: ['40 00 06', '03 33'],
    G: ['40 10 01 05 16 46 43 23'],
    H: ['00 06', '40 46', '03 43'],
    I: ['10 30', '20 26', '16 36'],
    J: ['10 40 45 36 16 05'],
    K: ['00 06', '40 03 46'],
    L: ['00 06 46'],
    M: ['06 00 23 40 46'],
    N: ['06 00 46 40'],
    O: ['10 30 41 45 36 16 05 01 10'],
    P: ['06 00 30 41 42 33 03'],
    Q: ['10 30 41 45 36 16 05 01 10', '24 46'],
    R: ['06 00 30 41 42 33 03', '23 46'],
    S: ['40 10 01 02 13 33 44 45 36 06'],
    T: ['00 40', '20 26'],
    U: ['00 05 16 36 45 40'],
    V: ['00 26 40'],
    W: ['00 16 23 36 40'],
    X: ['00 46', '40 06'],
    Y: ['00 23 40', '23 26'],
    Z: ['00 40 06 46'],
    0: ['10 30 41 45 36 16 05 01 10'],
    1: ['12 20 26', '06 46'],
    2: ['00 30 41 42 06 46'],
    3: ['00 30 41 42 23 43 45 36 06'],
    4: ['30 03 43', '30 36'],
    5: ['40 00 03 33 44 45 36 06'],
    6: ['40 10 01 05 16 36 45 44 33 03'],
    7: ['00 40 16'],
    8: ['10 30 41 42 33 13 02 01 10', '13 04 05 16 36 45 44 33'],
    9: ['46 41 30 10 01 02 13 43'],
    '.': ['26 36'],
    '-': ['03 33'],
  };
  function label(text, x, y, size, z = Z + 0.004, color = print) {
    [...text].forEach((ch, i) => {
      for (const line of alphabet[ch] || []) {
        const path = line
          .split(' ')
          .map((p) => [x + ((i * 6 + Number(p[0])) * size) / 6, y - (Number(p[1]) * size) / 6]);
        stroke(path, size * 0.105, z, color);
      }
    });
  }
  function trace(path, width = 0.023, color = wire, id = 0) {
    stroke(path, width + 0.013, Z + 0.001, [0.442, 0.457, 0.46]);
    stroke(path, width, Z + 0.002, color, id);
  }
  birth = 3;
  // Differential outputs fan past the MCU towards a bank of test pads.
  for (let k = 0; k < 8; k++) {
    const y = -0.31 + k * 0.084,
      tx = 0.69 + k * 0.058,
      ey = y - 0.39;
    trace(
      [
        [0.44, y],
        [tx, y],
        [tx + 0.39, ey],
        [1.43 + k * 0.025, ey],
        [1.55 + k * 0.025, ey - 0.12],
      ],
      0.02,
      k === 1 || k === 5 ? darkGold : wire,
      3
    );
    via(1.55 + k * 0.025, ey - 0.12, 0.026, 3);
  }
  for (let k = 0; k < 9; k++) {
    const x = -0.36 + k * 0.083,
      dy = 0.62 + k * 0.032;
    trace(
      [
        [x, 0.39],
        [x, dy],
        [x - 0.2, dy + 0.2],
        [x - 0.2, 1.02],
      ],
      0.017,
      k % 3 === 0 ? darkGold : wire
    );
  }
  for (let k = 0; k < 6; k++) {
    const y = 0.26 - k * 0.085;
    trace(
      [
        [-0.47, y],
        [-0.7 - k * 0.045, y],
        [-0.91 - k * 0.045, y + 0.21],
        [-1.48, y + 0.21],
        [-1.63, y + 0.36],
      ],
      0.02,
      wire
    );
  }
  for (let k = 0; k < 7; k++) {
    const x = -0.29 + k * 0.08;
    trace(
      [
        [x, -0.4],
        [x, -0.63 - k * 0.031],
        [x + 0.29, -0.92 - k * 0.031],
        [x + 0.68, -0.92 - k * 0.031],
      ],
      0.017,
      k === 3 ? darkGold : wire
    );
    via(x + 0.68, -0.92 - k * 0.031, 0.022);
  }
  for (let k = 0; k < 4; k++) {
    const y = 0.45 + k * 0.086;
    trace(
      [
        [0.63, y],
        [0.85, y],
        [1.01, y + 0.16],
        [1.4, y + 0.16],
      ],
      0.018,
      wire
    );
    trace(
      [
        [-1.58, -0.61 + k * 0.11],
        [-1.82, -0.61 + k * 0.11],
        [-1.96, -0.47 + k * 0.11],
      ],
      0.016,
      wire
    );
  }
  function passive(x, y, w = 0.18, h = 0.085, ceramic = false, vertical = false) {
    const len = vertical ? h : w,
      wide = vertical ? w : h;
    box(x, y, Z + 0.008, len, wide, 0.045, ceramic ? amber : black, 0.007, 0.008);
    for (const sign of [-1, 1]) {
      const m = sign * w * 0.39;
      box(
        x + (vertical ? 0 : m),
        y + (vertical ? m : 0),
        Z + 0.005,
        vertical ? h : w * 0.22,
        vertical ? w * 0.22 : h,
        0.05,
        solder,
        0.006,
        0.007
      );
    }
  }
  function leaded(x, y, w, h, legs, feature = 0) {
    box(x, y, Z + 0.046, w, h, 0.144, graphite, 0.037, 0.023, feature);
    box(x, y, Z + 0.185, w * 0.86, h * 0.86, 0.023, black, 0.027, 0.012, feature);
    for (let side = 0; side < 4; side++) {
      const axis = side % 2 === 0,
        sgn = side < 2 ? 1 : -1,
        total = axis ? h : w;
      for (let k = 0; k < legs; k++) {
        const q = ((k + 0.5 - legs / 2) * total * 0.87) / legs,
          l = axis ? w / 2 : h / 2;
        const center = [x + (axis ? sgn * (l + 0.05) : q), y + (axis ? q : sgn * (l + 0.05))];
        box(
          center[0],
          center[1],
          Z + 0.006,
          axis ? 0.109 : 0.029,
          axis ? 0.029 : 0.109,
          0.026,
          solder,
          0.002,
          0.004,
          feature
        );
        const end = l + 0.007;
        box(
          x + (axis ? sgn * end : q),
          y + (axis ? q : sgn * end),
          Z + 0.025,
          axis ? 0.047 : 0.028,
          axis ? 0.028 : 0.047,
          0.06,
          steel,
          0.002,
          0.005,
          feature
        );
      }
    }
    disc(x - w * 0.34, y + h * 0.32, 0.028, Z + 0.21, print, feature);
  }
  // The bare land pattern remains underneath each fitted package.
  birth = 2;
  function qfpLand(x, y, w, h, legs) {
    for (let side = 0; side < 4; side++)
      for (let i = 0; i < legs; i++) {
        const axial = side % 2 === 0,
          sign = side < 2 ? 1 : -1,
          span = axial ? h : w;
        const at = ((i + 0.5 - legs / 2) * span * 0.87) / legs,
          offset = (axial ? w : h) / 2 + 0.055;
        box(
          x + (axial ? sign * offset : at),
          y + (axial ? at : sign * offset),
          Z + 0.005,
          axial ? 0.116 : 0.038,
          axial ? 0.038 : 0.116,
          0.009,
          solder,
          0.004,
          0.002
        );
      }
    const ex = w * 0.49,
      ey = h * 0.49;
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        stroke(
          [
            [x + s * (ex - 0.085), y + t * ey],
            [x + s * ex, y + t * ey],
            [x + s * ex, y + t * (ey - 0.085)],
          ],
          0.013,
          Z + 0.003,
          print
        );
    const pad = w * 0.39;
    box(x, y, Z + 0.003, pad, pad, 0.007, gold, 0.012, 0.002);
  }
  qfpLand(-0.03, -0.005, 0.74, 0.74, 12);
  qfpLand(1.11, 0.69, 0.45, 0.32, 5);
  for (let i = 0; i < 5; i++)
    for (const sign of [-1, 1]) {
      const x = -1.15 + i * 0.23,
        y = 1.03 + sign * 0.085;
      ring(x, y, 0.029, 0.055, Z + 0.004, gold, 0, 16);
      disc(x, y, 0.027, Z + 0.004, underside);
    }
  for (const s of [-1, 1])
    for (const t of [-1, 1])
      box(-2.02 + s * 0.19, 0.12 + t * 0.314, Z + 0.003, 0.088, 0.079, 0.012, solder, 0.005, 0.002);

  birth = 4;
  leaded(-0.03, -0.005, 0.74, 0.74, 12, 4);
  label('MCU', -0.215, 0.14, 0.088, Z + 0.213, [0.25, 0.27, 0.29]);
  label('C2 041', -0.22, -0.035, 0.053, Z + 0.213, [0.19, 0.21, 0.22]);
  label('U1', -0.51, -0.43, 0.081);
  leaded(1.11, 0.69, 0.45, 0.32, 5);
  label('AFE', 0.98, 0.73, 0.055, Z + 0.213, [0.25, 0.27, 0.29]);
  label('U2', 1.47, 0.91, 0.062);
  // A spare SOIC footprint, gold pads and a silk orientation notch.
  birth = 2;
  const fx = -1.15,
    fy = -0.62;
  for (const s of [-1, 1])
    for (let k = 0; k < 4; k++) {
      box(
        fx + s * 0.18,
        fy + (k - 1.5) * 0.109,
        Z + 0.006,
        0.137,
        0.063,
        0.013,
        gold,
        0.009,
        0.003,
        2
      );
    }
  stroke(
    [
      [fx - 0.102, fy - 0.21],
      [fx - 0.102, fy + 0.21],
      [fx + 0.102, fy + 0.21],
      [fx + 0.102, fy - 0.21],
      [fx - 0.102, fy - 0.21],
    ],
    0.012,
    Z + 0.003,
    print,
    2
  );
  disc(fx - 0.3, fy + 0.2, 0.021, Z + 0.005, print, 2);
  label('U3', fx - 0.09, fy - 0.27, 0.064);
  // USB-C shell: an open port with a recessed contact tongue.
  birth = 5;
  const ux = -2.02,
    uy = 0.12;
  box(ux, uy, Z + 0.23, 0.55, 0.58, 0.036, steel, 0.055, 0.011);
  box(ux, uy, Z + 0.026, 0.55, 0.58, 0.029, solder, 0.045, 0.009);
  for (const s of [-1, 1])
    box(ux, uy + s * 0.277, Z + 0.048, 0.55, 0.035, 0.19, steel, 0.012, 0.008);
  box(ux + 0.22, uy, Z + 0.05, 0.046, 0.52, 0.182, black, 0.013, 0.005);
  box(ux - 0.035, uy, Z + 0.116, 0.43, 0.4, 0.031, graphite, 0.025, 0.007);
  for (let i = 0; i < 8; i++)
    box(ux - 0.15, uy + (i - 3.5) * 0.045, Z + 0.146, 0.15, 0.017, 0.008, gold, 0.003, 0.002);
  for (const s of [-1, 1])
    for (const t of [-1, 1])
      box(ux + s * 0.19, uy + t * 0.314, Z + 0.003, 0.077, 0.072, 0.061, solder, 0.006, 0.012);
  label('J1', -1.82, 0.51, 0.075);
  // The ten gold header pins run through a common moulded shroud.
  box(-0.69, 1.03, Z + 0.012, 1.17, 0.37, 0.175, black, 0.029, 0.014);
  for (let i = 0; i < 5; i++)
    for (const s of [-1, 1]) {
      const x = -1.15 + i * 0.23,
        y = 1.03 + s * 0.085;
      box(x, y, Z + 0.177, 0.061, 0.061, 0.246, gold, 0.002, 0.019);
      box(x, y, Z + 0.172, 0.096, 0.096, 0.02, darkGold, 0.006, 0.005);
    }
  label('J2', -1.57, 1.04, 0.078);
  birth = 4;
  // Quartz enclosure and analogue input conditioning.
  box(0.37, 0.91, Z + 0.012, 0.43, 0.24, 0.032, graphite, 0.07, 0.009);
  box(0.37, 0.91, Z + 0.043, 0.392, 0.207, 0.088, steel, 0.06, 0.021);
  label('24', 0.32, 0.95, 0.05, Z + 0.136, [0.2, 0.25, 0.28]);
  for (const [x, y] of [
    [0.77, 0.95],
    [0.82, 1.14],
    [1.1, 1.12],
    [1.4, 1.14],
    [1.69, 0.75],
    [1.69, 0.56],
    [-0.59, 0.53],
    [-0.68, 0.7],
    [-1.41, 0.66],
    [-1.44, 0.43],
    [-0.78, -1.07],
    [0.79, -0.95],
    [0.82, -1.1],
  ])
    passive(x, y, 0.175, 0.08, Math.round(Math.abs(x * 5)) % 2 === 0);
  for (const [x, y] of [
    [-0.72, 0.04],
    [-0.83, -0.11],
    [-0.83, -0.31],
    [0.68, 0.39],
    [0.7, 0.56],
    [1.87, 0.15],
    [1.88, -0.14],
    [0.22, -0.78],
    [0.04, -0.8],
  ])
    passive(x, y, 0.16, 0.073, true, true);
  birth = 2;
  const pads = [
    [1.25, -0.8],
    [1.58, -0.8],
    [1.85, -0.8],
    [1.4, -1.06],
    [1.7, -1.06],
  ];
  pads.forEach(([x, y], i) => {
    disc(x, y, 0.092, Z + 0.003, darkGold, 5);
    disc(x, y, 0.075, Z + 0.007, i === 1 ? steel : gold, 5);
    ring(x, y, 0.104, 0.112, Z + 0.005, print, 5, 24);
    const shift = i < 3 ? 0.16 : -0.13;
    label('T' + (i + 1), x - 0.048, y + shift, 0.05);
  });
  birth = 3;
  for (let i = 0; i < 9; i++) {
    via(-1.52 + i * 0.295, -1.25, 0.022);
    via(-1.55 + i * 0.31, 1.27, 0.019);
  }
  for (let i = 0; i < 5; i++) {
    via(2.08, -0.59 + i * 0.22, 0.022);
    via(-1.68, -0.7 + i * 0.25, 0.025);
  }
  birth = 5;
  label('C2 LAB', -0.7, -0.96, 0.105);
  label('MEAS.01', -0.69, -1.11, 0.072);
  label('AIN', 1.57, 0.34, 0.067);
  label('TP', 1.0, -0.76, 0.065);
  box(1.91, 0.32, Z + 0.012, 0.1, 0.13, 0.056, red, 0.015, 0.016);
  birth = 6;
  // Drafting ink belongs to the construction view. Its contours come from the machined part.
  const outline = [0.23, 0.25, 0.265],
    innerInk = [0.4, 0.425, 0.434],
    guideInk = [0.64, 0.65, 0.65],
    paper = [0.967, 0.969, 0.958];
  function pencil(a, b, width = 0.014, ink = outline) {
    const t = b.map((n, i) => n - a[i]),
      l = Math.hypot(...t);
    if (l < 0.0001) return;
    const v = t.map((n) => n / l),
      axis = Math.abs(v[2]) > 0.85 ? [1, 0, 0] : [0, 0, 1];
    const n = [
        v[1] * axis[2] - v[2] * axis[1],
        v[2] * axis[0] - v[0] * axis[2],
        v[0] * axis[1] - v[1] * axis[0],
      ],
      d = Math.hypot(...n);
    const u = n.map((k) => k / d),
      q = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]];
    const rims = [a, b].map((p) =>
      Array.from({ length: 5 }, (_, k) => {
        const f = (k * Math.PI * 2) / 5;
        return p.map((value, j) => value + width * 0.5 * (u[j] * Math.cos(f) + q[j] * Math.sin(f)));
      })
    );
    band(rims[0], rims[1], ink);
  }
  function polyline(path, width, ink, closed = false) {
    for (let i = 1; i < path.length; i++) pencil(path[i - 1], path[i], width, ink);
    if (closed) pencil(path[path.length - 1], path[0], width, ink);
  }
  function dash(a, b, width = 0.008, ink = guideInk, step = 0.1) {
    const distance = Math.hypot(...b.map((k, i) => k - a[i])),
      pieces = Math.max(1, Math.ceil(distance / step));
    for (let j = 0; j < pieces; j++) {
      const f = j / pieces,
        g = (j + 0.5) / pieces;
      pencil(
        a.map((v, i) => v + (b[i] - v) * f),
        a.map((v, i) => v + (b[i] - v) * g),
        width,
        ink
      );
    }
  }
  function circle(x, y, r, z, width, ink) {
    const ps = Array.from({ length: 40 }, (_, k) => [
      x + r * Math.cos((k * 2 * Math.PI) / 40),
      y + r * Math.sin((k * 2 * Math.PI) / 40),
      z,
    ]);
    polyline(ps, width, ink, true);
  }
  polyline(perimeter(0.08), 0.024, outline, true);
  polyline(perimeter(-0.055), 0.014, innerInk, true);
  for (const x of [-2.08, 2.08])
    for (const y of [-1.4, 1.4]) pencil([x, y, -0.055], [x, y, 0.08], 0.014, innerInk);
  for (const x of [-1.97, 1.97])
    for (const y of [-1.12, 1.12]) {
      circle(x, y, 0.105, 0.085, 0.016, outline);
      circle(x, y, 0.155, 0.087, 0.01, innerInk);
      pencil([x - 0.21, y, 0.088], [x + 0.21, y, 0.088], 0.006, guideInk);
      pencil([x, y - 0.21, 0.088], [x, y + 0.21, 0.088], 0.006, guideInk);
    }
  function wirePackage(x, y, w, h, z0, z1, c = 0.04) {
    const p = polygon(x, y, w, h, c),
      floor = p.map((v) => [...v, z0]),
      lid = p.map((v) => [...v, z1]);
    face(lid, paper);
    for (let j = 0; j < floor.length; j++)
      face([floor[j], floor[(j + 1) % floor.length], lid[(j + 1) % floor.length], lid[j]], paper);
    polyline(lid, 0.017, outline, true);
    polyline(floor, 0.012, innerInk, true);
    for (let j = 0; j < p.length; j += 2) pencil(floor[j], lid[j], 0.013, innerInk);
  }
  const lifted = 0.56;
  wirePackage(-0.03, -0.005, 0.74, 0.74, lifted, lifted + 0.125);
  for (let k = 0; k < 12; k++)
    for (const s of [-1, 1]) {
      const g = (k - 5.5) * 0.052;
      polyline(
        [
          [-0.03 + s * 0.375, g, lifted + 0.06],
          [-0.03 + s * 0.402, g, lifted + 0.06],
          [-0.03 + s * 0.423, g, lifted],
          [-0.03 + s * 0.455, g, lifted],
        ],
        0.012,
        innerInk
      );
      polyline(
        [
          [g, -0.005 + s * 0.375, lifted + 0.06],
          [g, -0.005 + s * 0.402, lifted + 0.06],
          [g, -0.005 + s * 0.423, lifted],
          [g, -0.005 + s * 0.455, lifted],
        ],
        0.012,
        innerInk
      );
    }
  polyline(
    polygon(-0.03, -0.005, 0.83, 0.83, 0.032).map((p) => [...p, 0.087]),
    0.013,
    innerInk,
    true
  );
  for (const x of [-0.39, 0.33])
    for (const y of [-0.375, 0.365]) dash([x, y, 0.09], [x, y, lifted], 0.009, guideInk, 0.072);
  wirePackage(1.11, 0.69, 0.45, 0.32, 0.095, 0.19, 0.02);
  wirePackage(-2.02, 0.12, 0.54, 0.57, 0.096, 0.24, 0.04);
  wirePackage(-0.69, 1.03, 1.15, 0.37, 0.092, 0.165, 0.018);
  for (let i = 0; i < 5; i++)
    for (const s of [-1, 1])
      wirePackage(-1.15 + i * 0.23, 1.03 + s * 0.085, 0.047, 0.047, 0.165, 0.309, 0.004);
  polyline(
    polygon(-1.15, -0.62, 0.29, 0.43, 0.012).map((p) => [...p, 0.09]),
    0.012,
    innerInk,
    true
  );
  for (const sign of [-1, 1])
    for (let i = 0; i < 4; i++)
      polyline(
        polygon(-1.15 + sign * 0.195, -0.62 + (i - 1.5) * 0.109, 0.09, 0.043, 0.001).map((p) => [
          ...p,
          0.09,
        ]),
        0.01,
        innerInk,
        true
      );
  for (const [x, y] of pads) circle(x, y, 0.094, 0.09, 0.012, innerInk);
  for (let k = 0; k < 5; k++) {
    const y = -0.23 + k * 0.09,
      t = 0.68 + k * 0.075;
    stroke(
      [
        [0.41, y],
        [t, y],
        [t + 0.31, y - 0.31],
        [1.35, y - 0.31],
      ],
      0.01,
      0.09,
      guideInk
    );
  }
  // Parallel witness lines make the dimensions legible even at thumbnail scale.
  for (const x of [-2.25, 2.25]) pencil([x, -1.49, 0.065], [x, -1.72, 0.065], 0.009, guideInk);
  pencil([-2.22, -1.64, 0.065], [2.22, -1.64, 0.065], 0.009, innerInk);
  for (const x of [-2.25, 2.25])
    pencil([x - 0.035, -1.68, 0.065], [x + 0.035, -1.6, 0.065], 0.013, innerInk);
  dash([-0.03, -1.5, 0.08], [-0.03, 1.51, 0.08], 0.007, guideInk, 0.16);

  cappBoardMesh = {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
    anchors,
  };
  return cappBoardMesh;
}
/* Each support box contains a small patch of the real mesh, including its full
   vertical travel during assembly. A perspective extremum of a box with
   positive camera depth occurs at a corner, so fitting its corners also fits
   every enclosed triangle throughout a camera move. */
let cappBoardSupportPoints = null;
function cappBoardSupports() {
  if (cappBoardSupportPoints) return cappBoardSupportPoints;
  const mesh = cappBoardGeometry(),
    v = mesh.vertices,
    bins = new Map();
  let floor = Infinity;
  for (let i = 0; i < v.length; i += 10)
    if (Math.floor(v[i + 9] / 8) < 6) floor = Math.min(floor, v[i + 2]);
  function include(x, y, z) {
    const key = Math.floor(x / 0.68) + ',' + Math.floor(y / 0.66);
    let box = bins.get(key);
    if (!box) {
      box = [x, x, y, y, z, z];
      bins.set(key, box);
      return;
    }
    box[0] = Math.min(box[0], x);
    box[1] = Math.max(box[1], x);
    box[2] = Math.min(box[2], y);
    box[3] = Math.max(box[3], y);
    box[4] = Math.min(box[4], z);
    box[5] = Math.max(box[5], z);
  }
  for (let i = 0; i < v.length; i += 10) {
    const x = v[i],
      y = v[i + 1],
      z = v[i + 2],
      birth = Math.floor(v[i + 9] / 8);
    const raised = z + (birth === 4 || birth === 5 ? 0.235 : 0);
    include(x, y, z);
    include(x, y, raised);
    if (birth < 6) {
      for (const height of [z - floor + 0.03, raised - floor + 0.03]) {
        include(x + 0.21 * height, y - 0.24 * height, floor - 0.012);
      }
    }
  }
  const points = [];
  for (const [x0, x1, y0, y1, z0, z1] of bins.values()) {
    for (const x of [x0, x1])
      for (const y of [y0, y1]) for (const z of [z0, z1]) points.push(x, y, z);
  }
  cappBoardSupportPoints = new Float32Array(points);
  return cappBoardSupportPoints;
}
function cappBoardCamera(index, mode, aspect) {
  const time = Math.max(0, Math.min(5, index));
  // Yaw, elevation, roll, lens distance, occupancy and the optical target.
  const keys = [
    [-27, 49, -6, 12.4, 0.965, 0, 0, 0.16],
    [-34, 39, -3, 10.7, 0.982, -0.27, -0.18, 0.1],
    [-14, 63, -4, 9.2, 0.986, -0.38, -0.19, 0.11],
    [12, 55, -6, 8.3, 0.995, 0.3, -0.16, 0.14],
    [37, 42, -7, 7.2, 1, 0.09, -0.02, 0.18],
    [19, 43, 5, 10, 0.985, 0.29, -0.17, 0.13],
  ];
  const from = Math.min(4, Math.floor(time)),
    t = time - from;
  function tangent(before, after) {
    return before * after > 0 ? (2 * before * after) / (before + after) : 0;
  }
  const pose =
    mode === 'overview'
      ? [-16, 58, -2, 14, 0.97, 0, 0, 0.1]
      : keys[from].map((a, i) => {
          const b = keys[from + 1][i],
            s = b - a;
          const m0 = from ? tangent(a - keys[from - 1][i], s) : s;
          const m1 = from < 4 ? tangent(s, keys[from + 2][i] - b) : s;
          return a + t * (m0 + t * (3 * s - 2 * m0 - m1 + t * (m0 + m1 - 2 * s)));
        });
  const [yaw, elevation, roll, distance, occupancy, tx, ty, tz] = pose;
  const rad = Math.PI / 180,
    cy = Math.cos(yaw * rad),
    sy = Math.sin(yaw * rad),
    ce = Math.cos(elevation * rad),
    se = Math.sin(elevation * rad);
  const backwards = [sy * ce, -cy * ce, se],
    horizontal = [cy, sy, 0],
    vertical = [-sy * se, cy * se, ce];
  const sr = Math.sin(roll * rad),
    cr = Math.cos(roll * rad);
  const right = horizontal.map((p, i) => p * cr + vertical[i] * sr);
  const up = vertical.map((p, i) => p * cr - horizontal[i] * sr);
  const forward = backwards.map((p) => -p),
    target = [tx, ty, tz];
  const eye = backwards.map((p, i) => p * distance + target[i]);
  const hero = mode === 'hero',
    gate = hero ? aspect * 0.53 : aspect,
    points = cappBoardSupports();
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity;
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i] - eye[0],
      y = points[i + 1] - eye[1],
      z = points[i + 2] - eye[2];
    const depth = x * forward[0] + y * forward[1] + z * forward[2];
    const px = (x * right[0] + y * right[1] + z * right[2]) / depth;
    const py = (x * up[0] + y * up[1] + z * up[2]) / depth;
    x0 = Math.min(x0, px);
    x1 = Math.max(x1, px);
    y0 = Math.min(y0, py);
    y1 = Math.max(y1, py);
  }
  // Six and eight percent of the art panel respectively remain clear on each side.
  const edgeX = 0.88,
    edgeY = 0.84;
  const f = Math.min((2 * edgeX * gate) / (x1 - x0), (2 * edgeY) / (y1 - y0)) * occupancy;
  const scale = [f / gate, f];
  const center = [(-(x0 + x1) * scale[0]) / 2, (-(y0 + y1) * scale[1]) / 2];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const offset = [
    clamp(center[0] * 0.84, -edgeX - x0 * scale[0], edgeX - x1 * scale[0]),
    clamp(center[1] * 0.87, -edgeY - y0 * scale[1], edgeY - y1 * scale[1]),
  ];
  if (hero) {
    scale[0] *= 0.53;
    offset[0] = 0.47 + 0.53 * offset[0];
  }
  return { eye, right, up, forward, scale, offset };
}
const CAPP_BOARD_VERTEX = `
 attribute vec3 aPosition,aNormal,aColor;
 attribute float aFeature;
 uniform vec3 uEye,uRight,uUp,uForward;
 uniform vec2 uScale,uOffset;
 uniform float uProgress;
 varying vec3 vPosition,vNormal,vColor;
 varying float vFeature,vBirth;
 void main(){
   vBirth=floor((aFeature+.01)/8.);vFeature=mod(aFeature,8.);
   vec3 world=aPosition;
   float arrival=clamp(uProgress-vBirth+1.,0.,1.);
   if(vBirth>=4.&&vBirth<6.) world.z+=.235*(1.-smoothstep(.10,1.,arrival));
   vec3 rel=world-uEye;
   float z=dot(rel,uForward);
   vec2 xy=vec2(dot(rel,uRight),dot(rel,uUp))*uScale+uOffset*z;
   gl_Position=vec4(xy,z*1.004-.12,z);
   vPosition=world;vNormal=aNormal;vColor=aColor;
 }`;
const CAPP_BOARD_FRAGMENT = `
 #ifdef GL_FRAGMENT_PRECISION_HIGH
 precision highp float;
 #else
 precision mediump float;
 #endif
 varying vec3 vNormal,vPosition,vColor;
 varying float vFeature,vBirth;
 uniform vec3 uEye,uForward;
 uniform float uActive,uProgress,uFocus,uDepthPass;
 float plate(vec2 p,vec2 center,vec2 halfSize,float spread){
   vec2 q=abs(p-center)-halfSize;
   return 1.-smoothstep(-.018,spread,length(max(q,0.))+min(max(q.x,q.y),0.));
 }
 float softbox(vec3 r,vec3 axis,float span,float edge){
   return smoothstep(1.-span-edge,1.-span,dot(r,normalize(axis)));
 }
 void main(){
   float sweep=clamp((vPosition.x*.76-vPosition.y*.30+2.28)/4.57,.03,.97);
   if(vBirth>5.5){
     if(uProgress>.96||sweep<uProgress)discard;
     if(uDepthPass>.5){gl_FragColor=vec4(0.,0.,0.,1.);return;}
     gl_FragColor=vec4(vColor,1.);return;
   }
   float arrival=clamp(uProgress-vBirth+1.,0.,1.);
   if(arrival<sweep)discard;
   float depth=dot(vPosition-uEye,uForward);
   float coc=smoothstep(.20,2.3,abs(depth-uFocus))*smoothstep(.85,2.25,uProgress);
   if(uDepthPass>.5){gl_FragColor=vec4(vec3(coc),1.);return;}
   vec3 n=normalize(vNormal),v=normalize(uEye-vPosition);
   if(dot(n,v)<0.)n=-n;
   vec3 r=reflect(-v,n);
   float nv=clamp(dot(n,v),0.,1.),fresnel=pow(1.-nv,4.);
   bool board=distance(vColor,vec3(.702,.704,.672))<.008;
   bool chip=distance(vColor,vec3(.067,.073,.078))<.006||distance(vColor,vec3(.122,.130,.138))<.006;
   bool lettering=distance(vColor,vec3(.275,.287,.293))<.008;
   float metal=board?.12:chip?.12:lettering?.00:smoothstep(.19,.45,vColor.b);
   vec3 ink=vColor;
   float active=(1.-step(.26,abs(uActive-vFeature)))*step(.5,uActive);
   if(vFeature<1.5)active*=1.-smoothstep(.19,.27,length(vPosition.xy-vec2(-1.97,-1.12)));
   if(vFeature>4.5)active*=1.-smoothstep(.12,.16,length(vPosition.xy-vec2(1.58,-.80)));
   // The dye enters only the active feature. Matte ceramic stays graphite elsewhere.
   float dye=active*mix(.70,.97,smoothstep(3.8,5.,uProgress));
   ink=mix(ink,vec3(.53,.008,.023),dye);
   vec3 key=normalize(vec3(-.55,-.29,.85)),fill=normalize(vec3(.62,.61,.50));
   float diffuse=.27+.56*max(dot(n,key),0.)+.19*max(dot(n,fill),0.);
   vec3 env=mix(vec3(.088,.104,.117),vec3(.73,.75,.765),smoothstep(-.4,.75,r.z));
   // Two long studio reflectors and a black flag define the machined edges.
   env+=vec3(1.15,1.20,1.24)*softbox(r,vec3(-.72,-.37,.65),.17,.22);
   env+=vec3(.80,.85,.90)*softbox(r,vec3(.71,.46,.31),.095,.12);
   float flag=1.-smoothstep(.04,.19,abs(dot(r,normalize(vec3(.64,-.62,.40)))-.33));
   env*=1.-.78*flag;
   float strip=1.-smoothstep(.02,.095,abs(dot(r,normalize(vec3(-.67,.71,.21)))-.26));
   env+=vec3(.45,.47,.51)*strip;
   vec3 p=vPosition;
   float nearBoard=1.-smoothstep(.098,.240,p.z);
   float assembly=smoothstep(3.15,3.95,uProgress),fitted=smoothstep(4.2,4.95,uProgress);
   float shadow=.69*plate(p.xy,vec2(.025,-.084),vec2(.386),.165)*assembly;
   shadow=max(shadow,.56*plate(p.xy,vec2(-.62,.96),vec2(.58,.19),.145)*fitted);
   shadow=max(shadow,.59*plate(p.xy,vec2(-1.96,.05),vec2(.29,.30),.13)*fitted);
   shadow=max(shadow,.55*plate(p.xy,vec2(1.15,.64),vec2(.23,.16),.10)*assembly);
   shadow=max(shadow,.39*plate(p.xy,vec2(.40,.87),vec2(.20,.105),.07)*assembly);
   float ao=1.-shadow*nearBoard;
   vec3 spec=mix(vec3(.038),ink,metal);
   vec3 light=(ink*diffuse*(1.-.36*metal)+env*spec*(.52+.35*fresnel)+env*(board?.10:.05)*fresnel)*ao;
   // Low-contrast anisotropic finish, fixed to the part in model coordinates.
   light*=1.+(board?.004:.012*metal)*sin(vPosition.x*173.+vPosition.y*8.);
   light+=active*vec3(.024,0.,.004);
   vec3 film=(light*(2.51*light+.03))/(light*(2.43*light+.59)+.14);
   gl_FragColor=vec4(pow(clamp(film,0.,1.),vec3(.455)),1.);
 }`;
function initCappBoard(host, { mode = 'hero', reducedMotion, onSelect } = {}) {
  if (!host) return { select() {}, destroy() {} };
  const hero = true,
    motion = reducedMotion || window.matchMedia('(prefers-reduced-motion:reduce)');
  const stages = [
    ['Başvuru', 'İlk adım', 'Çözmek istediğin sorunu anlat.'],
    ['İnceleme', 'Fikrinin karşılığı', 'Önerini hangi bulgular destekliyor?'],
    ['Eğitim', 'İş modelin', 'Kime, nasıl değer sunacağını belirle.'],
    ['Geliştirme', 'İlk prototipin', 'Denemenden öğrendiklerini uygula.'],
    ['Sunum', 'Girişim sunumun', 'Sonuçlarını ve sonraki adımını paylaş.'],
  ];
  const sources = hero ? [...host.querySelectorAll('.camera-shot .material')] : [];
  const still = hero ? document.createElement('img') : host.querySelector('.pcb-fallback');
  const wrap = document.createElement('div'),
    canvas = document.createElement('canvas');
  wrap.className = 'pcb-frame ' + (hero ? 'pcb-frame-hero' : 'pcb-frame-overview');
  canvas.className = 'pcb-webgl';
  canvas.setAttribute('aria-hidden', 'true');
  if (hero && still) {
    still.className = 'pcb-still';
    still.alt = '';
    wrap.append(still);
  }
  wrap.append(canvas);
  const svgNS = 'http://www.w3.org/2000/svg';
  const leader = document.createElementNS(svgNS, 'svg'),
    line = document.createElementNS(svgNS, 'polyline');
  leader.setAttribute('class', 'pcb-leader');
  leader.setAttribute('aria-hidden', 'true');
  leader.append(line);
  const note = document.createElement('div'),
    caption = document.createElement('strong'),
    summary = document.createElement('span');
  note.className = 'pcb-note';
  note.append(caption, summary);
  if (hero) wrap.append(leader, note);
  const pins = stages.map(([stage, feature], i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'pcb-pin';
    button.dataset.pcbStage = String(i + 1);
    button.setAttribute('aria-label', stage + ' aşaması, ' + feature);
    button.title = stage + ', ' + feature;
    button.addEventListener('click', () => choose(i + 1));
    wrap.append(button);
    return button;
  });
  host.append(wrap);
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
    stencil: false,
    depth: true,
    powerPreference: 'low-power',
  });
  let gpu = false,
    lost = false,
    alive = true,
    visible = true,
    ticket = 0,
    previous = 0,
    velocity = 0,
    current = 0,
    goal = 0;
  let cssW = 0,
    cssH = 0,
    frame = null,
    needsLayout = true,
    mesh = null,
    locations = {},
    gpuObjects = [],
    dragStart = null;
  let resizeObserver,
    visibilityObserver,
    leafs = [],
    optics = null;
  const initial = Number(host.querySelector('[data-slide][aria-current=true]')?.dataset.slide || 0);
  if (hero && initial >= 0 && initial < 6) current = goal = initial;
  function choose(i) {
    if (typeof onSelect === 'function') onSelect(i);
    else select(i);
  }
  function program(vs = CAPP_BOARD_VERTEX, fs = CAPP_BOARD_FRAGMENT) {
    const p = gl.createProgram();
    for (const [kind, src] of [
      [gl.VERTEX_SHADER, vs],
      [gl.FRAGMENT_SHADER, fs],
    ]) {
      const s = gl.createShader(kind);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const message = gl.getShaderInfoLog(s);
        gl.deleteShader(s);
        throw new Error(message);
      }
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    for (const [i, key] of ['aPosition', 'aNormal', 'aColor', 'aFeature'].entries())
      gl.bindAttribLocation(p, i, key);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  function setupOptics() {
    const post = program(
      `
      attribute vec2 aPosition;
      varying vec2 vUV;
      void main(){gl_Position=vec4(aPosition,0.,1.);vUV=aPosition*.5+.5;}
    `,
      `
      precision mediump float;
      uniform sampler2D uImage,uBlur;
      uniform vec2 uTexel;
      varying vec2 vUV;
      vec4 sampleWet(vec2 p){
        vec4 c=texture2D(uImage,p);
        return vec4(c.rgb*c.a,c.a);
      }
      void main(){
        vec4 sharp=texture2D(uImage,vUV);
        vec4 field=texture2D(uBlur,vUV);
        float coc=field.r;
        if(field.a<.5)coc=max(max(texture2D(uBlur,vUV+uTexel).r,texture2D(uBlur,vUV-uTexel).r),
                                max(texture2D(uBlur,vUV+vec2(uTexel.x,-uTexel.y)).r,texture2D(uBlur,vUV+vec2(-uTexel.x,uTexel.y)).r));
        if(coc<.025){gl_FragColor=sharp;return;}
        vec2 d=uTexel*coc;
        vec4 c=sampleWet(vUV)*2.;
        c+=sampleWet(vUV+d*vec2(.18,-.88)); c+=sampleWet(vUV+d*vec2(.80,-.47));
        c+=sampleWet(vUV+d*vec2(.94,.15));   c+=sampleWet(vUV+d*vec2(.47,.81));
        c+=sampleWet(vUV+d*vec2(-.22,.88));  c+=sampleWet(vUV+d*vec2(-.82,.40));
        c+=sampleWet(vUV+d*vec2(-.91,-.22)); c+=sampleWet(vUV+d*vec2(-.43,-.76));
        gl_FragColor=vec4(c.rgb/max(.001,c.a),c.a*.1);
      }
    `
    );
    const quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const makeTexture = () => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    };
    const image = makeTexture(),
      field = makeTexture(),
      fbo = gl.createFramebuffer(),
      depth = gl.createRenderbuffer();
    return {
      post,
      quad,
      image,
      field,
      fbo,
      depth,
      width: 0,
      height: 0,
      imageLoc: gl.getUniformLocation(post, 'uImage'),
      blurLoc: gl.getUniformLocation(post, 'uBlur'),
      stepLoc: gl.getUniformLocation(post, 'uTexel'),
    };
  }
  function prepareFocus(width, height) {
    const f = optics;
    if (!f) return false;
    if (f.width === width && f.height === height) return f.complete;
    f.width = width;
    f.height = height;
    f.smallW = Math.max(1, Math.ceil(width * 0.47));
    f.smallH = Math.max(1, Math.ceil(height * 0.47));
    gl.bindTexture(gl.TEXTURE_2D, f.image);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindTexture(gl.TEXTURE_2D, f.field);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      f.smallW,
      f.smallH,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, f.field, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, f.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, f.smallW, f.smallH);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, f.depth);
    f.complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return f.complete;
  }
  function bindModel() {
    const [program, vertex, index] = gpuObjects;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertex);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, index);
    [3, 3, 3, 1].forEach((length, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, length, gl.FLOAT, false, 40, [0, 12, 24, 36][i]);
    });
    gl.enable(gl.DEPTH_TEST);
  }
  function focusComposite() {
    const f = optics,
      w = canvas.width,
      h = canvas.height;
    if (!prepareFocus(w, h)) return;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, f.image);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f.fbo);
    gl.viewport(0, 0, f.smallW, f.smallH);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(locations.DepthPass, 1);
    gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    gl.uniform1f(locations.DepthPass, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(f.post);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, f.field);
    gl.uniform1i(f.blurLoc, 1);
    gl.uniform1i(f.imageLoc, 0);
    const radius = Math.min(3.8, (1.9 * w) / cssW);
    gl.uniform2f(f.stepLoc, radius / w, radius / h);
    gl.bindBuffer(gl.ARRAY_BUFFER, f.quad);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    for (let i = 1; i < 4; i++) gl.disableVertexAttribArray(i);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE0);
    bindModel();
  }

  function bounds() {
    const v = mesh.vertices,
      f = mesh.indices,
      groups = [];
    for (let first = 0; first < f.length; first += 3 * 64) {
      const end = Math.min(f.length, first + 3 * 64),
        min = [Infinity, Infinity, Infinity],
        max = [-Infinity, -Infinity, -Infinity];
      for (let i = first; i < end; i++) {
        const j = f[i] * 10;
        for (let d = 0; d < 3; d++) {
          const value = v[j + d];
          if (value < min[d]) min[d] = value;
          if (value > max[d]) max[d] = value;
        }
      }
      groups.push({ min, max, first, end });
    }
    return groups;
  }
  function prepare() {
    if (!gl || lost || !alive) return;
    try {
      mesh = mesh || cappBoardGeometry();
      leafs = leafs.length ? leafs : bounds();
      const p = program(),
        vb = gl.createBuffer(),
        ib = gl.createBuffer();
      gpuObjects = [p, vb, ib];
      gl.useProgram(p);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      // The entire board is below the WebGL 1 unsigned-short index limit.
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(mesh.indices), gl.STATIC_DRAW);
      [3, 3, 3, 1].forEach((length, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, length, gl.FLOAT, false, 40, [0, 12, 24, 36][i]);
      });
      for (const k of [
        'Eye',
        'Right',
        'Up',
        'Forward',
        'Scale',
        'Offset',
        'Active',
        'Progress',
        'Focus',
        'DepthPass',
      ])
        locations[k] = gl.getUniformLocation(p, 'u' + k);
      gl.enable(gl.DEPTH_TEST);
      gl.clearColor(0, 0, 0, 0);
      try {
        optics = setupOptics();
      } catch (e) {
        optics = null;
      }
      bindModel();
      gpu = true;
      current = goal;
      velocity = 0;
      needsLayout = true;
      measure();
      paint();
      host.classList.add('pcb-ready');
      wrap.classList.add('pcb-rendered');
    } catch (e) {
      gpu = false;
      host.classList.remove('pcb-ready');
      wrap.classList.remove('pcb-rendered');
      showStill();
      measure();
    }
  }
  function showStill() {
    if (hero && still && sources[goal]) {
      const source = sources[goal].currentSrc || sources[goal].getAttribute('src');
      if (source && still.getAttribute('src') !== source) still.src = source;
    }
    if (hero && sources.length) host.classList.add('pcb-present');
  }
  function measure() {
    const rect = wrap.getBoundingClientRect();
    cssW = rect.width;
    cssH = rect.height;
    if (!cssW || !cssH) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.7, Math.sqrt(1600000 / (cssW * cssH)));
    const w = Math.max(1, Math.round(cssW * ratio)),
      h = Math.max(1, Math.round(cssH * ratio));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    needsLayout = true;
    if (gpu) schedule();
    else {
      current = goal;
      paint();
    }
  }
  function gate() {
    const refW = 1960 * 0.53,
      refH = 711;
    const factor = Math.min(cssW / refW, cssH / refH),
      w = refW * factor,
      h = refH * factor;
    const x = (cssW - w) / 2,
      y = (cssH - h) / 2;
    return { refW, refH, factor, w, h, x, y };
  }
  function positionStill(g) {
    if (!still) return;
    if (hero) {
      still.style.width = 1960 * g.factor + 'px';
      still.style.height = g.h + 'px';
      still.style.left = g.x - 1960 * 0.47 * g.factor + 'px';
      still.style.top = g.y + 'px';
    }
  }
  function featurePoint(index) {
    const p = CAPP_BOARD_ANCHORS[index];
    // On the drawing the fourth feature is the exploded package, above its footprint.
    return index === 3 && current < 1 ? [p[0], p[1], p[2] + 0.385 * (1 - Math.max(0, current))] : p;
  }
  function project(point) {
    const rel = point.map((v, i) => v - frame.eye[i]);
    const dot = (a) => rel[0] * a[0] + rel[1] * a[1] + rel[2] * a[2],
      z = dot(frame.forward);
    return {
      x: ((1 + frame.offset[0] + (dot(frame.right) * frame.scale[0]) / z) * cssW) / 2,
      y: ((1 - frame.offset[1] - (dot(frame.up) * frame.scale[1]) / z) * cssH) / 2,
    };
  }
  function pick(x, y) {
    if (!mesh || !frame) return 0;
    const sx = ((2 * x) / cssW - 1 - frame.offset[0]) / frame.scale[0],
      sy = (1 - (2 * y) / cssH - frame.offset[1]) / frame.scale[1];
    const dir = frame.forward.map((p, i) => p + frame.right[i] * sx + frame.up[i] * sy),
      eye = frame.eye;
    const inv = dir.map((v) => 1 / (Math.abs(v) < 1e-12 ? 1e-12 : v)),
      f = mesh.indices,
      v = mesh.vertices;
    let nearest = Infinity,
      chosen = 0;
    for (const leaf of leafs) {
      let lo = 0,
        hi = nearest;
      for (let d = 0; d < 3; d++) {
        const a = (leaf.min[d] - eye[d]) * inv[d],
          b = (leaf.max[d] - eye[d]) * inv[d];
        lo = Math.max(lo, Math.min(a, b));
        hi = Math.min(hi, Math.max(a, b));
      }
      if (lo > hi) continue;
      for (let i = leaf.first; i < leaf.end; i += 3) {
        const a = f[i] * 10,
          b = f[i + 1] * 10,
          c = f[i + 2] * 10;
        const phase = Math.floor(v[a + 9] / 8);
        if (current < 0.5 ? phase !== 6 : phase === 6 || phase > current + 0.02) continue;
        const e0 = v[b] - v[a],
          e1 = v[b + 1] - v[a + 1],
          e2 = v[b + 2] - v[a + 2];
        const f0 = v[c] - v[a],
          f1 = v[c + 1] - v[a + 1],
          f2 = v[c + 2] - v[a + 2];
        const h0 = dir[1] * f2 - dir[2] * f1,
          h1 = dir[2] * f0 - dir[0] * f2,
          h2 = dir[0] * f1 - dir[1] * f0;
        const det = e0 * h0 + e1 * h1 + e2 * h2;
        if (Math.abs(det) < 1e-10) continue;
        const o0 = eye[0] - v[a],
          o1 = eye[1] - v[a + 1],
          o2 = eye[2] - v[a + 2];
        const u = (o0 * h0 + o1 * h1 + o2 * h2) / det;
        if (u < 0 || u > 1) continue;
        const q0 = o1 * e2 - o2 * e1,
          q1 = o2 * e0 - o0 * e2,
          q2 = o0 * e1 - o1 * e0;
        const w = (dir[0] * q0 + dir[1] * q1 + dir[2] * q2) / det;
        if (w < 0 || u + w > 1) continue;
        const t = (f0 * q0 + f1 * q1 + f2 * q2) / det;
        if (t > 0 && t < nearest) {
          nearest = t;
          chosen = v[a + 9] % 8;
        }
      }
    }
    return chosen;
  }
  function layout() {
    needsLayout = false;
    wrap.classList.remove('pcb-travelling');
    const points = CAPP_BOARD_ANCHORS.map((_, i) => project(featurePoint(i)));
    pins.forEach((pin, i) => {
      const p = points[i],
        margin = 8;
      pin.hidden =
        (goal > 0 && i + 1 > goal) ||
        p.x < margin ||
        p.y < margin ||
        p.x > cssW - margin ||
        p.y > cssH - margin;
      pin.style.left = p.x + 'px';
      pin.style.top = p.y + 'px';
      pin.setAttribute('aria-pressed', String(goal === i + 1));
    });
    if (hero) {
      const i = goal ? goal - 1 : 1,
        p = points[i];
      caption.textContent = goal ? stages[i][1] : '';
      summary.textContent = goal ? stages[i][2] : '';
      note.hidden = !goal || pins[i].hidden;
      leader.style.visibility = note.hidden ? 'hidden' : '';
      if (!note.hidden) {
        const width = note.offsetWidth || 150,
          height = note.offsetHeight || 38;
        const options = [];
        for (const xx of [p.x - width - 34, p.x + 34])
          for (const yy of [p.y - height - 30, p.y + 29]) {
            const left = Math.max(7, Math.min(xx, cssW - width - 7)),
              top = Math.max(6, Math.min(yy, cssH - height - 6));
            const overlap = points.filter(
              (a, j) =>
                !pins[j].hidden &&
                a.x > left - 10 &&
                a.x < left + width + 10 &&
                a.y > top - 10 &&
                a.y < top + height + 10
            ).length;
            options.push({
              left,
              top,
              cost: overlap * 100 + Math.abs(left - xx) + Math.abs(top - yy),
            });
          }
        options.sort((a, b) => a.cost - b.cost);
        const { left, top } = options[0],
          end = left > p.x ? left : left + width,
          mid = top + height * 0.52;
        note.style.left = left + 'px';
        note.style.top = top + 'px';
        line.setAttribute(
          'points',
          p.x + ',' + p.y + ' ' + (end + (end > p.x ? -12 : 12)) + ',' + mid + ' ' + end + ',' + mid
        );
      }
    }
    host.dispatchEvent(
      new CustomEvent('pcb:layout', { detail: { index: goal, points }, bubbles: false })
    );
  }
  function paint() {
    if (!cssW || !cssH) return;
    const g = gate();
    positionStill(g);
    frame = cappBoardCamera(hero ? current : 0, hero ? 'panel' : 'overview', g.refW / g.refH);
    frame.scale[0] *= g.w / cssW;
    frame.scale[1] *= g.h / cssH;
    frame.offset[0] *= g.w / cssW;
    frame.offset[1] *= g.h / cssH;
    if (gpu) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      for (const [key, value] of [
        ['Eye', frame.eye],
        ['Right', frame.right],
        ['Up', frame.up],
        ['Forward', frame.forward],
      ])
        gl.uniform3fv(locations[key], value);
      gl.uniform2fv(locations.Scale, frame.scale);
      gl.uniform2fv(locations.Offset, frame.offset);
      const anchor = goal ? CAPP_BOARD_ANCHORS[goal - 1] : [0, 0, 0.13];
      const focus = anchor.reduce((sum, v, i) => sum + (v - frame.eye[i]) * frame.forward[i], 0);
      gl.uniform1f(locations.Active, goal);
      gl.uniform1f(locations.Progress, current);
      gl.uniform1f(locations.Focus, focus);
      gl.uniform1f(locations.DepthPass, 0);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      if (current > 1.04 && optics) focusComposite();
    }
    if (needsLayout && (current === goal || !hero)) layout();
  }
  function animate(now) {
    ticket = 0;
    if (!alive || !visible || document.hidden) return;
    if (
      !hero ||
      motion.matches ||
      (Math.abs(current - goal) < 0.001 && Math.abs(velocity) < 0.008)
    ) {
      current = goal;
      velocity = 0;
      previous = 0;
      paint();
      return;
    }
    const dt = previous ? Math.min(0.06, (now - previous) / 1000) : 1 / 60;
    previous = now;
    const q = current - goal,
      k = 7.2,
      b = velocity + k * q,
      decay = Math.exp(-k * dt);
    current = goal + (q + b * dt) * decay;
    velocity = (velocity - k * b * dt) * decay;
    wrap.classList.add('pcb-travelling');
    paint();
    ticket = requestAnimationFrame(animate);
  }
  function schedule() {
    if (!ticket && visible && !document.hidden) ticket = requestAnimationFrame(animate);
  }
  function select(i) {
    if (!Number.isInteger(i) || i < 0 || i > 5) return;
    goal = i;
    needsLayout = true;
    pins.forEach((p, j) => p.setAttribute('aria-pressed', String(i === j + 1)));
    if (!gpu || !hero || motion.matches || !visible) {
      current = i;
      velocity = 0;
      previous = 0;
    }
    showStill();
    if (!gpu || !visible) paint();
    else schedule();
    host.dispatchEvent(
      new CustomEvent('cappboardfocus', {
        bubbles: true,
        detail: { index: i, title: i ? stages[i - 1][1] : 'Tanıtım' },
      })
    );
  }
  function down(event) {
    dragStart = null;
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      event.target.closest('button,a,input,textarea,select')
    )
      return;
    const r = wrap.getBoundingClientRect();
    if (
      event.clientX >= r.left &&
      event.clientX <= r.right &&
      event.clientY >= r.top &&
      event.clientY <= r.bottom
    )
      dragStart = { id: event.pointerId, x: event.clientX, y: event.clientY };
  }
  function move(e) {
    if (
      dragStart &&
      e.pointerId === dragStart.id &&
      Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 7
    )
      dragStart = null;
  }
  function up(e) {
    const p = dragStart;
    dragStart = null;
    if (!p || p.id !== e.pointerId || Math.hypot(e.clientX - p.x, e.clientY - p.y) > 7) return;
    if (!mesh) {
      mesh = cappBoardGeometry();
      leafs = bounds();
    }
    const r = wrap.getBoundingClientRect(),
      x = e.clientX - r.left,
      y = e.clientY - r.top;
    let id = pick(x, y);
    if (!id && goal === 0) {
      let nearest = 17;
      for (const i of CAPP_BOARD_ANCHORS.keys()) {
        const p = project(featurePoint(i)),
          distance = Math.hypot(p.x - x, p.y - y);
        if (distance < nearest) {
          nearest = distance;
          id = i + 1;
        }
      }
    }
    if (id > 0) choose(id);
  }
  function cancel() {
    dragStart = null;
  }
  function wake() {
    previous = 0;
    if (document.hidden) {
      cancelAnimationFrame(ticket);
      ticket = 0;
    } else schedule();
  }
  function motionChange() {
    if (motion.matches) {
      current = goal;
      velocity = 0;
    }
    needsLayout = true;
    schedule();
  }
  host.addEventListener('pointerdown', down, true);
  host.addEventListener('pointermove', move, { capture: true, passive: true });
  host.addEventListener('pointerup', up, true);
  host.addEventListener('pointercancel', cancel, true);
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    gpu = false;
    lost = true;
    current = goal;
    velocity = 0;
    needsLayout = true;
    host.classList.remove('pcb-ready');
    wrap.classList.remove('pcb-rendered');
    showStill();
    paint();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    if (alive) prepare();
  });
  if ('ResizeObserver' in window) {
    resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(wrap);
  } else window.addEventListener('resize', measure);
  if ('IntersectionObserver' in window) {
    visibilityObserver = new IntersectionObserver((entries) => {
      visible = entries[0].isIntersecting;
      if (!visible) {
        cancelAnimationFrame(ticket);
        ticket = 0;
        previous = 0;
        current = goal;
        velocity = 0;
      } else {
        needsLayout = true;
        schedule();
      }
    });
    visibilityObserver.observe(host);
  }
  document.addEventListener('visibilitychange', wake);
  motion.addEventListener?.('change', motionChange);
  showStill();
  measure();
  prepare();
  return {
    select,
    destroy() {
      alive = false;
      cancelAnimationFrame(ticket);
      resizeObserver?.disconnect();
      visibilityObserver?.disconnect();
      document.removeEventListener('visibilitychange', wake);
      motion.removeEventListener?.('change', motionChange);
      window.removeEventListener('resize', measure);
      host.removeEventListener('pointerdown', down, true);
      host.removeEventListener('pointermove', move, true);
      host.removeEventListener('pointerup', up, true);
      host.removeEventListener('pointercancel', cancel, true);
      if (gl && !lost && optics) {
        gl.deleteProgram(optics.post);
        gl.deleteBuffer(optics.quad);
        gl.deleteTexture(optics.image);
        gl.deleteTexture(optics.field);
        gl.deleteFramebuffer(optics.fbo);
        gl.deleteRenderbuffer(optics.depth);
      }
      if (gl && !lost && gpuObjects.length) {
        gl.deleteProgram(gpuObjects[0]);
        gl.deleteBuffer(gpuObjects[1]);
        gl.deleteBuffer(gpuObjects[2]);
      }
      wrap.remove();
      host.classList.remove('pcb-ready', 'pcb-present');
    },
  };
}
