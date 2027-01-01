const fs = require("fs"), path = require("path");
const bad = [];
function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(f.name)) {
      fs.readFileSync(p, "utf8").split(/\r?\n/).forEach((l, i) => {
        if (l.includes(String.fromCharCode(34, 34, 32, 43)) || l.includes(String.fromCharCode(92, 34))) bad.push(p + ":" + (i + 1) + ": " + l.trim().slice(0, 170));
      });
    }
  }
}
walk("src");
console.log(bad.length ? bad.join("\n") : "no suspicious doubled quotes");
