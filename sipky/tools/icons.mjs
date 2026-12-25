// Vykreslí ikony aplikace. Spuštění: node tools/icons.mjs (potřebuje playwright).
import fs from 'node:fs'; import { createRequire } from 'node:module';
const { chromium } = createRequire('/usr/lib/node_modules/')('playwright');
const dir = new URL('../icons/', import.meta.url), pt = (r, a) => { const t = (a * Math.PI) / 180; return `${(256 + Math.sin(t) * r).toFixed(1)} ${(300 - Math.cos(t) * r).toFixed(1)}`; };
const wedge = (r0, r1, a0, a1, c) => `<path fill="${c}" d="M${pt(r1, a0)}A${r1} ${r1} 0 0 1 ${pt(r1, a1)}L${pt(r0, a1)}A${r0} ${r0} 0 0 0 ${pt(r0, a0)}Z"/>`;
let g = '';
for (let i = -5; i <= 5; i++) { const a = i * 18, d = i % 2 === 0; g += i ? wedge(52, 330, a - 9, a + 9, d ? '#1E525D' : '#D9D2BC') + wedge(170, 205, a - 9, a + 9, d ? '#C33A35' : '#2C7F6B') + wedge(330, 372, a - 9, a + 9, d ? '#C33A35' : '#2C7F6B') : ''; }
g += wedge(52, 372, -9, 9, '#FFC933');
const art = (r, k) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><clipPath id="c"><rect width="512" height="512" rx="${r}"/></clipPath></defs><g clip-path="url(#c)"><rect width="512" height="512" fill="#143C45"/><g transform="translate(256 256) scale(${k}) translate(-256 -${k < 1 ? 236 : 256})">${g}<circle cx="256" cy="300" r="56" fill="#0E2A31"/><circle cx="256" cy="300" r="30" fill="#6CC1FF"/><circle cx="246" cy="290" r="9" fill="#F3F0E4"/></g></g></svg>`;
fs.writeFileSync(new URL('icon.svg', dir), art(112, 1));
const b = await chromium.launch(), shot = async (svg, size, name) => { const p = await b.newPage({ viewport: { width: size, height: size } }); await p.setContent(`<style>body{margin:0}svg{display:block;width:${size}px}</style>${svg}`); await p.screenshot({ path: new URL(name, dir).pathname, omitBackground: true }); await p.close(); };
await shot(art(112, 1), 192, 'icon-192.png'); await shot(art(112, 1), 512, 'icon-512.png'); await shot(art(0, 0.78), 512, 'icon-maskable-512.png'); await shot(art(0, 1), 180, 'icon-180.png'); await b.close();
