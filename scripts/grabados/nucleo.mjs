// Herramientas de un grabador: leer la foto, encontrar formas, y dibujar trazos de tinta de ancho variable.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
const MEDIA = fileURLToPath(new URL('../../site/media/', import.meta.url));
export const N = 1280; // lado de la lámina
// Tinta y papel medidos en la lámina de Cartago: promedio del 10 % más oscuro y del 10 % más claro.
export const INK = [33, 68, 57];
export const PAPER = [237, 241, 233];
// Línea del cielo, igual en todas: fina y junta, para que se lea como un tono claro y no como rayas al encoger la imagen.
export const SKY = { pitch: 3.4, thin: .43, jitter: .14, gone: .2 };
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
};
export const mix = (a, b, t) => a + (b - a) * t;
export const field = (fn) => {
    const out = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) out[k] = fn(x, y, k);
    return out;
};
export const at = (F, x, y) => {
    const i = x < 0 ? 0 : x > N - 1 ? N - 1 : x | 0;
    const j = y < 0 ? 0 : y > N - 1 ? N - 1 : y | 0;
    return F[j * N + i];
};
export const bil = (F, x, y) => {
    x = clamp(x, 0, N - 1.001);
    y = clamp(y, 0, N - 1.001);
    const i = x | 0;
    const j = y | 0;
    const u = x - i;
    const v = y - j;
    const k = j * N + i;
    return (F[k] * (1 - u) + F[k + 1] * u) * (1 - v) + (F[k + N] * (1 - u) + F[k + N + 1] * u) * v;
};

// Azar repetible: la misma foto da siempre la misma lámina.
export const random = (seed) => {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
};
const hash = (i, j, s) => {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export const noise = (x, y, s = 0) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = x - i;
    const v = y - j;
    const a = u * u * (3 - 2 * u);
    const b = v * v * (3 - 2 * v);
    return mix(mix(hash(i, j, s), hash(i + 1, j, s), a), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), a), b);
};

export function blur(F, sigma) {
    if (sigma <= 0) return Float32Array.from(F);
    if (sigma > 6) {
        let out = F;
        const width = Math.sqrt(4 * sigma * sigma + 1);
        const r = Math.max(1, Math.round((width - 1) / 2));
        for (let n = 0; n < 3; n++) out = box(out, r);
        return out;
    }
    const r = Math.ceil(sigma * 3);
    const g = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
    const sum = g.reduce((a, b) => a + b);
    const K = g.map((v) => v / sum);
    const tmp = new Float32Array(N * N);
    const out = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) {
            const q = x + i;
            v += K[i + r] * F[y * N + (q < 0 ? -q : q >= N ? 2 * N - 2 - q : q)];
        }
        tmp[y * N + x] = v;
    }
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let v = 0;
        for (let i = -r; i <= r; i++) {
            const q = y + i;
            v += K[i + r] * tmp[(q < 0 ? -q : q >= N ? 2 * N - 2 - q : q) * N + x];
        }
        out[y * N + x] = v;
    }
    return out;
}
function box(F, r) {
    const pass = (src, step, line) => {
        const out = new Float32Array(N * N);
        const w = 2 * r + 1;
        for (let l = 0; l < N; l++) {
            const o = l * line;
            const get = (i) => src[o + (i < 0 ? Math.min(N - 1, -i) : i >= N ? Math.max(0, 2 * N - 2 - i) : i) * step];
            let sum = 0;
            for (let i = -r; i <= r; i++) sum += get(i);
            for (let i = 0; i < N; i++) {
                out[o + i * step] = sum / w;
                sum += get(i + r + 1) - get(i - r);
            }
        }
        return out;
    };
    return pass(pass(F, 1, N), N, 1);
}
// Promedio de alrededor, pero solo con lo que está dentro de la zona: el cielo claro no cambia el tono de los árboles.
export function blurIn(F, mask, sigma) {
    const a = blur(field((x, y, k) => F[k] * mask[k]), sigma);
    const b = blur(mask, sigma);
    return field((x, y, k) => (b[k] > .004 ? a[k] / b[k] : F[k]));
}
// Suaviza sin borrar los bordes (filtro guiado).
export function guided(P, I, r, eps) {
    const mI = blur(I, r);
    const mP = blur(P, r);
    const II = blur(field((x, y, k) => I[k] * I[k]), r);
    const IP = blur(field((x, y, k) => I[k] * P[k]), r);
    const a = field((x, y, k) => (IP[k] - mI[k] * mP[k]) / (II[k] - mI[k] * mI[k] + eps));
    const b = field((x, y, k) => mP[k] - a[k] * mI[k]);
    const A = blur(a, r);
    const B = blur(b, r);
    return field((x, y, k) => A[k] * I[k] + B[k]);
}

// Un cuadro de la foto (left, top y side en píxeles de la original) llevado a N × N.
export async function photo(name, { left = 0, top = 0, side }) {
    const { data } = await sharp(`${MEDIA}${name}.jpg`).extract({ left, top, width: side, height: side }).resize(N, N, { kernel: 'lanczos3' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const c = [0, 1, 2].map((i) => field((x, y, k) => data[k * 3 + i] / 255));
    const [R, Gr, B] = c;
    const L = field((x, y, k) => .299 * R[k] + .587 * Gr[k] + .114 * B[k]);
    const S = field((x, y, k) => {
        const m = Math.max(R[k], Gr[k], B[k]);
        return m ? (m - Math.min(R[k], Gr[k], B[k])) / m : 0;
    });
    return { R, G: Gr, B, L, S };
}
export const percentile = (F, list, mask) => {
    const v = [];
    for (let k = 0; k < F.length; k += 3) if (!mask || mask[k] > .5) v.push(F[k]);
    v.sort((a, b) => a - b);
    return list.map((p) => v[Math.floor(p * (v.length - 1))]);
};

// Dirección de las formas (a lo largo del borde) y cuánto se parecen entre sí las de alrededor.
export function flow(L, sigma, pre = 1) {
    const S = blur(L, pre);
    const E = new Float32Array(N * N);
    const F = new Float32Array(N * N);
    const H = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const a = at(S, x - 1, y - 1);
        const b = at(S, x, y - 1);
        const c = at(S, x + 1, y - 1);
        const d = at(S, x - 1, y);
        const e = at(S, x + 1, y);
        const f = at(S, x - 1, y + 1);
        const g = at(S, x, y + 1);
        const h = at(S, x + 1, y + 1);
        const gx = (c + 2 * e + h - a - 2 * d - f) / 8;
        const gy = (f + 2 * g + h - a - 2 * b - c) / 8;
        const k = y * N + x;
        E[k] = gx * gx;
        F[k] = gx * gy;
        H[k] = gy * gy;
    }
    const e = blur(E, sigma);
    const f = blur(F, sigma);
    const h = blur(H, sigma);
    const angle = new Float32Array(N * N);
    const coherence = new Float32Array(N * N);
    const strength = new Float32Array(N * N);
    for (let k = 0; k < N * N; k++) {
        angle[k] = .5 * Math.atan2(2 * f[k], e[k] - h[k]) + Math.PI / 2;
        const d = Math.hypot(e[k] - h[k], 2 * f[k]);
        coherence[k] = d / (e[k] + h[k] + 1e-7);
        strength[k] = Math.sqrt(e[k] + h[k]);
    }
    return { angle, coherence, strength };
}
// Mezcla dos campos de direcciones (0 y 180 grados son la misma línea).
export const blend = (A, B, t) => field((x, y, k) => {
    const w = typeof t === 'number' ? t : t[k];
    const c = mix(Math.cos(2 * A[k]), Math.cos(2 * B[k]), w);
    const s = mix(Math.sin(2 * A[k]), Math.sin(2 * B[k]), w);
    return .5 * Math.atan2(s, c);
});
export function soften(A, sigma, weight) {
    const c = blur(field((x, y, k) => Math.cos(2 * A[k]) * (weight ? weight[k] : 1)), sigma);
    const s = blur(field((x, y, k) => Math.sin(2 * A[k]) * (weight ? weight[k] : 1)), sigma);
    return field((x, y, k) => .5 * Math.atan2(s[k], c[k]));
}

// Contornos a pluma: diferencia de gaussianas cruzando el borde, sumada a lo largo de él (Kang, «coherent line drawing»).
// `sharpness` alto = más tinta por contraste local (Winnemöller, XDoG); así salen las hojas.
export function pen(L, angle, { thin = 1, ratio = 1.6, sharpness = 0, tau = .98, length = 4 }) {
    const wide = thin * ratio;
    const r = Math.ceil(wide * 2.5);
    const g1 = [];
    const g2 = [];
    let s1 = 0;
    let s2 = 0;
    for (let i = -r; i <= r; i++) {
        g1.push(Math.exp(-i * i / (2 * thin * thin)));
        g2.push(Math.exp(-i * i / (2 * wide * wide)));
        s1 += g1.at(-1);
        s2 += g2.at(-1);
    }
    const D = new Float32Array(N * N);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
        const nx = -Math.sin(angle[k]);
        const ny = Math.cos(angle[k]);
        let a = 0;
        let b = 0;
        for (let i = -r; i <= r; i++) {
            const v = bil(L, x + nx * i, y + ny * i);
            a += v * g1[i + r];
            b += v * g2[i + r];
        }
        a /= s1;
        b /= s2;
        D[k] = sharpness ? (1 + sharpness) * a - sharpness * b : a - tau * b;
    }
    if (!length) return D;
    const out = new Float32Array(N * N);
    const m = Math.ceil(length * 2);
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) {
        let sum = D[k];
        let w = 1;
        for (const way of [1, -1]) {
            let px = x;
            let py = y;
            let dx = Math.cos(angle[k]) * way;
            let dy = Math.sin(angle[k]) * way;
            for (let i = 1; i <= m; i++) {
                px += dx;
                py += dy;
                if (px < 0 || py < 0 || px > N - 1 || py > N - 1) break;
                const g = Math.exp(-i * i / (2 * length * length));
                sum += bil(D, px, py) * g;
                w += g;
                const q = (py + .5 | 0) * N + (px + .5 | 0);
                const cx = Math.cos(angle[q]);
                const cy = Math.sin(angle[q]);
                const sign = cx * dx + cy * dy < 0 ? -1 : 1;
                dx = cx * sign;
                dy = cy * sign;
            }
        }
        out[k] = sum / w;
    }
    return out;
}

// Líneas parejas que siguen un campo de direcciones (Jobard y Lefer): ninguna se acerca a otra a menos de `test`.
export function lines(angle, { pitch, test = pitch * .72, inside = () => true, step = 1.5, least = 8, most = 2000, seed = 1 }) {
    const rnd = random(seed);
    const cell = pitch;
    const C = Math.ceil(N / cell) + 1;
    const grid = Array.from({ length: C * C }, () => []);
    const PX = [];
    const PY = [];
    const OW = [];
    const out = [];
    const free = (x, y, own, d) => {
        const i = x / cell | 0;
        const j = y / cell | 0;
        const reach = Math.ceil(d / cell);
        for (let b = Math.max(0, j - reach); b <= Math.min(C - 1, j + reach); b++) for (let a = Math.max(0, i - reach); a <= Math.min(C - 1, i + reach); a++) for (const q of grid[b * C + a]) if (OW[q] !== own && (PX[q] - x) ** 2 + (PY[q] - y) ** 2 < d * d) return false;
        return true;
    };
    const trace = (sx, sy, id) => {
        const parts = [[], []];
        for (const w of [0, 1]) {
            let x = sx;
            let y = sy;
            let k = (y | 0) * N + (x | 0);
            let dx = Math.cos(angle[k]) * (w ? -1 : 1);
            let dy = Math.sin(angle[k]) * (w ? -1 : 1);
            for (let n = 0; n < most; n++) {
                const mx = clamp(x + dx * step / 2, 0, N - 1);
                const my = clamp(y + dy * step / 2, 0, N - 1);
                k = (my | 0) * N + (mx | 0);
                let cx = Math.cos(angle[k]);
                let cy = Math.sin(angle[k]);
                if (cx * dx + cy * dy < 0) {
                    cx = -cx;
                    cy = -cy;
                }
                if (cx * dx + cy * dy < .5) break;
                dx = cx;
                dy = cy;
                x += dx * step;
                y += dy * step;
                if (x < 0 || y < 0 || x >= N || y >= N || !inside(x, y) || !free(x, y, id, test)) break;
                parts[w].push([x, y]);
            }
        }
        return [...parts[1].reverse(), [sx, sy], ...parts[0]];
    };
    const queue = [];
    const tries = [];
    for (let y = pitch / 2; y < N; y += pitch) for (let x = pitch / 2; x < N; x += pitch) tries.push([x + (rnd() - .5) * pitch, y + (rnd() - .5) * pitch]);
    for (let i = tries.length - 1; i > 0; i--) {
        const j = rnd() * (i + 1) | 0;
        [tries[i], tries[j]] = [tries[j], tries[i]];
    }
    const add = (sx, sy) => {
        if (sx < 0 || sy < 0 || sx >= N || sy >= N || !inside(sx, sy) || !free(sx, sy, -1, pitch * .98)) return;
        const id = out.length;
        const line = trace(sx, sy, id);
        if (line.length * step < least) return;
        out.push(line);
        for (const [x, y] of line) {
            const q = PX.length;
            PX.push(x);
            PY.push(y);
            OW.push(id);
            grid[(y / cell | 0) * C + (x / cell | 0)].push(q);
        }
        queue.push(line);
    };
    let head = 0;
    const grow = () => {
        while (head < queue.length) {
            const line = queue[head++];
            for (let i = 0; i < line.length; i += 3) {
                const [x, y] = line[i];
                const k = (y | 0) * N + (x | 0);
                const nx = -Math.sin(angle[k]);
                const ny = Math.cos(angle[k]);
                add(x + nx * pitch, y + ny * pitch);
                add(x - nx * pitch, y - ny * pitch);
            }
        }
    };
    for (const [x, y] of tries) {
        add(x, y);
        grow();
    }
    return out;
}
// Tinta: cada trazo se pinta con un ancho que cambia por el camino. `width(x, y, i, line)` en píxeles; menos de `gone` se corta.
export function ink(paper, strokes, width, { gone = .34, strength = 1 } = {}) {
    for (const line of strokes) for (let i = 0; i < line.length - 1; i++) {
        const [x0, y0] = line[i];
        const [x1, y1] = line[i + 1];
        const w0 = width(x0, y0, i, line);
        const w1 = width(x1, y1, i + 1, line);
        if (w0 < gone && w1 < gone) continue;
        segment(paper, x0, y0, x1, y1, Math.max(0, w0) / 2, Math.max(0, w1) / 2, strength);
    }
    return paper;
}
export function segment(P, x0, y0, x1, y1, r0, r1, strength = 1) {
    const r = Math.max(r0, r1) + 1;
    const ax = Math.max(0, Math.floor(Math.min(x0, x1) - r));
    const bx = Math.min(N - 1, Math.ceil(Math.max(x0, x1) + r));
    const ay = Math.max(0, Math.floor(Math.min(y0, y1) - r));
    const by = Math.min(N - 1, Math.ceil(Math.max(y0, y1) + r));
    const dx = x1 - x0;
    const dy = y1 - y0;
    const q = dx * dx + dy * dy || 1e-6;
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) {
        const t = clamp(((x - x0) * dx + (y - y0) * dy) / q);
        const d = Math.hypot(x - x0 - dx * t, y - y0 - dy * t);
        const rr = r0 + (r1 - r0) * t;
        const c = Math.min(1, Math.min(rr * 2, clamp(rr - d + .5))) * strength;
        const k = y * N + x;
        if (c > P[k]) P[k] = c;
    }
}
export const blank = () => new Float32Array(N * N);
// Guarda la capa de tinta (0…1) como imagen. 780 px es tres veces el ancho del sello (260 px): es el tamaño con el que menos
// se notan rayas falsas al encogerla el navegador, en pantallas normales y en las de más densidad.
export async function print(paper, file, side = 780) {
    const out = Buffer.alloc(N * N * 3);
    for (let k = 0; k < N * N; k++) {
        const v = clamp(paper[k]);
        for (let c = 0; c < 3; c++) out[k * 3 + c] = Math.round(PAPER[c] + (INK[c] - PAPER[c]) * v);
    }
    const image = sharp(out, { raw: { width: N, height: N, channels: 3 } }).resize(side, side, { kernel: 'lanczos3' });
    return image.jpeg({ quality: 82, mozjpeg: true }).toFile(file);
}
// Curvas de nivel (cuadrados marchantes) unidas en trazos: sirven para dibujar la orilla de una nube o de una mancha.
export function contours(F, level, { least = 24, smoothing = 3 } = {}) {
    const next = new Map();
    const id = (x, y, side) => (side === 0 ? y * N + x : N * N + y * N + x);
    const point = new Map();
    const link = (a, b) => {
        for (const [p, q] of [[a, b], [b, a]]) {
            const l = next.get(p);
            if (l) l.push(q);
            else next.set(p, [q]);
        }
    };
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
        const a = F[y * N + x] - level;
        const b = F[y * N + x + 1] - level;
        const c = F[(y + 1) * N + x + 1] - level;
        const d = F[(y + 1) * N + x] - level;
        const cross = [];
        if (a > 0 !== b > 0) {
            const k = id(x, y, 0);
            point.set(k, [x + a / (a - b), y]);
            cross.push(k);
        }
        if (b > 0 !== c > 0) {
            const k = id(x + 1, y, 1);
            point.set(k, [x + 1, y + b / (b - c)]);
            cross.push(k);
        }
        if (d > 0 !== c > 0) {
            const k = id(x, y + 1, 0);
            point.set(k, [x + d / (d - c), y + 1]);
            cross.push(k);
        }
        if (a > 0 !== d > 0) {
            const k = id(x, y, 1);
            point.set(k, [x, y + a / (a - d)]);
            cross.push(k);
        }
        if (cross.length === 2) link(cross[0], cross[1]);
        else if (cross.length === 4) {
            link(cross[0], cross[1]);
            link(cross[2], cross[3]);
        }
    }
    const seen = new Set();
    const out = [];
    const walk = (start) => {
        const line = [start];
        seen.add(start);
        for (let cur = start; ;) {
            const n = (next.get(cur) ?? []).find((q) => !seen.has(q));
            if (n === undefined) break;
            seen.add(n);
            line.push(n);
            cur = n;
        }
        return line;
    };
    for (const [k, l] of next) if (l.length === 1 && !seen.has(k)) out.push(walk(k));
    for (const k of next.keys()) if (!seen.has(k)) out.push(walk(k));
    return out.filter((l) => l.length >= least).map((l) => {
        let p = l.map((k) => point.get(k));
        for (let n = 0; n < smoothing; n++) p = p.map((q, i) => (i && i < p.length - 1 ? [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4] : q));
        return p;
    });
}
