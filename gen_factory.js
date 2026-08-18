// Generates the factory shape bank -> stencil_shapes.json
// Shapes are [t, v] points, both normalized 0..1. Run: node gen_factory.js

const fs = require("fs");
const path = require("path");

const r4 = (x) => Math.round(x * 10000) / 10000;

function sampled(fn, n = 65) {
    const pts = [];
    for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        pts.push([r4(t), r4(Math.max(0, Math.min(1, fn(t))))]);
    }
    return pts;
}

// fixed "random" so the bank is stable across regenerations
const RAND16 = [0.82, 0.14, 0.61, 0.38, 0.95, 0.22, 0.55, 0.71, 0.08, 0.66, 0.31, 0.88, 0.44, 0.17, 0.76, 0.5];

function steps(vals) {
    const pts = [];
    const n = vals.length;
    for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        pts.push([r4(t0), r4(vals[i])], [r4(Math.min(1, t1 - 0.0001)), r4(vals[i])]);
    }
    pts.push([1, r4(vals[n - 1])]);
    return pts;
}

const shapes = [
    { name: "ramp up",       points: [[0, 0], [1, 1]] },
    { name: "ramp down",     points: [[0, 1], [1, 0]] },
    { name: "triangle",      points: [[0, 0], [0.5, 1], [1, 0]] },
    { name: "sine",          points: sampled(t => 0.5 + 0.5 * Math.sin(2 * Math.PI * t - Math.PI / 2)) },
    { name: "swell (ease)",  points: sampled(t => t * t * (3 - 2 * t)) },
    { name: "fade out (exp)",points: sampled(t => Math.exp(-3.5 * t) * (1 - t * 0.02)) },
    { name: "riser (exp)",   points: sampled(t => (Math.exp(3 * t) - 1) / (Math.exp(3) - 1)) },
    { name: "duck (sidechain)", points: sampled(t => {
        if (t < 0.03) return 1 - t / 0.03 * 0.88;       // fast dip to 0.12
        const rec = (t - 0.03) / 0.82;                  // recover by t=0.85
        return t > 0.85 ? 1 : 0.12 + 0.88 * (rec * rec * (3 - 2 * rec));
    }) },
    { name: "stutter gate",  points: steps([1, 0, 1, 0, 1, 0, 1, 0]) },
    { name: "random steps",  points: steps(RAND16) },
    { name: "bounce",        points: sampled(t => Math.abs(Math.cos(3 * Math.PI * t)) * Math.exp(-1.6 * t)) },
    { name: "tape stop",     points: sampled(t => t < 0.55 ? 1 : 1 - Math.pow((t - 0.55) / 0.45, 2)) }
];

const out = path.join(__dirname, "stencil_shapes.json");
fs.writeFileSync(out, JSON.stringify({ version: 1, shapes }));
console.log(`wrote ${out} (${shapes.length} shapes)`);
