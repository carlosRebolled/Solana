// Playa El Jobo: el árbol sobre la arena, el cerro y los botes.
import { SKY, N, photo, field, clamp, smooth, mix, noise, blur, blurIn, flow, lines, ink, blank, random, segment } from './nucleo.mjs';
import { polygon, scale, stretch, over, erase, drawContours, dashes, clean, foliage, at2 } from './zonas.mjs';
const crop = { left: 190, top: 10, side: 1400 };
const at = scale(crop);
const Z = N / crop.side;
const P = await photo('paisaje-playa-el-jobo', crop);
const { L, R, G, B } = P;
const paper = blank();
const pts = (list) => list.map(([x, y]) => at(x, y));
const poly = (list, soft) => polygon(pts(list), soft);
const cell = (x, y) => (y | 0) * N + (x | 0);

// ---------- Zonas ----------
const hillTop = [[100, 700], [160, 646], [240, 634], [320, 640], [427, 658], [533, 664], [627, 655], [667, 644], [747, 642], [827, 640], [907, 632], [987, 628], [1067, 631], [1107, 611], [1173, 594], [1227, 588], [1290, 584], [1400, 578], [1480, 590], [1530, 560], [1700, 540]];
const shore = [[0, 767], [190, 767], [420, 771], [640, 777], [860, 782], [1000, 785], [1090, 789], [1160, 791], [1290, 788], [1350, 792], [1450, 800], [1700, 815]]; // pie del cerro
const tide = [[1290, 794], [1262, 806], [1240, 822], [1165, 832], [1050, 843], [930, 855], [800, 869], [690, 874], [610, 881], [560, 890], [480, 916], [330, 940], [190, 966], [0, 990]]; // orilla del agua
const wet = [[1290, 794], [1262, 808], [1240, 824], [1165, 838], [1060, 858], [930, 876], [800, 893], [690, 908], [560, 935], [400, 975], [190, 1012], [0, 1040]]; // arena mojada
const crest = hillTop.map(([x, y]) => [x, y - (x > 1300 ? 0 : 14)]);
const below = poly([...crest, [1700, 2000], [0, 2000]], 0);
const ground = poly([...shore, [1700, 2000], [0, 2000]], 1);
const deep = poly([...hillTop.map(([x, y]) => [x, y + 22]), [1700, 2000], [0, 2000]], 0);
const azure = (lo, hi) => field((x, y, k) => (deep[k] ? 0 : smooth(lo, hi, B[k] - R[k]) * smooth(.34, .48, L[k] + .35 * (B[k] - R[k]))));
const strict = azure(.16, .34);
const loose = blur(azure(.1, .22), .6);
const outer = blur(strict, 16);
const heaven = field((x, y, k) => Math.max(smooth(.42, .58, strict[k]), smooth(.34, .52, loose[k]) * (outer[k] < .45 ? 1 : 0))); // dentro de la copa los huecos se abren un poco; afuera se conservan las ramitas finas
const twigs = [[[366, 93], [385, 120], [412, 147], [425, 175], [446, 194]], [[487, 273], [520, 283], [562, 290], [604, 312]], [[568, 460], [600, 475], [640, 487], [680, 484], [715, 486], [745, 502], [782, 500]], [[740, 558], [760, 580], [785, 600], [800, 612]], [[765, 640], [800, 613], [840, 597], [880, 580], [920, 556], [952, 540]], [[850, 622], [900, 612], [930, 592], [950, 572]], [[950, 572], [958, 600], [956, 621]], [[1076, 561], [1120, 571], [1162, 555]], [[1118, 566], [1121, 592]], [[1076, 561], [1072, 546], [1076, 528]], [[396, 190], [424, 194], [450, 206]], [[392, 32], [424, 38], [462, 30]], [[764, 522], [800, 511], [834, 498]], [[772, 547], [812, 536], [856, 518]], [[1360, 540], [1385, 560], [1397, 590]], [[1405, 530], [1420, 560], [1436, 600], [1448, 625]], [[1470, 560], [1482, 600], [1486, 632]]];
{
    const trail = blank();
    for (const t of twigs.slice(0, 9)) ink(trail, [pts(t)], () => 13);
    const thickness = blur(field((x, y, k) => 1 - heaven[k]), 6);
    for (let k = 0; k < N * N; k++) if (trail[k] > .5 && !deep[k]) heaven[k] = Math.max(heaven[k], 1 - smooth(.3, .45, thickness[k]));
}
{
    const seen = new Uint8Array(N * N);
    const tidy = (dark, least) => {
        seen.fill(0);
        for (let s = 0; s < N * N; s++) {
            if (seen[s] || deep[s] || heaven[s] > .5 === dark) continue;
            const group = [s];
            seen[s] = 1;
            for (let h = 0; h < group.length; h++) {
                const q = group[h];
                const x = q % N;
                for (const n of [x && q - 1, x < N - 1 && q + 1, q - N, q + N]) if (n > 0 && n < N * N && !seen[n] && !deep[n] && heaven[n] > .5 !== dark) {
                    seen[n] = 1;
                    group.push(n);
                }
            }
            if (group.length < least) for (const q of group) heaven[q] = dark ? 1 : 0;
        }
    };
    tidy(true, 40);
    tidy(false, 48);
}
// fuera motas sueltas
const hill = field((x, y, k) => (1 - heaven[k]) * below[k] * (1 - ground[k]));
const tree = field((x, y, k) => (1 - heaven[k]) * (1 - below[k]));
const sea = field((x, y, k) => 0);
const seaPoly = poly([...shore.slice(0, 9), ...tide], 1);
const wetPoly = poly([...shore.slice(0, 9), ...wet], 1);
for (let k = 0; k < N * N; k++) sea[k] = seaPoly[k] * ground[k];
const damp = field((x, y, k) => clamp(wetPoly[k] - seaPoly[k]) * ground[k]);
const sand = field((x, y, k) => ground[k] * (1 - wetPoly[k]));

// ---------- Pinceles propios ----------
const curve = (list, step = 1.5) => {
    // curva suave por los puntos; el tercer número es el ancho
    const p = list.map(([x, y, w = 1]) => [...at(x, y), w * Z]);
    const out = [];
    const q = (i) => p[clamp(i, 0, p.length - 1)];
    for (let i = 0; i + 1 < p.length; i++) {
        const [a, b, c, d] = [q(i - 1), q(i), q(i + 1), q(i + 2)];
        const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
        for (let j = 0; j < n; j++) {
            const t = j / n;
            out.push([0, 1, 2].map((m) => .5 * (2 * b[m] + (c[m] - a[m]) * t + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * t * t + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * t ** 3)));
        }
    }
    out.push(p.at(-1));
    return out;
};
const carve = (list, extra = 0) => {
    const m = blank();
    ink(m, [list], (x, y, i) => list[Math.min(i, list.length - 1)][2] + extra * 2);
    erase(paper, m);
}; // deja papel limpio
const stroke = (list, width, breaks = 0, seed = 1) => ink(paper, [curve(list)], (x, y, i, l) => {
    const e = Math.min(1, (i + 1) / 6, (l.length - i) / 6);
    return (typeof width === 'function' ? width(i / l.length) : width) * e * (breaks ? smooth(breaks - .1, breaks + .1, noise(i / 9, 1, seed)) : 1);
});
// Trazo que puede poner tinta (1) o quitarla (0): así una hoja tapa a la de atrás.
function dab(x0, y0, x1, y1, r0, r1, value) {
    const r = Math.max(r0, r1) + 1;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const q = dx * dx + dy * dy || 1e-6;
    for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - r)); y <= Math.min(N - 1, Math.ceil(Math.max(y0, y1) + r)); y++) for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - r)); x <= Math.min(N - 1, Math.ceil(Math.max(x0, x1) + r)); x++) {
        const t = clamp(((x - x0) * dx + (y - y0) * dy) / q);
        const rr = r0 + (r1 - r0) * t;
        const c = clamp(rr - Math.hypot(x - x0 - dx * t, y - y0 - dy * t) + .5);
        if (c > 0) {
            const k = y * N + x;
            paper[k] += (value - paper[k]) * c;
        }
    }
}
// Hojita: huso de luz con un filo de tinta que la separa de la de atrás.
function leaflet(x, y, a, len, w) {
    const c = Math.cos(a) * len / 2;
    const d = Math.sin(a) * len / 2;
    const bx = -Math.sin(a) * len * .08;
    const by = Math.cos(a) * len * .08;
    for (const [v, g] of [[1, .95], [0, 0]]) {
        dab(x - c, y - d, x + bx, y + by, .25 + g, w / 2 + g, v);
        dab(x + bx, y + by, x + c, y + d, w / 2 + g, .1 + g, v);
    }
}
// Madera: contorno, líneas a lo largo que siguen la veta y sombra cargada abajo.
function wood(list, { seed = 1, lit = .5, hide = 0, start = 1 } = {}) {
    const c = curve(list);
    const lump = (i, side) => 1 + (noise(i / 26, side * 9 + 1, seed) - .5) * .34 + (noise(i / 7, side * 9 + 2, seed) - .5) * .12;
    const n = c.map((p, i) => {
        const a = c[Math.max(0, i - 2)];
        const b = c[Math.min(c.length - 1, i + 2)];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        let nx = -(b[1] - a[1]) / d;
        let ny = (b[0] - a[0]) / d;
        if (ny * .8 - nx * .6 < 0) {
            nx = -nx;
            ny = -ny;
        }
        return [nx, ny];
    });
    const total = c.length;
    const seen = c.map((p, i) => {
        const h = hide ? mix(Math.max(hide, .62), hide - .1, smooth(0, .75, i / total)) : -1;
        return Math.min(hide ? smooth(h - .1, h + .1, noise(i / 24, 4, seed)) : 1, smooth(0, start, i));
    });
    const big = Math.max(...c.map((p) => p[2]));
    const wide = (i) => c[Math.min(i, c.length - 1)][2];
    const at1 = (i) => seen[Math.min(i, total - 1)];
    if (big < 5) {
        ink(paper, [c], (x, y, i, l) => wide(i) * seen[i] * mix(.75, 1.15, noise(i / 7, 2, seed)) * Math.min(1, (i + 2) / 10));
        return;
    }
    const m = blank();
    ink(m, [c], (x, y, i) => (wide(i) * (big > 14 ? 1.08 : 1) + .8) * at1(i));
    erase(paper, m);
    const lanes = Math.max(3, Math.round(big / 2.9));
    for (let a = 0; a <= lanes; a++) {
        const t = a / lanes * 2 - 1;
        const edge = a === 0 || a === lanes;
        const line = c.map((p, i) => {
            const r = p[2] / 2 * t * Math.sqrt(seen[i]) * (big > 14 ? lump(i, t > 0 ? 1 : 0) : 1) + (edge ? 0 : (noise(i / 14, a, seed) - .5) * (big > 14 ? 3 : 1.6));
            return [p[0] + n[i][0] * r, p[1] + n[i][1] * r];
        });
        const shade = smooth(-1.1, .75, t + (.5 - lit) * 1.2);
        ink(paper, [line], (x, y, i) => {
            if (at1(i) < .06) return 0;
            const room = Math.min(1.15, wide(i) / big * 1.25) * mix(.5, 1, at1(i));
            const bark = noise(i / 24, a * 1.7, seed + 2) * .6 + noise(i / 6, a * 3.1, seed + 3) * .4;
            if (edge) return (a ? 2.6 : 1.5) * mix(.8, 1.2, bark) * room;
            return 3.5 * room * clamp(shade * 1.05 + (bark - .5) * (big > 12 ? 1.5 : .5));
        });
    }
}
// Hoja grande: base, punta y ancho. Contorno, nervio y rayitas en la mitad que queda en sombra.
function leaf([bx, by], [tx, ty], w, dark = .3, bend = .12) {
    const [x0, y0] = at(bx, by);
    const [x1, y1] = at(tx, ty);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    let nx = -dy / len;
    let ny = dx / len;
    if (ny < 0) {
        nx = -nx;
        ny = -ny;
    }
    const h = w * Z / 2;
    const point = (t, s) => {
        const b = Math.sin(Math.PI * t) * len * bend;
        const r = h * Math.sin(Math.PI * t ** .72) ** .85 * s;
        return [x0 + dx * t + nx * (r - b), y0 + dy * t + ny * (r - b)];
    };
    const side = (s) => Array.from({ length: 31 }, (_, i) => point(i / 30, s));
    const outlineOf = [...side(-1), ...side(1).reverse()];
    const m = polygon(outlineOf, .5);
    erase(paper, m);
    ink(paper, [side(-1), side(1)], (x, y, i) => mix(1.7, 1.1, i / 30));
    if (w < 9) return;
    ink(paper, [side(0)], (x, y, i) => mix(1.5, .7, i / 30));
    const count = Math.max(3, Math.round(len / 3.6));
    for (const s of [-1, 1]) for (let i = 1; i < count; i++) {
        const t = i / count;
        const d = dark + (s > 0 ? .3 : -.12);
        if (d < .1 && i % 3) continue;
        const line = Array.from({ length: 9 }, (_, j) => point(Math.min(.98, t + j / 8 * .16), s * j / 8 * (d > .45 ? .96 : .8)));
        ink(paper, [line], (x, y, j) => mix(.7, 2.2, clamp(d)) * mix(1, .55, j / 8));
    }
}

// ---------- Cielo ----------
// Se abre en claros y se vuelve papel hacia el horizonte; las rayas se cortan más mientras más bajan.
const open = blur(heaven, 1.8);
const sway = random(3);
for (let row = 0, y0 = 2; y0 < 640; y0 += SKY.pitch * mix(1 - SKY.jitter, 1 + SKY.jitter, sway()), row++) {
    const line = [];
    for (let x = 0; x < N + 3; x += 2) line.push([x, y0 + (noise(x / 170, row, 3) - .5) * 1.1]);
    ink(paper, [line], (x, y) => {
        const k = cell(Math.min(N - 1, x), y);
        if (open[k] < .72) return 0;
        const down = clamp(y / 540);
        const band = noise(x / 420 + 3, y / 62, 8);
        const d = mix(.98, .32, down ** 1.05) + (band - .5) * mix(.7, .6, down);
        const cut = noise(x / 90 + row * 7.3, row * 3.1, 3) * .7 + noise(x / 17, row * 5.7, 4) * .3;
        return SKY.thin * 1.4 * smooth(cut * .95 - .06, cut * .95 + .12, d) * mix(.62, 1.12, clamp(d)) * mix(.85, 1.1, noise(x / 70, row, 5));
    }, { gone: SKY.gone });
}

// ---------- Copa del árbol y cerro ----------
const g = field((x, y, k) => .35 * L[k] + .65 * G[k]);
const stem = [[1590, 46, 3], [1562, 98, 3], [1536, 135, 3], [1520, 165, 3.4], [1507, 215, 3.4], [1499, 255, 3.2], [1491, 300, 3.2], [1487, 350, 3], [1482, 400, 3], [1477, 425, 2.6], [1469, 452, 2.6], [1458, 485, 2.4], [1449, 511, 2]];
const near = blank();
ink(near, [curve(stem)], () => 46);
const behind = blur(near, 9); // fondo oscuro detrás del bejuco
// Cerro: lomas con luz arriba y sombra al pie; más claro hacia la izquierda, que es lo más lejano.
const crestY = field((x) => {
    const X0 = x / Z + crop.left;
    const i = Math.max(1, hillTop.findIndex((p) => p[0] >= X0));
    const [a, b] = [hillTop[i - 1], hillTop[i]];
    return at(0, mix(a[1], b[1], (X0 - a[0]) / (b[0] - a[0])))[1];
});
const knolls = stretch(blurIn(g, hill, 13), hill, .04, .96);
const bush = stretch(blurIn(g, hill, 1.2), hill, .03, .97);
// Copas redondas, de la cresta a la orilla: cada una con luz arriba y sombra abajo; la de adelante tapa a la de atrás.
const domes = blank();
{
    const rnd = random(97);
    const list = [];
    for (let i = 0; i < 1500; i++) {
        const x = rnd() * N;
        const y = 500 + rnd() * 225;
        const size = mix(13, 24, smooth(0, 1200, x)) * mix(.75, 1.3, rnd());
        if (y > crestY[cell(x, 0)] + size * .4 && !list.some(([a, b, c]) => Math.hypot(x - a, (y - b) * 1.5) < (size + c) * .56)) list.push([x, y, size]);
    }
    for (const [x, y, size] of list.sort((a, b) => a[1] - b[1])) for (let j = Math.floor(y - size); j < y + size; j++) for (let i = Math.max(0, Math.floor(x - size * 1.2)); i < Math.min(N, x + size * 1.2); i++) {
        const u = (i - x) / size;
        const v = (j - y) / (size * .8);
        if (j < N && Math.hypot(u, v) + (noise(i / 5, j / 5, 98) - .5) * .4 < 1) domes[cell(i, j)] = clamp(.55 - v * .55 - u * .12);
    }
}
const slope = field((x, y, k) => bush[k] * .2 + domes[k] * .5 + smooth(.2, .72, knolls[k]) * .85 + .32 * (1 - smooth(4, 40, y - crestY[k])) - .3 * smooth(.5, 1, (y - crestY[k]) / (at(0, 772)[1] - crestY[k])));
const farHill = foliage(slope, hill, { seed: 91, size: 4.8, fat: 1.6, step: 2.8, crown: 8, light: 1.06, twig: 1.4 });
const nearHill = foliage(slope, hill, { seed: 92, size: 6, fat: 1.8, step: 3.1, crown: 8, light: .72, twig: 1.4 });
over(paper, clean(field((x, y, k) => (noise(x / 9, y / 9, 77) > smooth(250, 1050, x) * 1.02 - .01 ? farHill[k] : nearHill[k])), 22));
const [tx, ty] = at(276, 748);
over(paper, field((x, y, k) => hill[k] * (1 - smooth(.8, .95, Math.hypot((x - tx) / 42, (y - ty) / 30) + (noise(x / 5, y / 5, 3) - .5) * .7)))); // sombra detrás de la torre del barco
{
    const edge = blur(field((x, y, k) => (below[k] ? 1 : 0) * (1 - heaven[k])), .8);
    const m = field((x, y, k) => (deep[k] || x > at(1290, 0)[0] ? 0 : 1));
    drawContours(paper, edge, .5, { thick: 1.3, breaks: .1, smoothing: 2, mask: m });
}
// Árbol: tinta con la silueta de la foto y encima hojas claras, más grandes y juntas donde da el sol.
const crownFine = blurIn(g, tree, 3);
const crownWide = blurIn(g, tree, 13);
const crownAll = blurIn(g, tree, 90);
const leafTone = field((x, y, k) => (tree[k] > .02 ? .5 + (crownFine[k] - crownWide[k]) * 3.2 + (crownWide[k] - crownAll[k]) * 6.2 + .12 : 0));
const treeSoft = blur(tree, .75);
over(paper, field((x, y, k) => smooth(.32, .62, treeSoft[k])));
const rim = blur(tree, 3.2);
{
    const rnd = random(55);
    for (let y = 0; y < 620; y += 5) for (let x = 0; x < N; x += 5) {
        const px = x + rnd() * 5;
        const py = y + rnd() * 5;
        const u = rnd();
        const v = rnd();
        const k = cell(clamp(px, 0, N - 1), py);
        if (rim[k] < .4 || rim[k] > .72 || u > .5 || deep[k]) continue;
        const a = Math.PI * (.3 + v * .55);
        const len = 7 + u * 9;
        const c = Math.cos(a) * len / 2;
        const d = Math.sin(a) * len / 2;
        dab(px - c, py - d, px, py, .3, 1.5, 1);
        dab(px, py, px + c, py + d, 1.5, .2, 1);
    }
}
// la orilla se deshace en hojas
twigs.forEach((t, i) => stroke(t, (u) => mix(1.3, 2.3, u), 0, i));
const fringe = [];
{
    const rnd = random(33);
    for (let i = 0; i < 26; i++) {
        const [px, py] = at(752 - rnd() * 15 + (i % 3) * 3, 158 + rnd() * 84);
        fringe.push([px, py, Math.PI * (.55 + rnd() * .5), 9 + rnd() * 6, 2.2 + rnd()]);
    }
}
// rompe un borde que en la foto es demasiado recto
const small = blurIn(g, tree, .7);
const around = blurIn(g, tree, 4.5);
const spread = blurIn(field((x, y, k) => (small[k] - around[k]) ** 2), tree, 24);
const spark = field((x, y, k) => (small[k] - around[k]) / (Math.sqrt(spread[k]) + .012));
const way = flow(g, 1.7, .8).angle;
{
    const rnd = random(77);
    const list = [];
    const step = 3.6;
    for (let y = 0; y < 620; y += step) for (let x = 0; x < N; x += step) list.push([x + rnd() * step, y + rnd() * step, rnd(), rnd(), rnd()]);
    const score = list.map(([x, y, u]) => (x < N ? spark[cell(x, y)] : -9) + u * .5);
    const order = list.map((_, i) => i).sort((a, b) => score[a] - score[b]);
    for (const i of order) {
        const [x, y, u, v, w] = list[i];
        if (x >= N) continue;
        const k = cell(x, y);
        if (tree[k] < .6) continue;
        const light = clamp(leafTone[k] - behind[k] * .45, -.3, 1);
        if (spark[k] < mix(1.5, -.35, clamp(light)) + u * .25) continue;
        const a = way[k] + (v - .5) * .5;
        const len = mix(5.5, 10.5, w) * mix(.8, 1.15, clamp(light));
        leaflet(x, y, a, len, mix(1.5, 2.9, clamp(light * .8 + u * .25)));
    }
}
for (const f of fringe) leaflet(...f);

// ---------- Mar ----------
// Rayas que se cortan sobre el agua, más ralas hacia la orilla, donde el fondo es claro.
const inner = blur(sea, 12);
const seaTone = stretch(blurIn(L, sea, 2), sea, .05, .95);
dashes(paper, sea, field((x, y, k) => mix(.68, .46, smooth(690, 850, y)) + (.5 - seaTone[k]) * .3 + (noise(x / 170, y / 13, 41) - .5) * .7 - .5 * (1 - smooth(.5, .95, inner[k])) * smooth(715, 740, y) - .2 * smooth(620, 860, x) - .6 * smooth(880, 930, x)), { pitch: 4.6, thick: 1.8, wave: 1.3, dash: 44 });
// Rayas finas que siguen un campo de direcciones y se cortan; el tono decide cuántas quedan.
const scratch = (way, tone, { pitch, thick, dash, seed, least = 20 }) => ink(paper, lines(way, { pitch, inside: (x, y) => tone[cell(x, y)] > .02, seed, least }), (x, y, i, l) => {
    const id = (l[0][0] * 1.7 + l[0][1] * 3.1) / 5;
    const c = noise(i * 1.5 / dash, id, seed) * .75 + noise(i * 6 / dash, id, seed + 1) * .25;
    const d = tone[cell(x, y)];
    return thick * smooth(c - .05, c + .16, d) * mix(.75, 1.1, d) * Math.min(1, i / 9, (l.length - i) / 9);
});
// Arena mojada: pocas líneas largas a lo largo de la orilla. Espuma en papel, con su línea.
const wetWay = field((x, y) => {
    const [vx, vy] = at(1330, 780);
    return Math.atan2(y - vy, x - vx);
});
scratch(wetWay, field((x, y, k) => (damp[k] > .5 && x < 870 ? .52 : 0)), { pitch: 5.4, thick: 1.5, dash: 130, seed: 7 });
const foam = tide.slice(3, 13).map(([x, y], i) => [x, y - 1, 2 + i * .55]);
carve(curve(foam));
stroke(foam.map(([x, y, w]) => [x, y + w * .5]), 1.6, .3, 5);
stroke(foam.map(([x, y, w]) => [x, y - w * .75]), 1.1, .45, 6);

// ---------- Arena ----------
const sandWay = field((x, y) => mix(-.24, .05, smooth(-150, 900, x) - .11 * smooth(900, 1200, x)) + (noise(x / 210, y / 70, 12) - .5) * mix(.34, .3, smooth(850, 1100, x))); // la arena baja hacia el agua y ondula
// Sombra del árbol: rayitas finas con óvalos de luz entre las hojas; la orilla se deshace.
const [px, py] = at(1090, 800);
const shadeRaw = blurIn(L, sand, 3);
const holes = blank();
{
    const rnd = random(47);
    for (let i = 0; i < 260; i++) {
        const x = px + rnd() * (N - px);
        const y = py + rnd() * 400;
        const a = -.12 + (rnd() - .5) * .7;
        const l = mix(9, 24, rnd());
        const w = mix(3, 7, rnd());
        segment(holes, x - Math.cos(a) * l, y - Math.sin(a) * l, x, y, .4, w);
        segment(holes, x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, w, .4);
    }
}
const shadow = field((x, y, k) => sand[k] * (y > 745 || x > 1060 ? 1 : 0) * (1 - smooth(.5, .74, shadeRaw[k])) * smooth(px, px + 120, x + (noise(x / 26, y / 9, 48) - .5) * 90) * (1 - smooth(1040, 1130, y)) * (1 - holes[k]));
{
    const veil = blur(shadow, 2.6);
    ink(paper, lines(sandWay, { pitch: 3.8, inside: (x, y) => veil[cell(x, y)] > .12, seed: 9, least: 14 }), (x, y, i, l) => {
        const id = (l[0][0] + l[0][1] * 3) / 5;
        return 2.1 * smooth(.2, .75, at2(veil, x + (noise(id, 1, 9) - .5) * 22, y)) * mix(.75, 1.1, noise(x / 30, y / 6, 49)) * Math.min(1, i / 8, (l.length - i) / 8);
    });
}
// Ondas largas y finas que siguen la caída de la playa.
scratch(sandWay, field((x, y, k) => (sand[k] > .5 && shadow[k] < .1 && (y > 745 || x < 800) ? .4 + (noise(x / 240, y / 40, 14) - .5) * .6 : 0)), { pitch: 8, thick: 1.4, dash: 90, seed: 19, least: 40 });
const blurIn1 = blurIn(L, sand, 4);
const blurIn0 = blurIn(L, sand, 26);
// Pocas huellas, donde la foto tiene los hoyos más marcados: tres rayitas de sombra, cada una más corta.
{
    const pit = field((x, y, k) => (sand[k] > .9 && shadow[k] < .05 && x > 560 ? blurIn0[k] - blurIn1[k] : 0));
    const taken = [];
    const spots = [];
    for (let y = 850; y < N - 20; y += 6) for (let x = 20; x < N - 20; x += 6) spots.push([pit[cell(x, y)], x, y]);
    spots.sort((a, b) => b[0] - a[0]);
    for (const [v, x, y] of spots) {
        if (taken.length > 16 || v < .02) break;
        const near = smooth(840, 1280, y);
        if (taken.some(([a, b, r]) => Math.hypot(x - a, (y - b) * 1.7) < r + mix(30, 74, near))) continue;
        taken.push([x, y, 0]);
        const w = mix(8, 19, near);
        const t = sandWay[cell(x, y)];
        for (let n = 0; n < 3; n++) {
            const half = w * mix(.6, 1.25, noise(x / 3, y / 3 + n * 5, 71)) * (1 - n * .2);
            const l = [];
            for (let i = 0; i <= 14; i++) {
                const u = (i / 7 - 1) * half + (noise(x / 3, n * 5, 72) - .5) * w;
                const o = n * mix(2.4, 4, near) - (1 - (i / 7 - 1) ** 2) * w * .04;
                l.push([x + u * Math.cos(t) - o * Math.sin(t), y + u * Math.sin(t) + o * Math.cos(t)]);
            }
            ink(paper, [l], (x, y, i) => mix(1.3, 2, near) * (1 - n * .18) * Math.sin(Math.PI * (i + .5) / 15));
        }
    }
}

// ---------- Ramas y troncos ----------
const limbs = [ [[[1190, 385, 5], [1230, 420, 8], [1262, 465, 11], [1292, 530, 13], [1316, 556, 13]], { hide: .3 }], [[[1385, 398, 6], [1373, 424, 8], [1352, 468, 10], [1334, 510, 13], [1350, 545, 16], [1372, 582, 19], [1398, 612, 20]], { lit: .6, start: 14 }], [[[780, 503, 2.5], [830, 488, 4], [900, 485, 5], [980, 483, 6.5], [1060, 487, 8], [1140, 490, 10], [1200, 502, 12], [1238, 524, 13]], { hide: .3 }], [[[940, 516, 3], [1000, 519, 5], [1060, 522, 6], [1130, 527, 8], [1180, 541, 9], [1240, 560, 10], [1300, 574, 10], [1350, 581, 12]], { hide: .22 }], [[[1360, 482, 4], [1420, 488, 6], [1480, 505, 8], [1540, 522, 9], [1600, 535, 10]], { hide: .3 }], [[[1436, -5, 11], [1448, 60, 12], [1478, 110, 13], [1500, 146, 13], [1545, 192, 13], [1580, 216, 14], [1596, 262, 14], [1612, 320, 14]], { hide: .22 }], [[[1172, 0, 5], [1146, 50, 5], [1131, 100, 5], [1119, 142, 4]], {}], [[[870, 96, 3], [905, 150, 4.5], [960, 175, 5], [1012, 192, 4], [1100, 186, 3]], { hide: .3 }], [[[1345, 702, 9], [1375, 720, 10], [1410, 730, 11], [1450, 739, 10], [1492, 750, 8]], {}], [[[1205, 436, 9], [1216, 470, 13], [1230, 540, 16], [1258, 588, 21], [1280, 612, 22], [1300, 641, 23], [1315, 666, 24], [1330, 695, 24], [1343, 726, 24], [1347, 764, 26], [1366, 786, 28], [1398, 794, 29], [1436, 786, 31], [1484, 766, 32], [1536, 754, 36], [1590, 748, 42], [1650, 742, 48]], { start: 40 }], [[[1246, 500, 9], [1290, 541, 15], [1335, 568, 20], [1385, 602, 25], [1440, 641, 28], [1500, 680, 32], [1550, 713, 36], [1610, 745, 40]], { lit: .62, start: 50 }], ];
limbs.forEach(([l, o], i) => wood(l, { seed: 20 + i, ...o }));

// ---------- Bejuco ----------
for (const l of [[[1583, 111], [1578, 157], 38, .35], [[1585, 62], [1537, 98], 28, .2], [[1587, 58], [1579, 92], 22, .1], [[1510, 160], [1463, 199], 36, .6], [[1520, 160], [1516, 129], 22, .6], [[1520, 204], [1506, 246], 22, .5], [[1510, 245], [1554, 234], 20, .6], [[1512, 256], [1540, 238], 8]]) leaf(...l);
{
    const c = curve(stem);
    carve(c, .9);
    for (const s of [-1, 1]) ink(paper, [c.map((p) => [p[0] + s * p[2] / 2, p[1]])], () => 1.1);
}
for (const l of [[[1510, 158], [1495, 207], 30, .05], [[1506, 257], [1487, 285], 22, .3], [[1510, 262], [1543, 291], 32, .05], [[1494, 301], [1537, 293], 7], [[1492, 297], [1478, 329], 17, .2], [[1490, 353], [1521, 326], 19, .25], [[1494, 356], [1526, 374], 21, .05], [[1490, 356], [1474, 378], 16, .3], [[1483, 401], [1513, 390], 8], [[1478, 409], [1449, 430], 12, .1], [[1473, 440], [1498, 420], 17, .25], [[1471, 440], [1451, 452], 17, .3], [[1475, 441], [1500, 453], 18, .05], [[1475, 461], [1456, 484], 10, .1], [[1458, 486], [1449, 512], 28, .1], [[1450, 509], [1431, 512], 9, .1], [[1450, 509], [1474, 519], 11, .1]]) leaf(...l);

// ---------- Botes y gente ----------
const clear = (list, soft = .4) => erase(paper, poly(list, soft));
const solid = (list) => over(paper, poly(list, .4));
const line = (list, w = 1.2) => ink(paper, [pts(list)], () => w);
const white = (list, w = 1.8) => {
    const m = blank();
    ink(m, [pts(list)], () => w);
    erase(paper, m);
};
const shut = (list, w) => line([...list, list[0]], w);
// Bote grande de atrás: casco blanco, cabina y torre de pesca en claro contra el cerro.
const back = [[229, 784], [262, 781], [340, 781], [354, 783], [344, 791], [334, 795], [229, 795]];
clear([[227, 782], [262, 778], [276, 768], [350, 770], [357, 782], [336, 798], [227, 798]]);
for (const l of [[[261, 780], [267, 755], [265, 741]], [[272, 779], [271, 754], [269, 736]], [[277, 778], [278, 754], [274, 740]], [[285, 768], [282, 754], [277, 744]], [[263, 752], [286, 753]], [[262, 764], [303, 765]], [[280, 758], [302, 761]], [[289, 728], [289, 768]]]) white(l, 2);
shut(back, 1.2);
solid([[246, 790], [334, 789], [332, 795], [246, 795]]);
shut([[312, 771], [350, 773], [343, 781], [312, 781]], 1);
solid([[318, 774], [342, 775], [339, 779], [318, 779]]);
line([[276, 768], [312, 768], [352, 772]], 1.2);
// Bote de adelante.
const front = [[246, 802], [285, 801], [320, 798], [360, 794], [391, 790], [386, 796], [374, 812], [340, 813], [252, 814], [247, 809]];
clear(front);
clear([[272, 771], [320, 769], [320, 775], [314, 801], [284, 803], [280, 776], [272, 776]]);
shut(front, 1.4);
for (let i = 0; i < 4; i++) line([[250 + i, 806.5 + i * 2], [300, 805.5 + i * 2.2], [340, 803 + i * 2.6], [384 - i * 3, 797 + i * 3.8]], i === 3 ? 1.6 : 1.1);
line([[252, 814], [340, 813.5], [374, 812]], 2.4);
shut([[272, 771], [320, 769], [320, 773], [272, 775]], 1.2);
line([[281, 775], [287, 801]], 1.5);
line([[305, 773], [314, 799]], 1.7);
shut([[287, 790], [300, 789], [301, 801], [287, 801]], 1.1);
solid([[301, 788], [309, 787], [313, 799], [302, 800]]);
solid([[232, 796], [243, 794], [247, 798], [247, 808], [243, 815], [232, 817], [229, 805]]);
solid([[344, 787], [347, 781], [351, 782], [352, 789], [356, 797], [345, 798], [342, 793]]);
line([[350, 787], [358, 781]], 1.6);
// Reflejo.
for (const [x, y, w] of [[236, 819, 20], [262, 821, 60], [300, 818, 70], [270, 826, 44], [330, 822, 34], [290, 831, 26]]) line([[x, y], [x + w, y + .4]], 1.3);
// Bote de la orilla: solo el casco.
const blue = [[1070, 819], [1086, 823], [1112, 825], [1151, 822], [1151, 831], [1112, 834], [1074, 835]];
clear(blue);
shut(blue, 1.4);
line([[1072.5, 824], [1112, 829], [1151, 826]], 1.1);
line([[1074, 835], [1112, 834], [1151, 831]], 2.8);
// Gente: siluetas de tinta, sin halo.
const person = (x, top, foot, w, step = .5) => {
    const h = foot - top;
    const part = (a, b, r0, r1) => {
        const [p, q] = pts([a, b]);
        segment(paper, ...p, ...q, r0 * Z, r1 * Z);
    };
    const hip = top + h * .52;
    part([x, top + h * .08], [x, top + h * .1], h * .08, h * .08);
    part([x, top + h * .25], [x, hip], w * .5, w * .36);
    part([x - w * .5, top + h * .24], [x - w * .72, top + h * .54], .9, .6);
    part([x + w * .5, top + h * .24], [x + w * .66, top + h * .5], .9, .6);
    part([x - w * .16, hip], [x - w * step * .5, foot], 1.4, .8);
    part([x + w * .16, hip], [x + w * step * .7, foot - 1], 1.4, .8);
};
for (const p of [[1158, 804, 832, 5, .3], [1168, 801, 831, 5.4, .5], [1222, 791, 824, 5.6, .4], [1250, 793, 822, 5.8, .8], [1268, 797, 816, 3.8, .5]]) person(...p);

export default paper;
