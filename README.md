# Stencil

A Max for Live device that gives Ableton the thing it's always been missing: **a preset bank
for automation shapes**. Draw or capture a shape once, keep it forever, and stamp it onto any
automatable parameter — stretched across ½, 1, 2, 4, 8, 16, or 32 bars, optionally tiled ×2–×8.
Shapes are stored agnostic of length and parameter: a filter sweep you drew in an old project at
174 BPM across 8 bars becomes a 2-bar utility-gain duck in today's project with two clicks.

Drop it anywhere — the Master track is a fine home. One instance serves the whole set.

## Why it works the way it does

Ableton has **no native way** to save automation as a preset, and the Live API still does not
let devices write clip/arrangement envelopes directly (that door is closed to Max for Live as of
Live 12.3 — it's only open to Ableton's own Python remote scripts). So Stencil does what your
hand does, only perfectly: it **moves the parameter in sync with the transport while Live's own
automation recording writes the line**. The result is plain, editable, bounce-safe automation —
in Session clip envelopes *and* the red line on Arrangement lanes. The trade: a stamp happens in
real time (an 8-bar stamp takes 8 bars of playback). Set it running, sip coffee, done.

## Install

Requires Live 11/12 **Suite** (or Standard + Max for Live).

**Drag `Stencil.amxd` onto any track** (Master recommended). The device is unfrozen and loads
its `.js` files and shape bank from the folder it lives in — keep the folder together; if you
move it, move the whole folder.

## Using it

The target is always **the last parameter you clicked in Live** — click a knob/fader anywhere
and the header readout confirms it (`→ Filter Freq · Auto Filter · BASS`).

**STAMP a shape on:**
1. Pick a shape in the bank list (preview shows it).
2. Click the target parameter in Live. Choose BARS (span) and REPEAT (tiling).
3. In **Session**: launch the clip you want the automation written into. In **Arrangement**:
   put the playhead a bar before where you want it.
4. Press **STAMP**. It arms at the next bar line, streams the shape for the chosen span while
   Live records it, then restores your record settings. Done — real automation, go edit it.

**CAPTURE a shape you already drew:**
1. Click the automated parameter, set BARS to the length of the passage.
2. Play the passage (launch the clip / place the playhead just before it) and press **CAPTURE**.
3. It samples the parameter for that span, normalizes it, and shows it in the preview.
   Type a name in the name box (hit Enter) and press **SAVE**.

**DRAW a shape from scratch:** just click-drag inside the preview canvas, then name + SAVE.

**AUTOREC** (on by default) makes STAMP engage Live's automation arm + session/arrangement
record for you and put everything back afterwards. Turn it off if you'd rather punch record in
yourself — Stencil will stream the shape either way and warn you if nothing is recording.

## Caveats — read once

- **Disarm tracks you don't want recorded.** AUTOREC engages Session Record (or Arrangement
  record) for the stamp's duration; armed tracks will record input like they always do when
  record is on.
- In Session view, automation records into the **playing clip** on the target's track — if no
  clip is playing there, nothing gets written.
- Stamps/captures start at the **next bar line** after you press the button (one bar of preroll
  if the transport was stopped).
- Quantized/stepped parameters (switches, wavetable positions) get stepped automation — correct,
  just chunky.

## The bank is a file you can share

Your shapes live in `stencil_shapes.json` next to the device — plain JSON, one entry per shape,
values normalized 0..1. Email it to a friend, drop it next to their Stencil, press **RELOAD**.
Ships with 12 factory shapes (ducks, swells, risers, gates, tape stop…). Regenerate the factory
bank with `node gen_factory.js` (won't touch your saves unless you let it overwrite).

## Files

- `Stencil.amxd` — the device (drag this into Live)
- `Stencil.maxpat` — device source patch
- `stencil_engine.js` — Live API engine: targeting, capture, stamp, bank I/O
- `stencil_ui.js` — the panel (jsui): bank, drawable preview, transport controls
- `stencil_shapes.json` — your shape bank (factory-seeded)
- `gen_factory.js` — regenerates the factory bank
- `build_amxd.js` — packages the `.maxpat` into the `.amxd` (`node build_amxd.js`)

Edits to the `.js` files hot-reload (`autowatch`) — save and Live picks them up. Patch edits
need `node build_amxd.js` and re-dragging the device.

## Troubleshooting

- **"no target" in the header** → click any automatable knob/fader in Live first.
- **Stamp played but wrote nothing** → nothing was recording: check AUTOREC is on, or that a
  clip was playing on the target's track (Session), or that you punched record (Arrangement).
- **Device loads blank / errors** → open the Max console (edit button on the device title bar)
  and read the complaint — the patch is generated, so it's usually a one-line fix + rebuild.
- **Bank didn't update after copying a shapes file in** → press **RELOAD**.
