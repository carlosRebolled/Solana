// Partes comunes de un grabado: máscaras, tono, cielo, nubes, follaje, contornos.
import { SKY, N, field, clamp, smooth, mix, noise, blur, blurIn, guided, flow, pen, lines, ink, blank, percentile, random, segment, contours } from './nucleo.mjs';
// Zona definida por un polígono (en 0…N) con borde suave; `along` la ajusta a los bordes de verdad de la foto.
export function polygon(points, soft = 1.2) {
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++) {
        const xs = [];
        for (let i = 0; i < points.length; i++) {
            const [x0, y0] = points[i];
            const [x1, y1] = points[(i + 1) % points.length];
            if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) xs.push(x0 + (y - y0) / (y1 - y0) * (x1 - x0));
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.max(0, Math.ceil(xs[i])); x <= Math.min(N - 1, xs[i + 1]); x++) out[y * N + x] = 1;
    }
    return soft ? blur(out, soft) : out;
}
export const snap = (mask, guide, r = 14, eps = 4e-4) => {
    const g = guided(mask, guide, r, eps);
    return field((x, y, k) => smooth(.35, .65, g[k]));
};
export const scale = (crop) => (x, y) => [(x - crop.left) * N / crop.side, (y - crop.top) * N / crop.side];
// Contraste local parejo: cada zona usa todo el rango de la foto. `amount` 0 deja la foto como está.
export function local(L, r, amount = 1, floor = .05, mask) {
    const mean = mask ? (F, s) => blurIn(F, mask, s) : blur;
    const m = mean(L, r);
    const v = mean(field((x, y, k) => (L[k] - m[k]) ** 2), r);
    return field((x, y, k) => clamp(mix(L[k], .5 + (L[k] - m[k]) / (Math.sqrt(v[k]) + floor) * .21, amount)));
}
export function stretch(F, mask, lo = .02, hi = .98) {
    const [a, b] = percentile(F, [lo, hi], mask);
    return field((x, y, k) => clamp((F[k] - a) / (b - a)));
}

// Cielo: rayitas horizontales finas que se cortan, más juntas y gruesas donde `dark` es mayor.
export function sky(paper, mask, dark, { thick = 1.5, seed = 3, calm = .5 } = {}) {
    const { pitch, jitter } = SKY;
    thick *= SKY.thin;
    const rnd = random(seed);
    for (let row = 0, y = pitch / 2; y < N; y += pitch * mix(1 - jitter, 1 + jitter, rnd()), row++) {
        const line = [];
        for (let x = 0; x < N; x += 2) line.push([x, y + (noise(x / 160, row, seed) - .5) * 1.1]);
        ink(paper, [line], (x, yy) => {
            const k = (yy | 0) * N + Math.min(N - 1, x | 0);
            const m = mask[k];
            if (m < .5) return 0;
            const d = dark[k];
            const cut = noise(x / 46 + row * 7.3, row * 3.1, seed) * .65 + noise(x / 11, row * 5.7, seed + 1) * .35;
            const live = smooth(cut * calm - .1, cut * calm + .12, d);
            return thick * live * mix(.62, 1.15, d) * mix(.8, 1.1, noise(x / 70, row, seed + 2));
        }, { gone: SKY.gone });
    }
}
// Follaje: manchas de tinta con hojas claras encima.
export function leaves(L, mask, { thin = 1.15, sharpness = 16, body = 9, gain = 1, cut = .5, soft = .16, length = 1.2, contrast = .75 } = {}) {
    const T = local(L, body * 4, contrast);
    const { angle } = flow(T, 2.2);
    const X = pen(T, angle, { thin, sharpness, length });
    const mass = blur(T, body);
    return field((x, y, k) => (mask[k] > .02 ? (1 - smooth(cut - soft, cut + soft, X[k] * gain + (mass[k] - .5) * .55)) * smooth(.2, .7, mask[k]) : 0));
}
// Contornos: líneas de pluma con el grosor que da la fuerza del borde.
export function outline(L, mask, { thin = 1.3, length = 7, tau = .985, from = .001, to = .012, sigma = 3.2, pre = 1 } = {}) {
    const { angle } = flow(L, sigma, pre);
    const D = pen(L, angle, { thin, tau, length });
    return field((x, y, k) => {
        const bias = (1 - tau) * L[k];
        return smooth(from, to, bias - D[k]) * mask[k];
    });
}
export const over = (paper, layer, strength = 1) => {
    for (let k = 0; k < paper.length; k++) {
        const v = layer[k] * strength;
        if (v > paper[k]) paper[k] = v;
    }
    return paper;
};
export const erase = (paper, layer) => {
    for (let k = 0; k < paper.length; k++) paper[k] *= 1 - clamp(layer[k]);
    return paper;
};
// Follaje a pluma, segunda forma: el detalle se compara con lo que lo rodea a varias distancias (hojas de tamaños distintos, no una trama),
// y la copa entera decide cuánta luz recibe: arriba claras, abajo tinta.
export function canopy(L, mask, { fine = .8, leaf = 4.5, crown = 15, punch = 2.6, light = .5, depth = 1.15, reach = 90, soft = .1, grit = .06 } = {}) {
    const a = blurIn(L, mask, fine);
    const b = blurIn(L, mask, leaf);
    const c = blurIn(L, mask, crown);
    const m = blurIn(L, mask, reach);
    const v = blurIn(field((x, y, k) => (c[k] - m[k]) ** 2), mask, reach);
    const e = blurIn(field((x, y, k) => (a[k] - b[k]) ** 2), mask, crown * 1.6);
    return field((x, y, k) => {
        if (mask[k] < .02) return 0;
        const mass = clamp(.5 + (c[k] - m[k]) / (Math.sqrt(v[k]) * 2.6 + .02) * .5 * depth);
        const detail = (a[k] - b[k]) / (Math.sqrt(e[k]) * 2.2 + .012);
        const value = mass * .62 + detail * punch * .16 + (light - .5) + (noise(x / 2.3, y / 2.3, 9) - .5) * grit;
        return (1 - smooth(.42 - soft, .42 + soft, value)) * smooth(.2, .75, mask[k]);
    });
}
// `edge` = [mínimo, máximo] de cambio de tono: la línea aparece solo donde de verdad hay una orilla.
export function drawContours(paper, F, level, { thick = 1.7, mask, least = 40, breaks = .28, smoothing = 4, seed = 11, edge } = {}) {
    const slope = edge && blur(field((x, y, k) => (x && y && x < N - 1 && y < N - 1 ? Math.hypot(F[k + 1] - F[k - 1], F[k + N] - F[k - N]) : 0)), 2);
    for (const line of contours(F, level, { least, smoothing })) ink(paper, [line], (x, y, i, l) => {
        const n = noise(i / 34, l.length % 97, seed);
        const m = mask ? mask[(y | 0) * N + (x | 0)] : 1;
        const s = slope ? smooth(edge[0], edge[1], slope[(y | 0) * N + (x | 0)]) : 1;
        return m < .4 ? 0 : thick * s * smooth(breaks - .1, breaks + .14, n) * mix(.65, 1.15, noise(i / 13, 3, seed + 1)) * Math.min(1, i / 8, (l.length - i) / 8);
    });
    return paper;
}

const cell = (x, y) => (y | 0) * N + (x | 0);
export const within = (mask, level = .5) => (x, y) => mask[cell(x, y)] > level;
// Trazos paralelos que siguen `way` (campo de ángulos) y engordan con la oscuridad `dark` (0…1). En la sombra, desde `crossAt`,
// se cruza otra familia; desde `solidAt` queda tinta llena. Es el dibujo de laderas, rocas, madera, techos y agua.
export function hatch(paper, mask, way, dark, { pitch = 5, thick = 3.3, from = .04, power = .95, wobble = .3, crossAt = .56, crossThick = 2.3, crossTurn = 1.15, solidAt = 2, seed = 5, taper = 5, least = 8 } = {}) {
    const on = within(mask);
    ink(paper, lines(way, { pitch, inside: on, seed, least }), (x, y, i, l) => thick * smooth(from, 1, dark[cell(x, y)]) ** power * mix(1 - wobble * .75, 1 + wobble * .5, noise(x / 9, y / 9, seed)) * Math.min(1, i / taper, (l.length - i) / taper));
    if (crossThick) ink(paper, lines(field((x, y, k) => way[k] + crossTurn), { pitch, inside: on, seed: seed + 1, least }), (x, y) => crossThick * smooth(crossAt, 1, dark[cell(x, y)]));
    if (solidAt < 1) over(paper, field((x, y, k) => smooth(solidAt - .05, solidAt + .05, dark[k]) * mask[k]));
    return paper;
}
// Punteado: puntos sueltos, más juntos donde `dark` es mayor. Sirve para arena, espuma y nubes.
export function stipple(paper, mask, dark, { step = 7, dot = 1.1, seed = 21, most = .9 } = {}) {
    const rnd = random(seed);
    for (let y = 0; y < N; y += step) for (let x = 0; x < N; x += step) {
        const px = x + rnd() * step;
        const py = y + rnd() * step;
        const r = rnd();
        if (px >= N || py >= N) continue;
        const k = cell(px, py);
        if (mask[k] > .5 && r < dark[k] * most) segment(paper, px, py, px + rnd() * 1.4, py + rnd() * .5, dot * mix(.7, 1.2, rnd()), dot * .8);
    }
    return paper;
}
// Rayitas horizontales sueltas (agua quieta, arena, camino). `wave` las ondula; `dash` es el largo medio.
export function dashes(paper, mask, dark, { pitch = 6, thick = 1.6, dash = 46, wave = 0, seed = 31, calm = 1, slope = 0 } = {}) {
    const rnd = random(seed);
    for (let row = 0, y = -Math.abs(slope) * N; y < N + Math.abs(slope) * N; y += pitch * mix(.84, 1.16, rnd()), row++) {
        const line = [];
        for (let x = 0; x < N; x += 2) line.push([x, y + slope * x + wave * (noise(x / 38, row * .35, seed) - .5) * 2 + (noise(x / 160, row, seed) - .5) * 1.2]);
        ink(paper, [line], (x, yy) => {
            if (yy < 0 || yy >= N) return 0;
            const k = cell(Math.min(N - 1, x), yy);
            if (mask[k] < .5) return 0;
            const cut = noise(x / dash + row * 7.3, row * 3.1, seed) * .7 + noise(x / (dash / 4), row * 5.7, seed + 1) * .3;
            return thick * smooth(cut * calm - .12, cut * calm + .12, dark[k]) * mix(.7, 1.2, dark[k]);
        });
    }
    return paper;
}
// Orilla de hojas: la línea que separa un bosque del cielo o de una ladera deja de ser lisa y toma la forma de las ramas de la foto.
export function leafy(mask, L, { reach = 9, pull = 1, dark = true } = {}) {
    const soft = blur(mask, reach);
    const m = blur(L, reach * 1.5);
    const a = blur(L, .9);
    return field((x, y, k) => smooth(.42, .58, soft[k] + (dark ? m[k] - a[k] : a[k] - m[k]) * pull * 4 * soft[k] * (1 - soft[k])));
}
// Dibujo directo de lo pequeño (personas, botes, piedras, ramas): blanco y tinta según la foto, con las orillas limpias.
export function detail(L, mask, { thin = .9, wide = 6, punch = 2.2, cut = .5, soft = .1, reach = 40 } = {}) {
    const m = blurIn(L, mask, reach);
    const v = blurIn(field((x, y, k) => (L[k] - m[k]) ** 2), mask, reach);
    const a = blur(L, thin);
    const b = blur(L, wide);
    return field((x, y, k) => {
        const s = Math.sqrt(v[k]) + .03;
        const value = .5 + (b[k] - m[k]) / s * .22 + (a[k] - b[k]) / s * .22 * punch;
        return (1 - smooth(cut - soft, cut + soft, value)) * smooth(.3, .7, mask[k]);
    });
}
// Quita las manchas de menos de `least` píxeles.
export function clean(F, least, level = .5) {
    const out = Float32Array.from(F);
    const seen = new Uint8Array(N * N);
    const stack = [];
    for (let s = 0; s < N * N; s++) {
        if (seen[s] || F[s] <= level) continue;
        const all = [s];
        seen[s] = 1;
        stack.push(s);
        while (stack.length) {
            const k = stack.pop();
            const x = k % N;
            for (const q of [x && k - 1, x < N - 1 && k + 1, k - N, k + N]) if (q > 0 && q < N * N && !seen[q] && F[q] > level) {
                seen[q] = 1;
                stack.push(q);
                all.push(q);
            }
        }
        if (all.length < least) for (const k of all) {
            out[k] = 0;
            const x = k % N;
            for (const q of [x && k - 1, x < N - 1 && k + 1, k - N, k + N]) if (q > 0 && q < N * N && F[q] <= level) out[q] = 0;
        }
    }
    return out;
}
export const at2 = (F, x, y) => F[cell(clamp(x, 0, N - 1), clamp(y, 0, N - 1))];
// Follaje, igual en todas las láminas: tinta con hojitas claras abiertas una por una donde la foto tiene luz; caen hacia afuera de cada copa.
// `size` y `fat` son el largo y el ancho de la hoja; `step`, la separación; `crown`, el tamaño de la copa; `light`, cuánta luz.
export function foliage(F, mask, { seed, size = 8, fat = 2.3, step = 3.4, crown = 12, light = .5, twig = 1.15 }) {
    const a = blurIn(F, mask, .9);
    const b = blurIn(F, mask, 6);
    const c = blurIn(F, mask, crown);
    const m = blurIn(F, mask, 95);
    const v = blurIn(field((x, y, k) => (c[k] - m[k]) ** 2), mask, 95);
    const e = blurIn(field((x, y, k) => (a[k] - b[k]) ** 2), mask, 24);
    const mass = field((x, y, k) => clamp(light + (c[k] - m[k]) / (Math.sqrt(v[k]) * 3.2 + .02)));
    const lit = field((x, y, k) => (a[k] - b[k]) / (Math.sqrt(e[k]) * 2 + .01));
    const { angle, coherence } = flow(F, 2, .8);
    const hang = blurIn(F, mask, crown * .8);
    const open = blank();
    const rnd = random(seed);
    for (let y = 0; y < N; y += step) for (let x = 0; x < N; x += step) {
        const px = x + rnd() * step;
        const py = y + rnd() * step;
        const r = rnd();
        const r2 = rnd();
        const r3 = rnd();
        if (px >= N - 1 || py >= N - 1) continue;
        const k = cell(px, py);
        if (mask[k] < .5) continue;
        const want = mass[k] * 1.1 + lit[k] * .6 - .42;
        if (r > smooth(0, .8, want)) continue;
        const l = size * mix(.4, 1.15, r2) * mix(.7, 1.1, mass[k]);
        const w = fat * mix(.55, 1.1, r3) * mix(.7, 1.1, mass[k]) / 2;
        // Las hojas caen hacia afuera de cada copa, como penachos; donde hay una rama clara, siguen la rama.
        const gx = at2(hang, px + 5, py) - at2(hang, px - 5, py);
        const gy = at2(hang, px, py + 5) - at2(hang, px, py - 5);
        let t = coherence[k] > .5 ? angle[k] : Math.atan2(Math.abs(gy) + .012, gx * Math.sign(gy || 1) * 1.2 || .001);
        t += (r2 - .5) * .8 + (r3 - .5) * .4;
        const dx = Math.cos(t) * l / 2;
        const dy = Math.sin(t) * l / 2;
        const bend = (r - .5) * l * .3;
        segment(open, px - dx, py - dy, px + bend * .3, py + bend, w * .25, w);
        segment(open, px + bend * .3, py + bend, px + dx, py + dy, w, w * .2);
    }
    // Troncos, palmas y ramas con luz: se abren con la forma que tienen en la foto.
    const bright = clean(field((x, y, k) => smooth(twig - .12, twig + .12, lit[k] * mix(.75, 1.2, mass[k])) * mask[k]), 14);
    return field((x, y, k) => smooth(.3, .6, mask[k]) * (1 - Math.max(open[k], bright[k])));
}
