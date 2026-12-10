// Generates all PWA PNG icons from inline SVG artwork. Run: node scripts/generate-icons.mjs
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

const OUT = "public/icons";
await mkdir(OUT, { recursive: true });

// Sprout artwork on a 512 canvas; `scale` shrinks it into the maskable safe zone.
const sprout = (scale = 1, color = "#ffffff") => `
  <g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
    <path d="M256 400 C252 340 250 290 256 220" stroke="${color}" stroke-width="26" stroke-linecap="round" fill="none"/>
    <path d="M256 262 C214 262 160 236 148 172 C206 160 250 196 256 262 Z" fill="${color}"/>
    <path d="M256 222 C262 160 306 112 378 112 C376 186 322 226 256 222 Z" fill="${color}"/>
    <ellipse cx="256" cy="404" rx="92" ry="18" fill="${color}" opacity="0.35"/>
  </g>`;

const bg = (rounded) => `
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#22c55e"/><stop offset="1" stop-color="#047857"/>
    </linearGradient>
    <radialGradient id="shine" cx="0.3" cy="0.2" r="0.8">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.28"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#g)"/>
  <rect width="512" height="512" rx="${rounded ? 112 : 0}" fill="url(#shine)"/>`;

const svg = (body) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`);

const icons = {
  "icon-any": svg(bg(true) + sprout(0.92)),
  "icon-maskable": svg(bg(false) + sprout(0.7)), // content within the 80% safe zone
  "badge": svg(sprout(1.1)), // monochrome, transparent — Android status bar
};

const jobs = [
  ["icon-any", 192, "icon-192.png"],
  ["icon-any", 512, "icon-512.png"],
  ["icon-maskable", 192, "maskable-192.png"],
  ["icon-maskable", 512, "maskable-512.png"],
  ["icon-maskable", 180, "apple-touch-icon.png"],
  ["icon-any", 32, "favicon-32.png"],
  ["badge", 96, "badge-96.png"],
];
for (const [key, size, file] of jobs) {
  await sharp(icons[key], { density: 300 }).resize(size, size).png().toFile(`${OUT}/${file}`);
}

// Shortcut icons: a glyph on the brand tile
const glyphs = {
  "shortcut-log": `<path d="M256 120 C 200 200 170 250 170 300 a86 86 0 0 0 172 0 C342 250 312 200 256 120Z" fill="#fff"/>`,
  "shortcut-plan": `<rect x="136" y="150" width="240" height="220" rx="28" fill="none" stroke="#fff" stroke-width="28"/><path d="M136 220h240M200 120v60M312 120v60" stroke="#fff" stroke-width="28" stroke-linecap="round"/>`,
  "shortcut-focus": `<circle cx="256" cy="276" r="120" fill="none" stroke="#fff" stroke-width="28"/><path d="M256 276v-64M226 130h60" stroke="#fff" stroke-width="28" stroke-linecap="round"/>`,
  "shortcut-mood": `<circle cx="256" cy="256" r="130" fill="none" stroke="#fff" stroke-width="28"/><circle cx="210" cy="228" r="18" fill="#fff"/><circle cx="302" cy="228" r="18" fill="#fff"/><path d="M196 296 q60 56 120 0" stroke="#fff" stroke-width="26" fill="none" stroke-linecap="round"/>`,
};
for (const [name, glyph] of Object.entries(glyphs)) {
  await sharp(svg(bg(true) + glyph), { density: 300 }).resize(96, 96).png().toFile(`${OUT}/${name}.png`);
}

// Keep a crisp SVG favicon too
const { writeFile } = await import("node:fs/promises");
await writeFile(`${OUT}/icon.svg`, icons["icon-any"]);
console.log("icons generated");
