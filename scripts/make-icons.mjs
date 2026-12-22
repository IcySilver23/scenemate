// Generates the PWA PNG icons from the app's SVG mark. Run with: node scripts/make-icons.mjs
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const LOGO = `
<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#17131f"/>
      <stop offset="1" stop-color="#09090d"/>
    </linearGradient>
    <radialGradient id="glowA" cx="22%" cy="16%" r="70%">
      <stop offset="0" stop-color="#ff5c8a" stop-opacity=".42"/>
      <stop offset="1" stop-color="#ff5c8a" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="82%" cy="86%" r="70%">
      <stop offset="0" stop-color="#9b7bff" stop-opacity=".42"/>
      <stop offset="1" stop-color="#9b7bff" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff7a9d"/>
      <stop offset="1" stop-color="#8b6cff"/>
    </linearGradient>
    <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#000" flood-opacity=".55"/>
    </filter>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <rect width="512" height="512" fill="url(#glowA)"/>
  <rect width="512" height="512" fill="url(#glowB)"/>
  <g filter="url(#shadow)">
    <rect x="128" y="150" width="132" height="212" rx="40" fill="url(#tile)" transform="rotate(-9 194 256)"/>
    <rect x="252" y="150" width="132" height="212" rx="40" fill="url(#tile)" opacity=".82" transform="rotate(9 318 256)"/>
    <circle cx="188" cy="246" r="15" fill="#0b0b10"/>
    <circle cx="308" cy="246" r="15" fill="#0b0b10"/>
    <path d="M194 304c22 24 82 24 104 0" fill="none" stroke="#0b0b10" stroke-width="17" stroke-linecap="round"/>
  </g>
</svg>`;

const MASKABLE = LOGO.replace(
  '<g filter="url(#shadow)">',
  '<g filter="url(#shadow)" transform="translate(256 256) scale(0.74) translate(-256 -256)">',
);

async function main() {
  await mkdir('public/icons', { recursive: true });
  const svg = Buffer.from(LOGO);
  const maskable = Buffer.from(MASKABLE);
  await sharp(svg).resize(192, 192).png().toFile('public/icons/icon-192.png');
  await sharp(svg).resize(512, 512).png().toFile('public/icons/icon-512.png');
  await sharp(maskable).resize(512, 512).png().toFile('public/icons/icon-maskable-512.png');
  await sharp(svg).resize(180, 180).png().toFile('public/icons/apple-touch-icon.png');
  console.log('Wrote public/icons/icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png');
}

main().catch((error) => { console.error(error); process.exit(1); });
