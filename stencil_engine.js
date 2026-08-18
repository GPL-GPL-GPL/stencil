// Stencil engine — save automation shapes, stamp them anywhere, at any length.
//
// Why it works this way: the Max for Live API (LOM) still does not expose clip or
// arrangement automation envelopes for reading/writing (checked against Live 12.3 docs).
// So Stencil does what a human does, only perfectly: it moves the selected parameter
// in sync with the transport while Live's own automation recording writes the line.
// That means it works in BOTH views — Session clip envelopes and the red line on
// Arrangement lanes — on any automatable parameter, and what it writes is plain
// editable automation that bounces like anything else.
//
// CAPTURE runs the same trick in reverse: it samples the parameter while your existing
// automation plays back for N bars, then stores the shape normalized to 0..1 in both
// time and value — bar-count agnostic, parameter agnostic.

autowatch = 1;
inlets = 1;
outlets = 2; // 0: "state"/"progress" json -> jsui    1: "set <name>"/"bang" -> textedit

var TICK_MS = 25;        // 40 Hz stream/sample rate
var SAMPLE_PTS = 129;    // stored resolution of captured shapes
var BANK_FILE = "stencil_shapes.json";

var ls = null;           // live_set
var pApi = null;         // current target parameter
var selObs = null;       // selected_parameter observer
var tickTask = null;
var started = false;

var bank = [];           // [{name, points:[[t,v],...]}]
var curIndex = -1;
var curName = "untitled";
var curPoints = [[0, 0], [1, 1]];
var dirty = false;
var pendingName = "";

var barsN = 4;
var repsN = 1;
var autorec = 1;

var mode = "idle";       // idle | arm_capture | capturing | arm_stamp | stamping
var startBeat = 0;
var spanBeats = 0;
var samples = [];
var savedRec = null;     // record-state snapshot to restore after a stamp
var target = null;       // {id, name, device, track, min, max, quant}
var lastStatus = "";
var tickCount = 0;

// ---------------------------------------------------------------- lifecycle

function bang() { // from live.thisdevice once the Live API is ready
    if (started) return;
    started = true;
    ls = new LiveAPI("live_set");
    selObs = new LiveAPI(onSelectedParam, "live_set view");
    selObs.property = "selected_parameter";
    loadBank();
    tickTask = new Task(tick, this);
    tickTask.interval = TICK_MS;
    tickTask.repeat();
    refreshTarget();
    sendState("ready — click any parameter in Live to target it");
    post("Stencil: ready, bank has " + bank.length + " shapes\n");
}

function onSelectedParam() {
    if (!started) return;
    refreshTarget();
    if (mode === "idle") sendState(null);
}

// ---------------------------------------------------------------- target

function refreshTarget() {
    try {
        var v = new LiveAPI("live_set view");
        var r = v.get("selected_parameter");
        var id = (r && r.length >= 2) ? Number(r[1]) : 0;
        if (!id) { target = null; pApi = null; return; }
        if (target && target.id === id) return;
        pApi = new LiveAPI();
        pApi.id = id;
        var name = String(pApi.get("name"));
        var min = Number(pApi.get("min"));
        var max = Number(pApi.get("max"));
        var quant = Number(pApi.get("is_quantized"));
        var toks = String(pApi.unquotedpath).split(" ");
        var track = "?", device = "device";
        if (toks[1] === "master_track") track = "MASTER";
        else if (toks[1] === "tracks" || toks[1] === "return_tracks" || toks[1] === "visible_tracks") {
            var ta = new LiveAPI(toks.slice(0, 3).join(" "));
            track = String(ta.get("name"));
        }
        var di = toks.indexOf("devices");
        if (di >= 0) {
            var da = new LiveAPI(toks.slice(0, di + 2).join(" "));
            device = String(da.get("name"));
        } else if (toks.indexOf("mixer_device") >= 0) {
            device = "Mixer";
        }
        target = { id: id, name: name, device: device, track: track, min: min, max: max, quant: quant };
    } catch (e) {
        target = null; pApi = null;
    }
}

// ---------------------------------------------------------------- transport helpers

function nowBeats() { return Number(ls.get("current_song_time")); }
function isPlaying() { return Number(ls.get("is_playing")) > 0; }

function beatsPerBar() {
    var num = Number(ls.get("signature_numerator")) || 4;
    var den = Number(ls.get("signature_denominator")) || 4;
    return num * (4 / den);
}

function nextBarBoundary() {
    var b = beatsPerBar();
    return Math.ceil((nowBeats() + 0.02) / b) * b;
}

function ensurePlaying() {
    if (!isPlaying()) ls.call("start_playing");
}

function focusedView() {
    try {
        var av = new LiveAPI("live_app view");
        return String(av.get("focused_document_view")); // "Session" | "Arranger"
    } catch (e) { return "Session"; }
}

// ---------------------------------------------------------------- capture

function capture() {
    if (mode !== "idle") { cancelOp("cancelled"); return; }
    if (!target) { sendState("no target — click a parameter in Live first"); return; }
    spanBeats = barsN * beatsPerBar();
    samples = [];
    ensurePlaying();
    startBeat = nextBarBoundary();
    mode = "arm_capture";
    sendState("capture armed — reading " + fmtBars(barsN) + " of " + target.name + " from next bar");
}

function finishCapture() {
    mode = "idle";
    if (samples.length < 4) { sendState("capture failed — transport didn't run"); return; }
    curPoints = resample(samples, SAMPLE_PTS);
    dirty = true;
    curIndex = -1;
    curName = pendingName || ("capture " + (bank.length + 1));
    outlet(1, "set", curName);
    sendState("captured " + fmtBars(barsN) + " — name it and press SAVE to keep");
}

// ---------------------------------------------------------------- stamp

function stamp() {
    if (mode !== "idle") { cancelOp("cancelled"); return; }
    if (!target) { sendState("no target — click a parameter in Live first"); return; }
    if (!curPoints || curPoints.length < 2) { sendState("no shape selected"); return; }
    spanBeats = barsN * beatsPerBar();
    engageRecord();
    ensurePlaying();
    startBeat = nextBarBoundary();
    mode = "arm_stamp";
    var warn = recordingLive() ? "" : " (nothing recording — shape will play but not write!)";
    sendState("stamp armed — " + curName + " onto " + target.name + " for " + fmtBars(barsN) + warn);
}

function engageRecord() {
    savedRec = {
        sar: Number(ls.get("session_automation_record")),
        sr: Number(ls.get("session_record")),
        rm: Number(ls.get("record_mode"))
    };
    if (!autorec) return;
    try { ls.set("session_automation_record", 1); } catch (e) {}
    try {
        if (focusedView() === "Arranger") ls.set("record_mode", 1);
        else ls.set("session_record", 1);
    } catch (e) {}
}

function restoreRecord() {
    if (!savedRec || !autorec) { savedRec = null; return; }
    try { ls.set("session_record", savedRec.sr); } catch (e) {}
    try { ls.set("record_mode", savedRec.rm); } catch (e) {}
    try { ls.set("session_automation_record", savedRec.sar); } catch (e) {}
    savedRec = null;
}

function recordingLive() {
    return Number(ls.get("session_record")) > 0 || Number(ls.get("record_mode")) > 0;
}

function finishStamp() {
    mode = "idle";
    restoreRecord();
    sendState("stamped “" + curName + "” across " + fmtBars(barsN) +
        (repsN > 1 ? " ×" + repsN : "") + " ✓");
}

function cancelOp(msg) {
    var wasStamp = (mode === "arm_stamp" || mode === "stamping");
    mode = "idle";
    if (wasStamp) restoreRecord();
    sendState(msg);
}

// ---------------------------------------------------------------- tick

function tick() {
    if (mode === "idle") return;
    if (!isPlaying()) {
        if (mode === "capturing" || mode === "stamping") cancelOp("transport stopped — cancelled");
        return;
    }
    var t = nowBeats();
    if (mode === "arm_capture" || mode === "arm_stamp") {
        if (t >= startBeat && t < startBeat + spanBeats) {
            mode = (mode === "arm_capture") ? "capturing" : "stamping";
        } else if (t >= startBeat + spanBeats) {
            cancelOp("missed the window — try again");
            return;
        }
    }
    var phase = (t - startBeat) / spanBeats;
    if (mode === "capturing") {
        if (phase >= 1) { finishCapture(); return; }
        if (phase >= 0 && pApi) samples.push([phase, normRead()]);
    } else if (mode === "stamping") {
        if (phase >= 1) {
            if (pApi) normWrite(shapeAt(curPoints, 1)); // land exactly on the final value
            finishStamp();
            return;
        }
        if (phase >= 0 && pApi) {
            var rp = (phase * repsN) % 1;
            normWrite(shapeAt(curPoints, rp));
        }
    }
    if (++tickCount % 4 === 0) {
        outlet(0, "progress", JSON.stringify({ mode: mode, phase: Math.max(0, Math.min(1, phase)) }));
    }
}

function normRead() {
    var v = Number(pApi.get("value"));
    var d = target.max - target.min;
    return d === 0 ? 0 : (v - target.min) / d;
}

function normWrite(nv) {
    var v = target.min + Math.max(0, Math.min(1, nv)) * (target.max - target.min);
    if (target.quant) v = Math.round(v);
    pApi.set("value", v);
}

// ---------------------------------------------------------------- shape math

function shapeAt(pts, t) {
    if (t <= pts[0][0]) return pts[0][1];
    for (var i = 1; i < pts.length; i++) {
        if (t <= pts[i][0]) {
            var a = pts[i - 1], b = pts[i];
            var d = b[0] - a[0];
            return d === 0 ? b[1] : a[1] + (b[1] - a[1]) * ((t - a[0]) / d);
        }
    }
    return pts[pts.length - 1][1];
}

function resample(src, n) {
    var out = [], j = 0;
    for (var i = 0; i < n; i++) {
        var t = i / (n - 1);
        while (j < src.length - 2 && src[j + 1][0] < t) j++;
        var a = src[j], b = src[Math.min(j + 1, src.length - 1)];
        var d = b[0] - a[0];
        var v = d === 0 ? a[1] : a[1] + (b[1] - a[1]) * Math.max(0, Math.min(1, (t - a[0]) / d));
        out.push([round4(t), round4(v)]);
    }
    return out;
}

function round4(x) { return Math.round(x * 10000) / 10000; }

function fmtBars(n) { return (n === 0.5 ? "½" : String(n)) + " bar" + (n === 1 ? "" : "s"); }

// ---------------------------------------------------------------- bank file

function bankFolder() {
    var fp = "";
    try { fp = String(this.patcher.filepath); } catch (e) {}
    var cut = fp.lastIndexOf("/");
    return cut > 0 ? fp.substring(0, cut + 1) : "";
}

function loadBank() {
    bank = [];
    var f = new File(bankFolder() + BANK_FILE, "read");
    if (f.isopen) {
        var s = "";
        while (f.position < f.eof) s += f.readstring(4096);
        f.close();
        try {
            var obj = JSON.parse(s);
            if (obj && obj.shapes && obj.shapes.length) bank = obj.shapes;
        } catch (e) { post("Stencil: bank file unreadable, starting fresh\n"); }
    }
    if (!bank.length) {
        bank = [
            { name: "ramp up", points: [[0, 0], [1, 1]] },
            { name: "ramp down", points: [[0, 1], [1, 0]] },
            { name: "triangle", points: [[0, 0], [0.5, 1], [1, 0]] }
        ];
        writeBank();
    }
    if (curIndex >= bank.length) curIndex = -1;
    if (bank.length && curIndex < 0) doSelect(0);
}

function writeBank() {
    var f = new File(bankFolder() + BANK_FILE, "write");
    f.open();
    if (!f.isopen) { lastStatus = "can't write bank file — keep the device next to its folder"; return; }
    f.writestring(JSON.stringify({ version: 1, shapes: bank }));
    f.eof = f.position;
    f.close();
}

// ---------------------------------------------------------------- UI messages

function select(i) { doSelect(Number(i)); sendState(null); }

function doSelect(i) {
    if (i < 0 || i >= bank.length) return;
    curIndex = i;
    curName = bank[i].name;
    curPoints = JSON.parse(JSON.stringify(bank[i].points));
    dirty = false;
    pendingName = curName;
    outlet(1, "set", curName);
}

function drawn(j) {
    try { curPoints = JSON.parse(j); } catch (e) { return; }
    dirty = true;
    sendState("drawn — press SAVE to keep it in the bank");
}

function save() {
    outlet(1, "bang"); // flush textedit -> name() runs synchronously before we continue
    doSave();
}

function doSave() {
    if (!curPoints || curPoints.length < 2) { sendState("nothing to save"); return; }
    var nm = (pendingName || curName || "shape").substring(0, 40);
    var idx = -1;
    for (var i = 0; i < bank.length; i++) if (bank[i].name === nm) idx = i;
    var entry = { name: nm, points: curPoints };
    if (idx >= 0) bank[idx] = entry; else { bank.push(entry); idx = bank.length - 1; }
    writeBank();
    curIndex = idx;
    curName = nm;
    dirty = false;
    sendState("saved “" + nm + "” (" + bank.length + " shapes in bank)");
}

function remove() {
    if (curIndex < 0 || curIndex >= bank.length) { sendState("select a bank shape to delete"); return; }
    var nm = bank[curIndex].name;
    bank.splice(curIndex, 1);
    writeBank();
    curIndex = -1;
    if (bank.length) doSelect(0);
    sendState("deleted “" + nm + "”");
}

function name() {
    pendingName = arrayfromargs(arguments).join(" ").substring(0, 40);
}

function bars(n) { barsN = Number(n) || 4; sendState(null); }
function reps(n) { repsN = Math.max(1, Math.round(Number(n) || 1)); sendState(null); }
function setautorec(n) { autorec = Number(n) ? 1 : 0; sendState(autorec ? "auto-record on" : "auto-record off — engage record yourself before stamping"); }
function refresh() { loadBank(); sendState("bank reloaded from disk"); }

// ---------------------------------------------------------------- state -> UI

function sendState(status) {
    if (status !== null && status !== undefined) lastStatus = status;
    var names = [];
    for (var i = 0; i < bank.length; i++) names.push(bank[i].name);
    outlet(0, "state", JSON.stringify({
        names: names,
        sel: curIndex,
        name: curName,
        dirty: dirty ? 1 : 0,
        pts: curPoints,
        bars: barsN,
        reps: repsN,
        autorec: autorec,
        mode: mode,
        status: lastStatus,
        target: target ? { p: target.name, d: target.device, t: target.track } : null
    }));
}
