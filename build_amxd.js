// Packages Stencil.maxpat into Stencil.amxd — no Max editor round-trip needed.
// .amxd container: sequence of (4-char tag, uint32-LE length, payload) chunks:
//   "ampf" len=4  payload "aaaa"   (audio effect)
//   "meta" len=4  payload uint32   (format version)
//   "ptch" len=N  payload <patcher JSON>
// Run:  node build_amxd.js

const fs = require("fs");
const path = require("path");

function u32(n) {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(n >>> 0, 0);
    return b;
}

const src = path.join(__dirname, "Stencil.maxpat");
const dst = path.join(__dirname, "Stencil.amxd");
const json = fs.readFileSync(src);
JSON.parse(json); // fail loudly if the patch is malformed
const out = Buffer.concat([
    Buffer.from("ampf"), u32(4), Buffer.from("aaaa"),
    Buffer.from("meta"), u32(4), u32(13),
    Buffer.from("ptch"), u32(json.length), json
]);
fs.writeFileSync(dst, out);
console.log("wrote " + dst + " (" + out.length + " bytes)");
