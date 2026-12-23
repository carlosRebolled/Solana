// Volcán Arenal: el cono con la nube detrás y la selva al frente.
import { SKY, N, photo, field, clamp, smooth, mix, noise, blur, blurIn, flow, soften, blend, lines, ink, blank, contours, segment, random } from './nucleo.mjs';
import { polygon, snap, scale, local, stretch, outline, over, leafy, clean, foliage } from './zonas.mjs';
const crop = { left: 290, top: 0, side: 1280 };
const at = scale(crop);
const P = await photo('paisaje-arenal', crop);
const { L, R, B, G } = P;
const cell = (x, y) => (y | 0) * N + (x | 0);
const poly = (pts) => polygon(pts.map(([x, y]) => at(x, y)));
const paper = blank();

// ---- Zonas (coordenadas de la foto original) ----
const ridge = [[0, 830], [260, 778], [400, 725], [560, 665], [640, 622], [760, 560], [860, 500], [905, 483], [960, 487], [1020, 500], [1100, 545], [1180, 585], [1280, 625], [1420, 700], [1560, 750], [1700, 815], [1920, 860]];
// Copas de los árboles, siguiendo cada una por su borde de arriba.
const crowns = [[290, 802], [305, 790], [315, 800], [325, 805], [340, 792], [375, 794], [410, 802], [413, 783], [425, 780], [455, 775], [460, 790], [458, 802], [480, 804], [500, 807], [503, 798], [525, 799], [550, 802], [555, 812], [565, 825], [570, 837], [590, 840], [607, 831], [617, 832], [618, 850], [640, 859], [660, 855], [670, 850], [675, 838], [690, 835], [715, 836], [737, 834], [745, 845], [755, 860], [763, 870], [780, 860], [795, 855], [810, 842], [840, 839], [875, 847], [885, 857], [900, 858], [930, 865], [940, 871], [960, 888], [980, 890], [995, 877], [1025, 867], [1032, 847], [1055, 840], [1058, 828], [1080, 825], [1095, 837], [1115, 850], [1122, 865], [1128, 875], [1130, 887], [1145, 885], [1150, 872], [1175, 870], [1180, 887], [1190, 895], [1225, 899], [1250, 897], [1250, 887], [1262, 890], [1263, 902], [1280, 910], [1300, 907], [1303, 920], [1315, 915], [1325, 905], [1355, 900], [1395, 897], [1400, 887], [1417, 882], [1420, 870], [1450, 872], [1457, 880], [1470, 872], [1495, 870], [1510, 875], [1520, 876], [1518, 888], [1545, 890], [1550, 897], [1570, 895]];
const land = snap(poly([...ridge, [1920, 1300], [0, 1300]]), L, 10);
const forest = poly([...crowns, [1570, 1300], [290, 1300]]);
const wood = leafy(forest, G, { reach: 5, pull: 2.2, dark: false });
const halo = blur(wood, 1.6);
const mount = field((x, y, k) => land[k] * (halo[k] < .3 ? 1 : 0));
const air = field((x, y, k) => 1 - land[k]);
// Solo el azul grande de la izquierda: los huecos sueltos entre las nubes se leían como manchas.
const azure = blur(field((x, y, k) => smooth(.07, .2, B[k] - R[k]) * air[k]), 1.1);
const main = blur(clean(azure, 60000), 3);
const blue = field((x, y, k) => azure[k] * smooth(.05, .3, main[k]));
const blueSoft = blue;
const cloud = field((x, y, k) => (land[k] < .5 && blueSoft[k] < .5 ? 1 : 0));

// ---- Cielo: rayitas finas que se cortan; adelgazan al llegar a la nube ----
const far = blur(blue, 20);
{
    let row = 0;
    for (let y = 3; y < 700; y += SKY.pitch * mix(1 - SKY.jitter, 1 + SKY.jitter, noise(row * 1.7, 4, 2)), row++) {
        const line = [];
        for (let x = 0; x < N; x += 2) line.push([x, y + (noise(x / 170, row, 3) - .5) * 1.2]);
        ink(paper, [line], (x, yy) => {
            const k = cell(Math.min(N - 1, x), yy);
            if (land[k] > .4 || blueSoft[k] < .5 || far[k] < .16) return 0;
            const near = smooth(.42, .95, far[k]);
            const streak = noise(x / 210 + 3, yy / 15, 8) * .62 + noise(x / 60 + row * 5.3, row * 2.1, 9) * .38;
            const live = smooth(.31, .43, streak + near * .1 - .04);
            return SKY.thin * mix(.95, 1.55, near) * live * mix(.8, 1.12, noise(x / 60, row, 5));
        }, { gone: SKY.gone });
    }
}

// ---- Nubes ----
// Curvas a mano sobre los bultos que se ven en la foto (en píxeles de la lámina). El último número dice de qué lado cae la sombra.
const lumps = [ [[[262, 494], [278, 507], [300, 503], [316, 487], [332, 474], [354, 467], [380, 471]], 1], [[[640, 262], [660, 273], [688, 263], [714, 266], [728, 284], [740, 300], [754, 313], [758, 332]], -1], [[[521, 130], [531, 147], [526, 166], [510, 181], [490, 192]], -1], [[[540, 104], [554, 114], [574, 130], [592, 139], [608, 133], [624, 121], [648, 116]], 1], [[[884, 192], [856, 201], [830, 215], [804, 233], [776, 247], [752, 250]], -1]];
const tip = (l, i, n) => {
    const free = ([x]) => x > 5 && x < N - 6;
    return Math.min(1, free(l[0]) ? i / n : 1, free(l.at(-1)) ? (l.length - i) / n : 1);
};
const curve = (p) => {
    const out = [];
    for (let i = 0; i < p.length - 1; i++) {
        const [a, b, c, d] = [p[i - 1] ?? p[i], p[i], p[i + 1], p[i + 2] ?? p[i + 1]];
        const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.5);
        for (let j = 0; j < n; j++) {
            const t = j / n;
            out.push([0, 1].map((q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)));
        }
    }
    return out.map(([x, y], i) => [x + (noise(i / 9, p[0][0], 6) - .5) * 5, y + (noise(i / 9, p[0][1], 7) - .5) * 5]);
};
const gloom = stretch(blurIn(L, cloud, 5), cloud, .03, .72);
const summit = field((x, y) => 1 - smooth(60, 190, Math.hypot((x - 690) * .8, (y - 470) * 1.25)));
const shade = field((x, y, k) => clamp((1 - gloom[k]) * .62) * (1 - summit[k]));
const drawn = lumps.map(([p, side]) => {
    const line = curve(p);
    for (let i = 1; i < line.length; i++) {
        const [x0, y0] = line[i - 1];
        const [x, y] = line[i];
        const d = Math.hypot(x - x0, y - y0) || 1;
        const nx = -(y - y0) / d * side;
        const ny = (x - x0) / d * side;
        const fade = Math.min(1, i / 20, (line.length - i) / 20);
        for (let s = 1; s < 26; s += .7) {
            const px = x + nx * s;
            const py = y + ny * s;
            if (px < 0 || py < 0 || px >= N || py >= N) continue;
            const k = cell(px, py);
            shade[k] = Math.max(shade[k], (1 - s / 26) * .62 * fade);
        }
    }
    return line;
});
const gap = blur(field((x, y, k) => azure[k] * (1 - blue[k])), 9);
const belly = field((x, y, k) => shade[k] * cloud[k] * (1 - smooth(.04, .2, gap[k])));
const mist = blur(belly, 2.2);
const round = flow(blurIn(gloom, cloud, 9), 16, 2);
const level = field((x, y) => -.1 + (noise(x / 120, y / 90, 14) - .5) * .5);
const slant = soften(blend(level, round.angle, field((x, y, k) => smooth(.35, .85, round.coherence[k]) * .34)), 26);
ink(paper, lines(slant, { pitch: 5.2, inside: (x, y) => cloud[cell(x, y)] > .5 && mist[cell(x, y)] > .16, seed: 15, least: 6 }), (x, y, i, l) => {
    const d = mist[cell(x, y)];
    const cut = noise(i / 7.5, l[0][0] + l[0][1] * 3, 16) * .7 + noise(x / 13, y / 13, 17) * .3;
    return mix(.95, 1.3, smooth(.2, .7, d)) * smooth(cut - .06, cut + .06, d * .88 + .03) * tip(l, i, 3);
}, { gone: .5 });
ink(paper, drawn, (x, y, i, l) => (cloud[cell(x, y)] < .5 ? 0 : 1.45 * smooth(.2, .36, noise(i / 17, l.length, 18)) * mix(.75, 1.15, noise(i / 11, 2, 19)) * Math.min(1, i / 14, (l.length - i) / 14)), { gone: .5 });
// Orilla de la nube contra el azul: línea fina, cortada, con los rizos de la foto.
ink(paper, contours(blueSoft, .5, { least: 120, smoothing: 2 }), (x, y, i, l) => {
    const k = cell(x, y);
    if (land[Math.min(N * N - 1, k + 4 * N)] > .3) return 0;
    return 1.5 * smooth(.2, .34, noise(i / 26, l.length % 97, 11)) * mix(.7, 1.15, noise(i / 12, 3, 12)) * Math.min(1, i / 8, (l.length - i) / 8);
}, { gone: .5 });

// ---- Volcán: trazos que bajan desde la cima; en la sombra se cruzan ----
const crest = new Float32Array(N);
for (let x = 0; x < N; x++) {
    let y = 300;
    while (y < 900 && land[y * N + x] < .5) y++;
    crest[x] = y;
}
// Niebla de la cima: el trazo nace más abajo y adelgaza hasta papel.
const cap = (x) => smooth(545, 625, x) * (1 - smooth(785, 900, x));
const fog = field((x, y) => {
    const c = cap(x);
    const veil = smooth(655, 730, x);
    const deep = c * mix(0, 8, veil) + c * mix(4, 40, veil) * noise(x / 21, 1, 24) ** 1.5;
    return smooth(0, 1, (y - crest[x] - deep) / mix(2, mix(9, 30, veil), c));
});
const tone = stretch(local(L, 60, .45, .05, mount), mount, .02, .93);
const base = field((x, y) => smooth(780, 890, y) * .22);
const dark = blur(field((x, y, k) => clamp((1 - tone[k]) + base[k])), 1.4);
const [ax, ay] = at(925, 300);
const fall = field((x, y) => Math.atan2((y - ay) * .82, x - ax));
const F = flow(L, 9, 2);
const way = soften(blend(fall, F.angle, field((x, y, k) => smooth(.35, .8, F.coherence[k]) * .45)), 5);
const deepest = blur(dark, 4);
const on = (x, y) => mount[cell(x, y)] > .5;
ink(paper, lines(way, { pitch: 5, inside: on, seed: 5 }), (x, y, i, l) => 3.3 * smooth(.04, 1, dark[cell(x, y)]) ** .95 * fog[cell(x, y)] * mix(.78, 1.15, noise(x / 9, y / 9, 4)) * tip(l, i, 5), { gone: .6 });
ink(paper, lines(field((x, y, k) => way[k] + .95), { pitch: 5, inside: on, seed: 6 }), (x, y) => {
    const w = 2.5 * smooth(.5, 1, deepest[cell(x, y)]) * fog[cell(x, y)];
    return w < .95 ? 0 : w;
}, { gone: .6 });
// Cascajo claro del centro: pocas líneas finas y cortadas, para que la ladera no quede vacía.
ink(paper, lines(way, { pitch: 10, inside: (x, y) => on(x, y) && dark[cell(x, y)] < .36, seed: 51 }), (x, y, i, l) => 1.15 * fog[cell(x, y)] * smooth(.5, .62, noise(i / 13, l[0][0] + l[0][1], 52)) * tip(l, i, 6), { gone: .55 });
const edge = blur(wood, 5);
const inner = field((x, y, k) => (edge[k] < .03 ? 1 : 0) * mount[k] * smooth(7, 14, y - crest[x]) * smooth(.3, .9, fog[k]));
const gully = outline(L, inner, { thin: 1.3, length: 9, from: .008, to: .028 }); // Solo barrancos de verdad: las migas sueltas se quitan.
{
    const seen = new Uint8Array(N * N);
    for (let k = 0; k < N * N; k++) {
        if (seen[k] || gully[k] < .35) continue;
        const part = [k];
        seen[k] = 1;
        for (let i = 0; i < part.length; i++) for (const d of [1, -1, N, -N, N + 1, N - 1, 1 - N, -N - 1]) {
            const q = part[i] + d;
            if (q >= 0 && q < N * N && !seen[q] && gully[q] >= .35) {
                seen[q] = 1;
                part.push(q);
            }
        }
        if (part.length < 70) for (const q of part) gully[q] = 0;
    }
}
over(paper, field((x, y, k) => smooth(.35, .75, gully[k])));
{
    const line = [];
    for (let x = 0; x < N; x += 1.5) {
        const a = x | 0;
        line.push([x, (crest[Math.max(0, a - 2)] + crest[a] + crest[Math.min(N - 1, a + 2)]) / 3]);
    }
    ink(paper, [line], (x) => mix(1.5, 2.5, noise(x / 40, 5, 26)) * smooth(0, .3, 1.12 - cap(x) - .75 * noise(x / 14, 2, 27)) * (x > 700 ? smooth(815, 880, x) : 1), { gone: .6 });
}

// ---- Selva ----
// Copas vistas en la foto, de atrás hacia adelante: [centro x, centro y, radio x, radio y]. Cada una recibe la luz arriba y guarda la sombra abajo.
const tops = [[20, 832, 40, 34], [85, 834, 46, 38], [215, 842, 56, 46], [146, 808, 28, 32], [320, 862, 26, 30], [395, 884, 62, 50], [550, 880, 72, 56], [640, 890, 38, 34], [778, 880, 68, 56], [872, 902, 32, 32], [915, 924, 32, 28], [967, 920, 27, 30], [1025, 940, 36, 28], [1082, 934, 42, 40], [1138, 912, 40, 42], [1205, 912, 46, 42], [1268, 934, 42, 40], [30, 928, 62, 54], [130, 906, 72, 58], [235, 934, 70, 58], [335, 946, 62, 56], [445, 950, 58, 62], [535, 958, 64, 52], [622, 966, 56, 56], [702, 962, 56, 52], [792, 958, 70, 52], [880, 984, 58, 50], [962, 990, 56, 46], [1062, 990, 60, 52], [1152, 990, 66, 54], [1242, 1000, 66, 58], [66, 1026, 86, 68], [190, 1030, 80, 66], [300, 1042, 84, 70], [412, 1052, 78, 72], [520, 1050, 74, 70], [612, 1062, 70, 66], [706, 1060, 74, 66], [802, 1054, 80, 62], [890, 1084, 70, 62], [1200, 1090, 92, 72], [30, 1122, 80, 62], [170, 1124, 92, 64], [330, 1152, 96, 80], [455, 1172, 88, 82], [580, 1162, 88, 76], [690, 1172, 88, 76], [800, 1160, 90, 76], [890, 1196, 78, 72], [1235, 1186, 84, 84], [270, 1250, 90, 66], [400, 1270, 90, 70], [720, 1270, 96, 70], [860, 1284, 90, 70]];
const lit = field(() => .4);
const spread = field(() => -Math.PI / 2);
const grove = tops.map(([x, y, a, b], i) => {
    if (y < 926) return [x, y, a, b];
    const g = 1 + (noise(i * 1.7, 2, 31) - .5) * 1.5;
    return [x + (noise(i * 2.3, 5, 32) - .5) * 40, y + (noise(i * 1.9, 8, 33) - .5) * 64, a * g, b * g * mix(.9, 1.25, noise(i * 2.9, 3, 34))];
}).sort((p, q) => p[1] - q[1]);
for (const [cx, cy, rx, ry] of grove) {
    const dusk = smooth(.5, .72, noise(cx / 61, cy / 47, 35)) * .3;
    for (let y = Math.max(0, cy - ry * 1.3 | 0); y < Math.min(N, cy + ry * 1.3); y++) for (let x = Math.max(0, cx - rx * 1.3 | 0); x < Math.min(N, cx + rx * 1.3); x++) {
        const u = (x - cx) / rx;
        const v = (y - cy) / ry;
        const d = Math.hypot(u, v) + (noise(x / 13, y / 13, cx) - .5) * .34 + (noise(x / 5, y / 5, cy) - .5) * .14;
        if (d > 1) continue;
        const k = y * N + x;
        const form = .44 - v * .62 - u * .28 - dusk;
        const rim = smooth(.72, 1, d) * smooth(.1, -.5, v) * .22;
        lit[k] = mix(lit[k], clamp(form + rim), smooth(1, .93, d));
        spread[k] = Math.atan2(v * .8 - .45, u);
    }
}
// Los tres grupos de hojas grandes del primer plano.
const near1 = polygon([[916, 962], [960, 972], [1010, 948], [1050, 985], [1062, 1050], [1120, 1062], [1165, 1140], [1185, 1320], [985, 1320], [985, 1130], [950, 1040], [918, 1020]], 0);
const near2 = polygon([[478, 1200], [510, 1146], [530, 1150], [556, 1200], [620, 1225], [636, 1320], [462, 1320]], 0);
const front = blur(polygon([[-40, 1150], [60, 1140], [120, 1150], [190, 1130], [262, 1150], [262, 1200], [250, 1320], [-40, 1320]], 0).map((v, k) => Math.max(v, near1[k], near2[k])), 12).map((v, k) => smooth(.4, .6, v + (noise((k % N) / 11, (k / N | 0) / 11, 44) - .5) * .9 * (v > .02 && v < .98 ? 1 : 0)));
const leaf = field((x, y, k) => .4 * L[k] + .6 * G[k]);
const plain = foliage(leaf, wood, { seed: 45, size: 15, fat: 3.6, step: 4.6, crown: 15, light: .5 });
// Hoja por hoja: sobre la mancha de tinta se abren hojas claras, puestas donde la foto tiene luz; se abren desde el centro de cada copa y crecen hacia el frente.
const glow = (() => {
    const a = blurIn(leaf, wood, 1.3);
    const b = blurIn(leaf, wood, 6);
    const c = blurIn(leaf, wood, 13);
    const m = blurIn(leaf, wood, 80);
    const v = blurIn(field((x, y, k) => (c[k] - m[k]) ** 2), wood, 80);
    const e = blurIn(field((x, y, k) => (a[k] - b[k]) ** 2), wood, 24);
    return field((x, y, k) => {
        if (wood[k] < .02) return 0;
        const seen = clamp(.5 + (c[k] - m[k]) / (Math.sqrt(v[k]) * 2.6 + .02) * .5);
        return mix(seen, lit[k], .5) + clamp((a[k] - b[k]) / (Math.sqrt(e[k]) * 2 + .012), -1, 1) * .27;
    });
})();
const light = blank();
const rnd = random(41);
for (const pass of [0, 1, 2, 3]) for (let y = 770; y < N + 8;) {
    const s = mix(2.9, 4.9, smooth(800, 1260, y));
    for (let x = -4; x < N + 4; x += s) {
        let bx = x + rnd() * s;
        let by = y + rnd() * s;
        const chance = rnd();
        const turn = rnd() - .5;
        const size = rnd();
        let best = -1;
        const ox = bx;
        const oy = by;
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
            const px = clamp(ox + i * s * .45, 0, N - 1);
            const py = clamp(oy + j * s * .45, 0, N - 1);
            const g = glow[cell(px, py)];
            if (pass > 1 && (i || j)) continue;
            if (g > best) {
                best = g;
                bx = px;
                by = py;
            }
        }
        const k = cell(bx, by);
        if (wood[k] < .5 || front[k] > .5 || chance > smooth([.34, .54, .64, .7][pass], [.92, .9, .92, .94][pass], best) + (pass ? 0 : .05)) continue;
        const t = spread[k] + turn * 2.9 + (noise(bx / 26, by / 26, 43) - .5) * 1.6;
        const half = s * mix(.5, .95, size);
        const wide = s * mix(.2, .36, smooth(.3, .8, best)) * mix(.8, 1.2, size);
        const dx = Math.cos(t) * half;
        const dy = Math.sin(t) * half;
        segment(light, bx - dx, by - dy, bx - dx * .1, by - dy * .1, .35, wide);
        segment(light, bx - dx * .1, by - dy * .1, bx + dx, by + dy, wide, .3);
    }
    y += s;
}
for (let k = 0; k < N * N; k++) {
    const f = front[k];
    const v = f > .5 ? smooth(.12, .88, plain[k]) : smooth(.25, .6, wood[k]) * (1 - light[k]);
    paper[k] = Math.max(paper[k] * (f > .5 ? 1 : 1 - light[k]), v);
}

export default paper;
