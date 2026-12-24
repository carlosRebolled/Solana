// Dibuja la flor de Solara como lámina grabada, para el sello «Todo tu campus» del pasaporte de campo.
// Sigue el borde de cada pétalo de site/media/solara-flor.png y lo vuelve trazo: contorno, rayado de buril que sale del
// centro y curvas de nivel alrededor. El dibujo es de líneas (SVG); se guarda
// como foto, con la medida de los demás grabados, para poder cambiarla desde el panel igual que ellos.
//   node scripts/engrave-flower.mjs        crea site/media/grabado-flor.jpg
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

const media = (name) => fileURLToPath(new URL(`../site/media/${name}`, import.meta.url));
const INK = '#17372C'; // la misma tinta y el mismo papel de los demás grabados (engrave-images.mjs)
const PAPER = '#ECF1E9';
const SIDE = 640;
const round = (value) => Math.round(value * 10) / 10;

const { data, info } = await sharp(media('solara-flor.png')).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
const W = info.width + 2; // un borde vacío alrededor, para que todos los contornos cierren
const H = info.height + 2;
const alpha = (x, y) => (x < 1 || y < 1 || x > info.width || y > info.height ? 0 : data[(y - 1) * info.width + x - 1]);

// Contornos («marching squares») a media opacidad, con el cruce exacto entre dos píxeles.
const LEVEL = 127;
const cross = (a, b) => (LEVEL - a) / (b - a);
const next = new Map();
for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const [a, b, c, d] = [alpha(x, y), alpha(x + 1, y), alpha(x + 1, y + 1), alpha(x, y + 1)];
    const code = (a > LEVEL) * 8 + (b > LEVEL) * 4 + (c > LEVEL) * 2 + (d > LEVEL);
    if (!code || code === 15) continue;
    const top = [`h${x},${y}`, x + cross(a, b), y];
    const right = [`v${x + 1},${y}`, x + 1, y + cross(b, c)];
    const bottom = [`h${x},${y + 1}`, x + cross(d, c), y + 1];
    const left = [`v${x},${y}`, x, y + cross(a, d)];
    const pairs = { 1: [[left, bottom]], 2: [[bottom, right]], 3: [[left, right]], 4: [[right, top]], 5: [[left, top], [right, bottom]], 6: [[bottom, top]], 7: [[left, top]], 8: [[top, left]], 9: [[top, bottom]], 10: [[top, right], [bottom, left]], 11: [[top, right]], 12: [[right, left]], 13: [[right, bottom]], 14: [[bottom, left]] }[code];
    for (const [from, to] of pairs) next.set(from[0], { point: [from[1], from[2]], to: to[0] });
}
const rings = [];
while (next.size) {
    const [start] = next.keys();
    const ring = [];
    for (let key = start; next.has(key);) { const step = next.get(key); next.delete(key); ring.push(step.point); key = step.to; }
    rings.push(ring);
}
const area = (ring) => ring.reduce((sum, [x, y], index) => { const [u, v] = ring[(index + 1) % ring.length]; return sum + (x * v - u * y) / 2; }, 0);

// Menos puntos y curvas suaves: promedia el borde y lo escribe con curvas de Bézier (Catmull-Rom).
function smooth(ring) {
    const n = ring.length;
    const soft = ring.map((_, index) => { let [x, y] = [0, 0]; for (let k = -4; k <= 4; k++) { const point = ring[(index + k + n) % n]; x += point[0] / 9; y += point[1] / 9; } return [x, y]; });
    const step = Math.max(6, Math.round(n / Math.max(10, Math.round(n / 15))));
    return soft.filter((_, index) => index % step === 0);
}
const scale = 1.02;
const place = ([x, y]) => [(x - W / 2) * scale + SIDE / 2, (y - H / 2) * scale + SIDE / 2];
const curve = (points) => {
    const n = points.length;
    const at = (index) => points[(index + n) % n];
    return `M${at(0).map(round).join(' ')}${points.map((_, i) => {
        const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
        return `C${[p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, ...p2].map(round).join(' ')}`;
    }).join('')}Z`;
};
const shapes = rings.filter((ring) => Math.abs(area(ring)) > 300).map((ring) => ({ size: Math.abs(area(ring)), points: smooth(ring).map(place) })).sort((a, b) => b.size - a.size);

const mid = SIDE / 2;
const inside = (points, x, y) => { let hit = false; for (let i = 0, j = points.length - 1; i < points.length; j = i++) { const [[xi, yi], [xj, yj]] = [points[i], points[j]]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit; } return hit; };
// Un trazo de buril: grueso donde empieza, se afina hasta terminar en punta.
const burin = (from, to, width) => {
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const long = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [(-dy / long) * width / 2, (dx / long) * width / 2];
    return `M${round(from[0] + nx)} ${round(from[1] + ny)}L${round(to[0])} ${round(to[1])}L${round(from[0] - nx)} ${round(from[1] - ny)}Z`;
};
const jitter = (seed) => { const value = Math.sin(seed * 127.1) * 43758.5453; return value - Math.floor(value); };

// Rayado de un pétalo: rayos que salen del centro de la flor y se cortan donde termina el pétalo.
function shade({ points }) {
    const polar = points.map(([x, y]) => Math.hypot(x - mid, y - mid));
    const [near, far] = [Math.min(...polar), Math.max(...polar)];
    const strokes = [];
    for (let ray = 0; ray < 300; ray++) {
        const angle = (ray / 300) * Math.PI * 2;
        const at = (radius) => [mid + Math.cos(angle) * radius, mid + Math.sin(angle) * radius];
        let start = null;
        for (let radius = near - 2; radius <= far + 2; radius += 1.5) {
            const hit = inside(points, ...at(radius));
            if (hit && start === null) start = radius;
            if ((!hit || radius + 1.5 > far + 2) && start !== null) {
                const long = radius - start;
                if (long > 8) {
                    // Sombra desde el centro y, más corta, desde la punta: el pétalo se ve curvo.
                    strokes.push(burin(at(start), at(start + long * (0.42 + jitter(ray) * 0.34)), 2.5));
                    if (ray % 2) strokes.push(burin(at(radius - 2), at(radius - 2 - long * (0.12 + jitter(ray + 9) * 0.16)), 1.7));
                }
                start = null;
            }
        }
    }
    return strokes.join('');
}

// Curvas de nivel de un mapa alrededor de la flor.
const contours = Array.from({ length: 34 }, (_, ring) => {
    const base = 40 + ring * 14.5;
    const points = Array.from({ length: 48 }, (_, point) => {
        const angle = (point / 48) * Math.PI * 2;
        const wave = 1 + 0.07 * Math.sin(2 * angle + 0.6) + 0.05 * Math.sin(3 * angle - 1 + ring * 0.07) + 0.025 * Math.sin(5 * angle + 1.4 - ring * 0.1);
        return [mid + Math.cos(angle) * base * wave, mid + Math.sin(angle) * base * wave];
    });
    return { d: curve(points), wide: ring % 5 === 0 };
}).filter((_, ring) => ring > 3);

const petals = shapes.map(({ points }) => curve(points)).join('');
const drawing = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIDE} ${SIDE}" width="${SIDE}" height="${SIDE}">
<rect width="${SIDE}" height="${SIDE}" fill="${PAPER}"/>
<g fill="none" stroke="${INK}" stroke-width="1.1"><path d="${contours.filter((line) => !line.wide).map((line) => line.d).join('')}"/><path stroke-width="2.4" d="${contours.filter((line) => line.wide).map((line) => line.d).join('')}"/></g>
<path d="${petals}" fill="${PAPER}" stroke="${PAPER}" stroke-width="34" stroke-linejoin="round"/>
<path d="${petals}" fill="${PAPER}" stroke="${INK}" stroke-width="2.6"/>
<path d="${shapes.map(shade).join('')}" fill="${INK}"/>
</svg>`;
// Se dibuja al doble y se encoge: los trazos finos quedan parejos.
await sharp(Buffer.from(drawing), { density: 72 * 780 * 2 / SIDE }).resize(780, 780).jpeg({ quality: 82, progressive: true }).toFile(media('grabado-flor.jpg'));
