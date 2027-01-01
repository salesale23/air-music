const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const outDir = path.join(__dirname, "..", "src-tauri", "icons");
fs.mkdirSync(outDir, { recursive: true });

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0)),
  ]);
}
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
function render(size) {
  const buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const x = (px + 0.5) / size * 2 - 1, y = (py + 0.5) / size * 2 - 1;
    const rr = 0.22, qx = Math.abs(x) - (0.94 - rr), qy = Math.abs(y) - (0.94 - rr);
    const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr;
    const bgA = 1 - smooth(-0.02, 0.02, sd);
    if (bgA <= 0) { buf[(py * size + px) * 4 + 3] = 0; continue; }
    const t = (y + 1) / 2;
    let r = mix(10, 26, t), g = mix(16, 38, t), b = mix(34, 66, t);
    // soft aurora corner glow
    const glow = Math.exp(-((x - 0.55) ** 2 + (y + 0.6) ** 2) / 0.35) * 0.35;
    r = mix(r, 255, glow * 0.35); g = mix(g, 150, glow * 0.4); b = mix(b, 110, glow * 0.35);
    // paper disc
    const dx = x + 0.02, dy = y + 0.04, d = Math.hypot(dx, dy);
    const discA = 1 - smooth(0.53, 0.545, d);
    if (discA > 0) {
      const dt = clamp((dx * 0.55 + dy * 0.85 + 0.55) / 1.1);
      let dr = mix(255, 244, dt), dg = mix(214, 126, dt), db = mix(120, 180, dt);
      const band = Math.exp(-((dy + dx * 0.35) ** 2) / 0.018) * 0.35;
      dr = mix(dr, 255, band * 0.3); dg = mix(dg, 90, band * 0.2); db = mix(db, 150, band * 0.3);
      r = mix(r, dr, discA); g = mix(g, dg, discA); b = mix(b, db, discA);
    }
    // wind lines over the disc and beyond
    const lines = [[-0.18, 0.055, 3.2, 0.2], [0.02, 0.065, 2.7, 1.5], [0.22, 0.05, 3.6, 2.6]];
    let la = 0;
    for (const [base, amp, freq, ph] of lines) {
      const span = 1 - smooth(0.76, 0.86, Math.abs(x));
      const ly = base + amp * Math.sin(freq * x + ph) - 0.02;
      const thick = 0.026 + 0.008 * Math.cos(freq * x + ph);
      la = Math.max(la, (1 - smooth(thick, thick + 0.018, Math.abs(y - ly))) * span);
    }
    r = mix(r, 255, la * 0.94); g = mix(g, 248, la * 0.94); b = mix(b, 235, la * 0.94);
    // star
    const star = 1 - smooth(0.035, 0.05, Math.hypot(x - 0.58, y + 0.58));
    r = mix(r, 255, star * 0.9); g = mix(g, 240, star * 0.9); b = mix(b, 190, star * 0.9);
    // thin inner border
    const border = (1 - smooth(0.012, 0.02, Math.abs(sd + 0.05))) * 0.22;
    r = mix(r, 255, border); g = mix(g, 255, border); b = mix(b, 255, border);
    const o = (py * size + px) * 4;
    buf[o] = Math.round(clamp(r, 0, 255)); buf[o + 1] = Math.round(clamp(g, 0, 255)); buf[o + 2] = Math.round(clamp(b, 0, 255)); buf[o + 3] = Math.round(bgA * 255);
  }
  return png(size, size, buf);
}
const icon = render(512);
fs.writeFileSync(path.join(outDir, "icon.png"), icon);
fs.writeFileSync(path.join(outDir, "128x128@2x.png"), render(256));
fs.writeFileSync(path.join(outDir, "128x128.png"), render(128));
fs.writeFileSync(path.join(outDir, "32x32.png"), render(32));
const icoPng = render(256);
const ico = Buffer.alloc(22);
ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);
ico[6] = 0; ico[7] = 0; ico[8] = 0; ico[9] = 0; ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12);
ico.writeUInt32LE(icoPng.length, 14); ico.writeUInt32LE(22, 18);
fs.writeFileSync(path.join(outDir, "icon.ico"), Buffer.concat([ico, icoPng]));
console.log("icons written to", outDir);
