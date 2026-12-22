import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

const outputDirectory = fileURLToPath(
  new URL("../public/icons/", import.meta.url),
);
await mkdir(outputDirectory, { recursive: true });

const render = async (size, filename, maskable = false) => {
  const radius = maskable ? 0 : Math.round(size * 0.18);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <rect width="${size}" height="${size}" rx="${radius}" fill="#0d0f12"/>
      <rect x="${size * 0.28}" y="${size * 0.25}" width="${size * 0.105}" height="${size * 0.5}" rx="${size * 0.0525}" fill="#3fb950"/>
      <path d="M ${size * 0.385} ${size * 0.34} H ${size * 0.56} C ${size * 0.67} ${size * 0.34}, ${size * 0.73} ${size * 0.405}, ${size * 0.73} ${size * 0.505} C ${size * 0.73} ${size * 0.605}, ${size * 0.67} ${size * 0.67}, ${size * 0.56} ${size * 0.67} H ${size * 0.385} V ${size * 0.575} H ${size * 0.55} C ${size * 0.605} ${size * 0.575}, ${size * 0.635} ${size * 0.55}, ${size * 0.635} ${size * 0.505} C ${size * 0.635} ${size * 0.46}, ${size * 0.605} ${size * 0.435}, ${size * 0.55} ${size * 0.435} H ${size * 0.385} Z" fill="#e8ebee"/>
      <circle cx="${size * 0.695}" cy="${size * 0.305}" r="${size * 0.04}" fill="#8b949e"/>
    </svg>`;

  await sharp(Buffer.from(svg)).png().toFile(join(outputDirectory, filename));
};

await Promise.all([
  render(192, "icon-192.png"),
  render(512, "icon-512.png"),
  render(512, "icon-512-maskable.png", true),
  render(180, "apple-touch-icon.png"),
]);
