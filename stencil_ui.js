// Stencil UI — jsui panel (640 x 165, fits Live's device height).
// Talks to stencil_engine.js: receives "state"/"progress" json, sends user actions.
// The preview canvas is drawable: click-drag to sketch a shape, then SAVE.

inlets = 1;
outlets = 1;

mgraphics.init();
mgraphics.relative_coords = 0;
mgraphics.autofill = 0;

var W = 640, H = 165;

var st = null;          // last full state from engine
var prog = null;        // {mode, phase} during capture/stamp
var drawing = false;
var drawVals = null;    // 65-slot table while sketching
var lastSlot = -1;
var scroll = 0;

var DRAW_PTS = 65;

var COL = {
    bg:     [0.055, 0.06, 0.075, 1],
    panel:  [0.095, 0.10, 0.125, 1],
    inset:  [0.075, 0.08, 0.10, 1],
    line:   [1, 1, 1, 0.07],
    title:  [0.95, 0.93, 0.88, 1],
    dim:    [1, 1, 1, 0.42],
    text:   [0.88, 0.88, 0.90, 1],
    accent: [0.66, 0.55, 0.98, 1],
    accent2:[0.35, 0.85, 0.90, 1],
    warn:   [0.95, 0.62, 0.25, 1],
    hot:    [0.95, 0.38, 0.32, 1],
    chipOn: [0.66, 0.55, 0.98, 0.9],
    chipBg: [1, 1, 1, 0.06]
};

var LIST = { x: 8,   y: 30, w: 150, h: 104 };
var PREV = { x: 166, y: 30, w: 236, h: 104 };
var ROWH = 14;

var BARS_VALS = [0.5, 1, 2, 4, 8, 16, 32];
var BARS_LBLS = ["½", "1", "2", "4", "8", "16", "32"];
var REPS_VALS = [1, 2, 3, 4, 6, 8];

var CHIP_BARS = { x: 410, y: 42, w: 30, h: 16, gap: 2 };
var CHIP_REPS = { x: 410, y: 74, w: 35, h: 16, gap: 2 };
var BTN_CAP  = { x: 410, y: 98, w: 106, h: 26 };
var BTN_STMP = { x: 522, y: 98, w: 110, h: 26 };
var BTN_SAVE = { x: 352, y: 141, w: 50, h: 17 };
var BTN_AREC = { x: 410, y: 141, w: 72, h: 17 };
var BTN_DEL  = { x: 486, y: 141, w: 58, h: 17 };
var BTN_RLD  = { x: 548, y: 141, w: 58, h: 17 };
var NAME_BOX = { x: 200, y: 140, w: 150, h: 18 }; // textedit floats here

// ---------------------------------------------------------------- messages

function state(json) {
    try { st = JSON.parse(json); } catch (e) { return; }
    if (st.mode === "idle") prog = null;
    if (!drawing) drawVals = null;
    mgraphics.redraw();
}

function progress(json) {
    try { prog = JSON.parse(json); } catch (e) { return; }
    mgraphics.redraw();
}

// ---------------------------------------------------------------- helpers

function inR(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

function visRows() { return Math.floor(LIST.h / ROWH); }

function ptsAt(pts, t) {
    if (!pts || !pts.length) return 0;
    if (t <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
        if (t <= pts[i][0]) {
            var a = pts[i - 1], b = pts[i], d = b[0] - a[0];
            return d === 0 ? b[1] : a[1] + (b[1] - a[1]) * ((t - a[0]) / d);
        }
    }
    return pts[pts.length - 1][1];
}

// ---------------------------------------------------------------- mouse

function onclick(x, y) {
    if (!st) return;
    // bank list
    if (inR(x, y, LIST)) {
        var n = st.names ? st.names.length : 0;
        var vr = visRows();
        // scroll chevrons
        if (n > vr && x > LIST.x + LIST.w - 16) {
            if (y < LIST.y + 14) { scroll = Math.max(0, scroll - 1); mgraphics.redraw(); return; }
            if (y > LIST.y + LIST.h - 14) { scroll = Math.min(n - vr, scroll + 1); mgraphics.redraw(); return; }
        }
        var i = scroll + Math.floor((y - LIST.y) / ROWH);
        if (i >= 0 && i < n) outlet(0, "select", i);
        return;
    }
    // preview draw start
    if (inR(x, y, PREV)) {
        beginDraw(x, y);
        return;
    }
    // chips
    var i2 = chipHit(x, y, CHIP_BARS, BARS_VALS.length);
    if (i2 >= 0) { outlet(0, "bars", BARS_VALS[i2]); return; }
    i2 = chipHit(x, y, CHIP_REPS, REPS_VALS.length);
    if (i2 >= 0) { outlet(0, "reps", REPS_VALS[i2]); return; }
    // buttons
    if (inR(x, y, BTN_CAP))  { outlet(0, "capture"); return; }
    if (inR(x, y, BTN_STMP)) { outlet(0, "stamp"); return; }
    if (inR(x, y, BTN_SAVE)) { outlet(0, "save"); return; }
    if (inR(x, y, BTN_AREC)) { outlet(0, "setautorec", st.autorec ? 0 : 1); return; }
    if (inR(x, y, BTN_DEL))  { outlet(0, "remove"); return; }
    if (inR(x, y, BTN_RLD))  { outlet(0, "refresh"); return; }
}

function ondrag(x, y, button) {
    if (drawing) {
        if (button) dragDraw(x, y);
        else endDraw();
    }
}

function onwheel(x, y, wx, wy) {
    if (st && st.names && inR(x, y, LIST)) {
        var n = st.names.length, vr = visRows();
        if (n > vr) {
            scroll = Math.max(0, Math.min(n - vr, scroll + (wy > 0 ? -1 : 1)));
            mgraphics.redraw();
        }
    }
}

function beginDraw(x, y) {
    drawing = true;
    drawVals = [];
    var pts = st && st.pts ? st.pts : [[0, 0], [1, 1]];
    for (var i = 0; i < DRAW_PTS; i++) drawVals.push(ptsAt(pts, i / (DRAW_PTS - 1)));
    lastSlot = -1;
    dragDraw(x, y);
}

function dragDraw(x, y) {
    var slot = Math.round((x - PREV.x) / PREV.w * (DRAW_PTS - 1));
    slot = Math.max(0, Math.min(DRAW_PTS - 1, slot));
    var v = 1 - (y - PREV.y) / PREV.h;
    v = Math.max(0, Math.min(1, v));
    if (lastSlot < 0 || lastSlot === slot) {
        drawVals[slot] = v;
    } else {
        var a = Math.min(lastSlot, slot), b = Math.max(lastSlot, slot);
        var va = (a === slot) ? v : drawVals[lastSlot];
        var vb = (b === slot) ? v : drawVals[lastSlot];
        for (var i = a; i <= b; i++) drawVals[i] = va + (vb - va) * ((i - a) / Math.max(1, b - a));
        drawVals[slot] = v;
    }
    lastSlot = slot;
    mgraphics.redraw();
}

function endDraw() {
    drawing = false;
    if (!drawVals) return;
    var pts = [];
    for (var i = 0; i < DRAW_PTS; i++) {
        pts.push([Math.round(i / (DRAW_PTS - 1) * 10000) / 10000, Math.round(drawVals[i] * 10000) / 10000]);
    }
    outlet(0, "drawn", JSON.stringify(pts));
}

function chipHit(x, y, c, count) {
    for (var i = 0; i < count; i++) {
        var r = { x: c.x + i * (c.w + c.gap), y: c.y, w: c.w, h: c.h };
        if (inR(x, y, r)) return i;
    }
    return -1;
}

// ---------------------------------------------------------------- paint

function paint() {
    var g = mgraphics;
    g.set_source_rgba(COL.bg);
    g.rectangle(0, 0, W, H);
    g.fill();

    // ---- header
    g.select_font_face("Arial", "normal", "bold");
    g.set_font_size(13);
    g.set_source_rgba(COL.accent);
    g.move_to(8, 20);
    g.show_text("STENCIL");

    g.select_font_face("Arial", "normal", "normal");
    g.set_font_size(9);
    g.set_source_rgba(COL.dim);
    g.move_to(74, 20);
    g.show_text("automation shape bank");

    // target readout
    g.set_font_size(10);
    if (st && st.target) {
        g.set_source_rgba(COL.accent2);
        g.move_to(200, 20);
        g.show_text(trunc(g, "→ " + st.target.p + "  ·  " + st.target.d + "  ·  " + st.target.t, W - 210));
    } else {
        g.set_source_rgba(COL.warn);
        g.move_to(200, 20);
        g.show_text("no target — click any knob / fader in Live");
    }

    drawList(g);
    drawPreview(g);
    drawRightPanel(g);
    drawBottomStrip(g);
}

function drawList(g) {
    g.set_source_rgba(COL.inset);
    g.rectangle(LIST.x, LIST.y, LIST.w, LIST.h);
    g.fill();

    var names = (st && st.names) ? st.names : [];
    var vr = visRows();
    g.set_font_size(9.5);
    for (var r = 0; r < vr; r++) {
        var i = scroll + r;
        if (i >= names.length) break;
        var ry = LIST.y + r * ROWH;
        var selected = st && i === st.sel;
        if (selected) {
            g.set_source_rgba(COL.accent[0], COL.accent[1], COL.accent[2], 0.22);
            g.rectangle(LIST.x, ry, LIST.w, ROWH);
            g.fill();
        }
        g.set_source_rgba(selected ? COL.title : COL.text);
        g.move_to(LIST.x + 6, ry + 10.5);
        g.show_text(trunc(g, names[i], LIST.w - 26));
    }
    if (!names.length) {
        g.set_source_rgba(COL.dim);
        g.move_to(LIST.x + 6, LIST.y + 14);
        g.show_text("bank empty");
    }
    // scroll chevrons
    if (names.length > vr) {
        g.set_source_rgba(scroll > 0 ? COL.text : COL.line);
        tri(g, LIST.x + LIST.w - 9, LIST.y + 5, 4, true);
        g.set_source_rgba(scroll < names.length - vr ? COL.text : COL.line);
        tri(g, LIST.x + LIST.w - 9, LIST.y + LIST.h - 5, 4, false);
    }
}

function drawPreview(g) {
    g.set_source_rgba(COL.inset);
    g.rectangle(PREV.x, PREV.y, PREV.w, PREV.h);
    g.fill();

    // grid: quarters + midline
    g.set_source_rgba(COL.line);
    for (var q = 1; q < 4; q++) {
        g.move_to(PREV.x + PREV.w * q / 4, PREV.y);
        g.line_to(PREV.x + PREV.w * q / 4, PREV.y + PREV.h);
    }
    g.move_to(PREV.x, PREV.y + PREV.h / 2);
    g.line_to(PREV.x + PREV.w, PREV.y + PREV.h / 2);
    g.set_line_width(1);
    g.stroke();

    // shape
    var pts = null;
    if (drawing && drawVals) {
        pts = [];
        for (var i = 0; i < DRAW_PTS; i++) pts.push([i / (DRAW_PTS - 1), drawVals[i]]);
    } else if (st && st.pts) {
        pts = st.pts;
    }
    if (pts && pts.length > 1) {
        // fill under curve
        g.set_source_rgba(COL.accent[0], COL.accent[1], COL.accent[2], 0.14);
        tracePts(g, pts);
        g.line_to(PREV.x + PREV.w, PREV.y + PREV.h);
        g.line_to(PREV.x, PREV.y + PREV.h);
        g.close_path();
        g.fill();
        // line
        g.set_source_rgba(COL.accent);
        g.set_line_width(1.6);
        tracePts(g, pts);
        g.stroke();
    }

    // playhead sweep during capture / stamp
    if (prog && (prog.mode === "capturing" || prog.mode === "stamping" ||
                 prog.mode === "arm_capture" || prog.mode === "arm_stamp")) {
        var active = (prog.mode === "capturing" || prog.mode === "stamping");
        var px = PREV.x + PREV.w * Math.max(0, Math.min(1, prog.phase || 0));
        var c = (prog.mode.indexOf("cap") >= 0) ? COL.accent2 : COL.warn;
        if (active) {
            g.set_source_rgba(c[0], c[1], c[2], 0.9);
            g.set_line_width(1.5);
            g.move_to(px, PREV.y);
            g.line_to(px, PREV.y + PREV.h);
            g.stroke();
        }
        g.set_source_rgba(c[0], c[1], c[2], 0.75);
        g.rectangle(PREV.x, PREV.y, active ? (px - PREV.x) : PREV.w, 2);
        g.fill();
    }

    // status strip inside the preview's bottom edge
    if (st && st.status) {
        g.set_source_rgba(0, 0, 0, 0.45);
        g.rectangle(PREV.x, PREV.y + PREV.h - 13, PREV.w, 13);
        g.fill();
        g.set_font_size(8.5);
        g.set_source_rgba(COL.text);
        g.move_to(PREV.x + 5, PREV.y + PREV.h - 4);
        g.show_text(trunc(g, st.status, PREV.w - 10));
    }
}

function drawRightPanel(g) {
    g.set_font_size(8);
    g.set_source_rgba(COL.dim);
    g.move_to(CHIP_BARS.x, CHIP_BARS.y - 4);
    g.show_text("BARS — shape is stretched across this span");
    drawChips(g, CHIP_BARS, BARS_LBLS, barsIndex());

    g.set_source_rgba(COL.dim);
    g.move_to(CHIP_REPS.x, CHIP_REPS.y - 4);
    g.show_text("REPEAT — tiles of the shape inside the span");
    drawChips(g, CHIP_REPS, ["×1", "×2", "×3", "×4", "×6", "×8"], repsIndex());

    var mode = st ? st.mode : "idle";
    var capLbl = "CAPTURE";
    if (mode === "arm_capture") capLbl = "ARMED…";
    if (mode === "capturing") capLbl = "READING…";
    var stmpLbl = "STAMP";
    if (mode === "arm_stamp") stmpLbl = "ARMED…";
    if (mode === "stamping") stmpLbl = "WRITING…";

    button(g, BTN_CAP, capLbl, COL.accent2, mode === "arm_capture" || mode === "capturing");
    button(g, BTN_STMP, stmpLbl, COL.accent, mode === "arm_stamp" || mode === "stamping");
}

function drawBottomStrip(g) {
    g.set_font_size(8.5);
    g.set_source_rgba(COL.dim);
    g.move_to(166, NAME_BOX.y + 12);
    g.show_text("name");
    // outline where the textedit floats
    g.set_source_rgba(COL.line);
    g.rectangle(NAME_BOX.x - 1, NAME_BOX.y - 1, NAME_BOX.w + 2, NAME_BOX.h + 2);
    g.set_line_width(1);
    g.stroke();
    if (st && st.dirty) {
        g.set_source_rgba(COL.warn);
        g.move_to(NAME_BOX.x + NAME_BOX.w - 8, NAME_BOX.y + 13);
        g.show_text("*");
    }
    button(g, BTN_SAVE, "SAVE", COL.accent2, st && st.dirty);
    button(g, BTN_AREC, st && st.autorec ? "AUTOREC ✓" : "AUTOREC ✕", COL.accent2, st && st.autorec);
    button(g, BTN_DEL, "DELETE", COL.hot, false);
    button(g, BTN_RLD, "RELOAD", COL.accent2, false);
}

function drawChips(g, c, labels, onIdx) {
    g.set_font_size(9);
    for (var i = 0; i < labels.length; i++) {
        var rx = c.x + i * (c.w + c.gap);
        var on = (i === onIdx);
        if (on) g.set_source_rgba(COL.chipOn);
        else g.set_source_rgba(COL.chipBg);
        g.rectangle(rx, c.y, c.w, c.h);
        g.fill();
        g.set_source_rgba(on ? [0.07, 0.06, 0.12, 1] : COL.text);
        var tw = g.text_measure(labels[i])[0];
        g.move_to(rx + (c.w - tw) / 2, c.y + 12);
        g.show_text(labels[i]);
    }
}

function button(g, r, label, col, lit) {
    if (lit) g.set_source_rgba(col[0], col[1], col[2], 0.85);
    else g.set_source_rgba(COL.chipBg);
    g.rectangle(r.x, r.y, r.w, r.h);
    g.fill();
    if (!lit) {
        g.set_source_rgba(col[0], col[1], col[2], 0.5);
        g.rectangle(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
        g.set_line_width(1);
        g.stroke();
    }
    g.select_font_face("Arial", "normal", "bold");
    g.set_font_size(r.h > 20 ? 10 : 8.5);
    g.set_source_rgba(lit ? [0.06, 0.05, 0.1, 1] : COL.text);
    var tw = g.text_measure(label)[0];
    g.move_to(r.x + (r.w - tw) / 2, r.y + r.h / 2 + 3.5);
    g.show_text(label);
    g.select_font_face("Arial", "normal", "normal");
}

function tracePts(g, pts) {
    g.move_to(PREV.x + pts[0][0] * PREV.w, PREV.y + (1 - pts[0][1]) * PREV.h);
    for (var i = 1; i < pts.length; i++) {
        g.line_to(PREV.x + pts[i][0] * PREV.w, PREV.y + (1 - pts[i][1]) * PREV.h);
    }
}

function tri(g, cx, cy, s, up) {
    g.move_to(cx - s, up ? cy + s / 1.4 : cy - s / 1.4);
    g.line_to(cx + s, up ? cy + s / 1.4 : cy - s / 1.4);
    g.line_to(cx, up ? cy - s / 1.4 : cy + s / 1.4);
    g.close_path();
    g.fill();
}

function trunc(g, s, maxw) {
    s = String(s);
    if (g.text_measure(s)[0] <= maxw) return s;
    while (s.length > 1 && g.text_measure(s + "…")[0] > maxw) s = s.substring(0, s.length - 1);
    return s + "…";
}

function barsIndex() {
    if (!st) return 3;
    for (var i = 0; i < BARS_VALS.length; i++) if (BARS_VALS[i] === st.bars) return i;
    return -1;
}

function repsIndex() {
    if (!st) return 0;
    for (var i = 0; i < REPS_VALS.length; i++) if (REPS_VALS[i] === st.reps) return i;
    return -1;
}
