# Ready-to-send email

**Attach:** `Stencil.zip` (this folder)
**To:** your Ableton friends
**Subject:** I built the automation-preset device Ableton refuses to make (free M4L)

---

Hey —

You know the gripe. You can save an LFO shape inside Serum, but Ableton has NO way to save an automation shape. Every new project, you're re-drawing the same filter sweep, the same sidechain duck, the same fade you've drawn a hundred times. There's still no native fix — I checked, the API literally doesn't expose automation envelopes to devices.

So I made Stencil, a Max for Live device that gives you a preset bank for automation. Zip is attached.

What it does:

- Save any automation shape — capture one you already drew, or just sketch it with your mouse right on the device.
- Stamp it onto ANY parameter, in ANY project, stretched across 1/2, 1, 2, 4, 8, 16, or 32 bars, optionally repeated/tiled (a 1-bar duck × 8, etc). Shapes are stored length-agnostic, so your 8-bar sweep from a 174 BPM project becomes a 2-bar move today.
- It writes REAL automation — the actual red line, editable afterwards, bounces like normal. Works in Session clips and Arrangement lanes.

How it works (the honest bit): since Live won't let devices write envelopes directly, Stencil moves the knob for you in perfect sync with the transport while Live's own automation recording draws the line. So a 4-bar stamp takes 4 bars of playback. Small price.

Setup (needs Live 11/12 Suite, or Standard + M4L):

1. Unzip the attachment somewhere permanent — keep the folder together.
2. Drag Stencil.amxd onto any track (I keep it on the Master).
3. Click the parameter you want to automate (the header confirms the target), pick a shape and a bar count, launch the clip you're writing into (or park the playhead in Arrangement), hit STAMP. It arms at the next bar line, writes, and puts your record settings back.

To save your own: draw in the little canvas (or play a passage and hit CAPTURE), type a name, SAVE. Your whole bank lives in one little stencil_shapes.json file next to the device — send me yours and I'll send you mine.

Full README with caveats is in the zip (short version: disarm tracks you don't want recording while it stamps).

Tell me what breaks.

Gabe
