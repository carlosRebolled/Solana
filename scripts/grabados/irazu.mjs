// Volcán Irazú: el cráter visto desde el borde.
// La luz entra por la derecha y desde arriba: la pared del fondo queda clara, y la de la derecha, en sombra.
import { N, photo, field, clamp, smooth, mix, noise, blur, blurIn, flow, soften, blend, lines, ink, blank, random } from './nucleo.mjs';
import { polygon, snap, scale, local, sky, over, erase, drawContours, foliage } from './zonas.mjs';
const crop = { left: 330, top: 0, side: 1280 };
const at = scale(crop);
const { L, R, G, B } = await photo('paisaje-irazu', crop);
// Todas las coordenadas están en píxeles de la foto original.
const pts = (list) => list.map(([x, y]) => at(x, y));
const poly = (list, soft) => polygon(pts(list), soft);
const X = (x) => at(x, 0)[0];
const cell = (x, y) => clamp(y | 0, 0, N - 1) * N + clamp(x | 0, 0, N - 1);
const paper = blank();
const only = (m, ...rest) => field((x, y, k) => rest.reduce((v, r) => v * (1 - r[k]), m[k]));
// Altura de una orilla en cada columna, a partir de unos pocos puntos.
const profile = (list) => {
    const p = pts(list);
    return Float32Array.from({ length: N }, (_, x) => {
        let i = 0;
        while (i < p.length - 2 && p[i + 1][0] < x) i++;
        const t = clamp((x - p[i][0]) / (p[i + 1][0] - p[i][0]));
        return mix(p[i][1], p[i + 1][1], t * t * (3 - 2 * t) * .5 + t * .5);
    });
};
// Curva suave que pasa por los puntos, con un temblor leve de la mano.
const curve = (list, shake = 5) => {
    const p = pts(list);
    const out = [];
    for (let i = 0; i < p.length - 1; i++) {
        const a = p[Math.max(0, i - 1)];
        const b = p[i];
        const c = p[i + 1];
        const d = p[Math.min(p.length - 1, i + 2)];
        const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
        for (let j = 0; j < n; j++) {
            const t = j / n;
            out.push([0, 1].map((q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3)));
        }
    }
    return out.map(([x, y], i) => [x + (noise(i / 14, x / 300, 41) - .5) * shake, y + (noise(i / 11, x / 300, 42) - .5) * shake * .6]);
};
// Línea suelta que nace fina, engorda, se corta a ratos y termina en punta.
const stroke = (line, w, { seed = 1, breaks = 0, mask, tip = 14 } = {}) => ink(paper, [line], (x, y, i, l) => (mask && mask[cell(x, y)] < .5 ? 0 : w * mix(.55, 1.15, noise(i / 12, seed, 17)) * (breaks ? smooth(breaks - .08, breaks + .1, noise(i / 26, seed, 18)) : 1) * Math.min(1, x < 6 || x > N - 7 ? 1 : i / tip, x < 6 || x > N - 7 ? 1 : (l.length - i) / tip)));

// ---------- Zonas ----------
const land = snap(poly([[300, 262], [365, 268], [430, 277], [470, 287], [560, 290], [640, 292], [700, 298], [780, 313], [815, 320], [890, 324], [925, 322], [1000, 312], [1060, 302], [1135, 282], [1180, 245], [1210, 232], [1240, 212], [1270, 190], [1300, 170], [1340, 150], [1395, 117], [1430, 103], [1470, 98], [1515, 95], [1560, 102], [1640, 104], [1640, 1300], [300, 1300]]), L, 8);
const nearEdge = [[300, 832], [400, 822], [470, 806], [540, 780], [600, 768], [700, 772], [760, 794], [830, 818], [900, 838], [960, 846], [1040, 856], [1095, 874], [1125, 886], [1200, 872], [1245, 846], [1290, 832], [1320, 818], [1340, 800], [1400, 800], [1450, 812], [1500, 852], [1640, 856]];
const nearY = profile(nearEdge);
const near = field((x, y) => smooth(-.8, .8, y - nearY[x] - (noise(x / 19, 2, 31) - .5) * 9));
const floor = only(blur(poly([[610, 800], [640, 776], [680, 760], [730, 749], [790, 741], [850, 737], [910, 738], [970, 743], [1030, 752], [1090, 764], [1150, 778], [1210, 795], [1255, 813], [1290, 834], [1290, 900], [610, 900]], 0), 2), near);
const pale = poly([[878, 300], [1000, 296], [1150, 270], [1172, 330], [1180, 420], [1160, 490], [1130, 550], [1108, 610], [1092, 680], [1070, 740], [1050, 800], [960, 785], [900, 740], [885, 640], [880, 520], [872, 420]], 0);
const dim = poly([[1172, 270], [1640, 250], [1640, 900], [1240, 900], [1215, 800], [1160, 800], [1050, 790], [1092, 680], [1108, 610], [1130, 550], [1160, 490], [1180, 420]], 0);
const cliff = snap(poly([[1470, 822], [1490, 760], [1512, 700], [1518, 655], [1560, 635], [1640, 615], [1640, 860], [1500, 860]]), L, 8);
const crag = snap(poly([[1640, 330], [1570, 335], [1548, 390], [1532, 440], [1520, 485], [1440, 480], [1425, 500], [1470, 550], [1520, 588], [1548, 575], [1560, 550], [1640, 560]]), L, 8);

// ---------- Matas: copas redondas, una delante de otra, con la luz arriba a la derecha ----------
function bushes(list, r0, r1, seed, { loose = .9, grow = .5 } = {}) {
    const shape = Array.isArray(list[0][0]) ? list.reduce((m, p) => over(m, poly(p, 0)), blank()) : poly(list, 0);
    const fade = blur(shape, r0 * loose);
    const mask = blank();
    const tone = blank();
    const rnd = random(seed);
    let top = N;
    let low = 0;
    for (let k = 0; k < N * N; k++) if (fade[k] > .2) {
        top = Math.min(top, k / N | 0);
        low = k / N | 0;
    }
    if (low > N - 3) low += r1;
    for (let y = top; y <= low;) {
        const t = (y - top) / (low - top + 1);
        const mean = mix(r0, r1, t);
        for (let x = -mean + rnd() * mean; x < N + mean; x += mean * mix(.7, 1.3, rnd())) {
            const r = mean * mix(.55, 1.3, rnd());
            const cx = x;
            const cy = y + (rnd() - .5) * mean * .7;
            const s = rnd() * 999;
            if (fade[cell(cx, cy)] < mix(.22, .62, rnd())) continue;
            for (let j = Math.max(0, cy - r * 1.3 | 0); j < Math.min(N, cy + r * 1.3); j++) for (let i = Math.max(0, cx - r * 1.3 | 0); i < Math.min(N, cx + r * 1.3); i++) {
                const dx = (i - cx) / r;
                const dy = (j - cy) / (r * .86);
                const a = Math.atan2(dy, dx);
                const d = Math.hypot(dx, dy);
                if (d > .7 + noise(a * 1.6 + 9, s) * .25 + noise((a + 4) * r / 2.6, s, 3) * .38) continue;
                const k = j * N + i;
                mask[k] = 1;
                tone[k] = clamp(.52 - dy * .62 + dx * .24 - smooth(.7, 1, d) * .12 * (dy > 0 ? 1 : 0));
            }
        }
        y += mean * grow;
    }
    return { mask: blur(mask, .8), tone };
}
const photoLeaf = field((x, y, k) => .4 * L[k] + .6 * G[k]);
const leafLocal = local(photoLeaf, 26, .9);
function plant({ mask, tone }, halo, options, { sun, clear } = {}) {
    if (halo) {
        const wide = blur(mask, halo * .7);
        erase(paper, field((x, y, k) => smooth(.1, .13, wide[k]) * (clear ? 1 - clear[k] : 1)));
    } else erase(paper, mask);
    const F0 = field((x, y, k) => mix(tone[k], leafLocal[k], .25));
    const bright = foliage(F0, mask, { light: .58, ...options });
    if (!sun) return over(paper, bright);
    const shady = foliage(F0, mask, { ...options, light: .36 });
    over(paper, field((x, y, k) => (sun[k] > noise(x / 9, y / 9, 77) * .5 + .25 ? bright[k] : shady[k])));
}
const hill = bushes([[[1146, 292], [1185, 252], [1280, 192], [1395, 124], [1470, 110], [1640, 114], [1640, 330], [1570, 330], [1545, 392], [1530, 450], [1500, 460], [1470, 410], [1420, 400], [1400, 440], [1372, 410], [1300, 384], [1240, 366], [1180, 346]]], 9, 14, 401, { loose: 1.5 });
{
    const top = blur(land, 1.5);
    for (let k = 0; k < N * N; k++) hill.mask[k] *= smooth(.1, .3, top[k]);
}
const far = bushes([[[392, 288], [560, 294], [650, 300], [600, 314], [540, 320], [470, 312], [410, 302]], [[440, 384], [470, 392], [512, 430], [566, 492], [530, 486], [480, 446], [446, 420]], [[730, 412], [780, 404], [830, 414], [860, 432], [800, 434], [748, 428]], [[1420, 545], [1440, 560], [1410, 620], [1384, 690], [1372, 680], [1392, 610]], [[1190, 384], [1240, 392], [1290, 412], [1300, 430], [1240, 414], [1196, 402]], [[1400, 452], [1440, 462], [1424, 500], [1406, 520], [1396, 484]], [[566, 500], [590, 508], [598, 524], [574, 520]]], 6, 9, 402, { loose: 1.7 });
const low = bushes([[[430, 772], [480, 742], [530, 744], [590, 776], [560, 794], [490, 800], [440, 800]], [[540, 856], [600, 838], [680, 850], [740, 846], [770, 862], [700, 884], [620, 892], [560, 880]], [[640, 912], [720, 918], [790, 900], [780, 936], [700, 952], [650, 940]], [[880, 866], [960, 872], [1030, 896], [1000, 910], [930, 900], [884, 890]], [[1206, 900], [1290, 846], [1340, 812], [1400, 806], [1470, 822], [1500, 856], [1500, 960], [1300, 1010], [1150, 1010], [1170, 940]], [[330, 846], [370, 838], [390, 852], [340, 862]], [[480, 900], [520, 908], [512, 922], [484, 916]], [[1040, 902], [1080, 898], [1088, 914], [1046, 918]]], 11, 18, 403, { loose: 1.3 });
const front = bushes([[300, 1066], [360, 1052], [420, 1080], [500, 1094], [580, 1050], [640, 1022], [720, 1010], [790, 1034], [860, 1030], [940, 1052], [1010, 1016], [1090, 996], [1180, 1010], [1260, 980], [1350, 960], [1440, 938], [1530, 912], [1640, 880], [1640, 1330], [300, 1330]], 30, 56, 404, { loose: .6 });
const walls = only(land, near, floor);
// Sombra que cada mata echa hacia la izquierda y abajo.
const cast = (m, dx, dy) => blur(field((x, y, k) => (x + dx < N && y >= dy ? m[(y - dy) * N + x + dx] : 0)), 3);
const farCast = cast(far.mask, 9, 9);
const lowCast = cast(low.mask, 13, 10);

// ---------- Cielo y mar de nubes: papel, copas en el horizonte y dos lomas con su panza ----------
const air = field((x, y, k) => 1 - land[k]);
const blue = blur(field((x, y, k) => smooth(.12, .26, B[k] - R[k]) * air[k] * (y < 98 ? 1 : 0)), 1.2);
const swells = [[[300, 150], 1], [[300, 206], 2]].map(([[, y0], s]) => Float32Array.from({ length: N }, (_, x) => {
    return y0 - noise(x / 120, s, 61) * 34 - noise(x / 38, s, 62) * 11 - noise(x / 12, s, 63) * 3;
}));
const belly = field((x, y, k) => swells.reduce((v, s, i) => Math.max(v, smooth(4, 16, y - s[x]) * smooth(46, 20, y - s[x]) * smooth(.42, .66, noise(x / 130, i, 64))), 0) * .42);
sky(paper, air, field((x, y, k) => Math.max(blue[k] * mix(.95, .6, y / 95), (1 - blue[k]) * Math.max(belly[k], .3 * smooth(92, 97, y) * smooth(112, 100, y)))), { thick: 1.5 });
drawContours(paper, blur(blue, 1.4), .5, { thick: 1.8, mask: field((x, y, k) => (y < 92 ? air[k] : 0)), breaks: .12, least: 90 });
swells.forEach((s, i) => stroke(Array.from(s, (y, x) => [x, y]).filter((_, x) => x % 2 === 0), 1.7, { seed: 65 + i, breaks: .4, tip: 30, mask: only(air, blur(land, 9)) }));

// ---------- Paredes de la olla ----------
// Hacia dónde baja la pendiente (x, y y grados; 90 es vertical), mezclado con la caída hacia el centro del piso.
const slope = (list, reach = 70) => {
    const c = list.map(([x, y, a]) => [...at(x, y), a * Math.PI / 90]);
    return field((x, y) => {
        let cs = 0;
        let sn = 0;
        for (const [px, py, a] of c) {
            const w = 1 / (((px - x) ** 2 + (py - y) ** 2) / (reach * reach) + .15) ** 2;
            cs += Math.cos(a) * w;
            sn += Math.sin(a) * w;
        }
        return .5 * Math.atan2(sn, cs);
    });
};
const seen = slope([[340, 330, 50], [470, 330, 62], [470, 420, 62], [440, 640, 46], [560, 680, 48], [620, 500, 60], [600, 360, 76], [700, 400, 82], [744, 470, 92], [718, 560, 100], [772, 540, 72], [830, 640, 60], [860, 420, 88], [880, 600, 78], [690, 730, 50], [860, 720, 60], [900, 560, 88], [1000, 380, 98], [990, 520, 100], [1100, 340, 104], [1130, 450, 112], [1030, 620, 112], [1060, 710, 116], [1200, 440, 99], [1250, 600, 104], [1330, 700, 112], [1430, 540, 114], [1430, 700, 124], [1590, 480, 100], [1590, 590, 118], [1540, 760, 100]]);
const middle = X(960);
const caida = field((x, y) => Math.atan2(1, -(x - middle) / 620 * mix(.25, 1.35, smooth(300, 820, y))));
const F = flow(L, 7, 2);
const way = (() => {
    const a = soften(blend(blend(seen, caida, .5), F.angle, field((x, y, k) => smooth(.5, .9, F.coherence[k]) * .22)), 6);
    return field((x, y, k) => a[k] + (noise(x / 80, y / 120, 61) - .5) * .16);
})();
// Lomos y canales: el lomo deja luz a la derecha y sombra a la izquierda.
const crests = [[30, .42, [515, 488], [545, 540], [580, 590], [622, 630], [668, 680]], [28, .4, [612, 415], [640, 480], [670, 550], [700, 612], [742, 668]], [40, .46, [750, 445], [752, 520], [758, 590], [772, 650], [800, 700]], [28, .4, [835, 495], [845, 555], [856, 610], [874, 670]], [44, .3, [1140, 312], [1122, 400], [1076, 486], [1036, 560], [1008, 640], [990, 710]], [30, .36, [395, 545], [455, 590], [520, 645], [572, 702], [632, 748]], [28, .3, [1010, 330], [990, 420], [972, 500], [955, 580], [942, 660]], [34, .24, [1262, 470], [1250, 560], [1222, 660], [1190, 740]], [34, .26, [1352, 440], [1338, 530], [1306, 640], [1262, 740]], [30, .3, [1470, 570], [1430, 650], [1382, 720], [1330, 780]]];
const relief = blank();
for (const [reach, amount, ...list] of crests) {
    const line = curve(list);
    const best = new Map();
    line.forEach(([px, py], i) => {
        const ends = Math.min(1, i / 34, (line.length - i) / 34);
        for (let y = Math.max(0, py - reach * 2.4 | 0); y < Math.min(N, py + reach * 2.4); y++) for (let x = Math.max(0, px - reach * 2.4 | 0); x < Math.min(N, px + reach * 2.4); x++) {
            const d = Math.hypot(x - px, y - py);
            const k = y * N + x;
            const b = best.get(k);
            if (!b || d < b[0]) best.set(k, [d, x - px, ends]);
        }
    });
    for (const [k, [d, dx, ends]] of best) relief[k] += ends * amount * Math.exp(-d / reach) * smooth(reach * 2.4, reach * 1.4, d) * (dx < 0 ? 1 : -.6) * smooth(0, 3, Math.abs(dx));
}
// Cornisas: curvas que rodean la olla entre el borde y el piso; cada una es un escalón con luz arriba y sombra abajo.
const rimY = profile([[330, 262], [570, 290], [890, 324], [1150, 282], [1330, 380], [1620, 420]]);
const footY = profile([[330, 720], [560, 760], [740, 748], [870, 737], [1060, 757], [1280, 830], [1620, 700]]);
const ledges = [[.09, 560, 1160, 2], [.2, 330, 780, 2.2], [.17, 880, 1170, 1.8], [.36, 330, 620, 2], [.42, 700, 1150, 1.8], [.4, 1190, 1420, 2.4], [.6, 380, 640, 1.8], [.68, 880, 1290, 2], [.82, 640, 1000, 1.7]].map(([t, x0, x1, w], n) => {
    const line = [];
    for (let x = Math.max(0, X(x0)); x <= Math.min(N - 1, X(x1)); x += 2) line.push([x, mix(rimY[x | 0], footY[x | 0], t) + (noise(x / 60, n + 1, 91) - .5) * 16 + (noise(x / 9, n + 1, 92) - .5) * 3]);
    return [line, w, n + 1];
});
const step = blank();
for (const [line, , seed] of ledges) line.forEach(([x, y0], i) => {
    const a = smooth(.3, .5, noise(i / 26, seed, 18)) * Math.min(1, i / 20, (line.length - i) / 20);
    const deep = mix(16, 40, noise(x / 24, seed, 93));
    for (let y = y0 | 0; y < y0 + deep; y++) for (const q of [x, x + 1]) if (q < N) step[y * N + q] = Math.max(step[y * N + q], a * (1 - (y - y0) / deep));
});
const broad = local(blurIn(L, walls, 15), 110, .8, .05, walls);
const P1 = blur(pale, 26);
const D1 = blur(dim, 20);
const foot = blur(floor, 34);
const heap = blur(poly([[1100, 740], [1140, 706], [1186, 730], [1236, 776], [1262, 820], [1200, 812], [1090, 786]], 0), 9);
const rocky = field((x, y, k) => Math.max(cliff[k], crag[k]));
const wallTone = field((x, y, k) => clamp(mix(mix(.45, .27, P1[k]), .74, D1[k]) - rocky[k] * .24 + (.5 - broad[k]) * .62 + relief[k] * .85 + smooth(.02, .4, foot[k]) * .32 + step[k] * .3 + farCast[k] * .45 + heap[k] * .4));
// Rayas de la caída: finas, más gruesas en la sombra; en la luz se cortan y dejan papel.
const vein = field((x, y, k) => {
    const u = x * Math.sin(way[k]) - y * Math.cos(way[k]);
    const v = x * Math.cos(way[k]) + y * Math.sin(way[k]);
    return noise(u / 11, v / 70, 71) * .6 + noise(u / 5, v / 26, 72) * .4 - .5;
});
// Costillas anchas: franjas largas de luz y de sombra que bajan hasta el piso.
const rib = field((x, y, k) => {
    const u = x * Math.sin(way[k]) - y * Math.cos(way[k]);
    const v = x * Math.cos(way[k]) + y * Math.sin(way[k]);
    return noise(u / 30, v / 330, 74) - .5;
});
const fall = (mask, dark, angle, { pitch = 3.8, thick = 2.15, from = .2, seed = 5 }) => ink(paper, lines(angle, { pitch, inside: (x, y) => mask[cell(x, y)] > .5 && dark[cell(x, y)] > from, seed, least: 16 }), (x, y, i, l) => {
    const border = (p) => p[0] < 5 || p[1] < 5 || p[0] > N - 6 || p[1] > N - 6;
    const d = dark[cell(x, y)];
    return thick * mix(.32, 1, smooth(from, .95, d)) * Math.min(1, border(l[0]) ? 1 : i / 9, border(l.at(-1)) ? 1 : (l.length - i) / 9);
}, { gone: .3 });
fall(walls, field((x, y, k) => wallTone[k] + vein[k] * mix(.26, .5, P1[k]) + rib[k] * mix(.46, .42, P1[k])), way, { seed: 5 });
fall(walls, field((x, y, k) => wallTone[k] - .3 + vein[k] * .3), field((x, y, k) => way[k] + .62), { thick: 2, from: .42, seed: 6 });
for (const [line, w, seed] of ledges) {
    const lit = ink(blank(), [line.map(([x, y]) => [x, y - 2.6])], (x, y, i, l) => 2.4 * smooth(.3, .45, noise(i / 26, seed, 18)) * Math.min(1, i / 14, (l.length - i) / 14));
    erase(paper, field((x, y, k) => lit[k] * walls[k]));
    stroke(line, w, { seed, breaks: .34, mask: walls });
}
for (const [n, list] of [[[485, 440], [500, 500], [540, 562], [590, 612], [640, 676], [690, 730]], [[655, 535], [690, 592], [722, 640], [760, 700]], [[800, 468], [816, 540], [834, 610], [862, 680]], [[1178, 425], [1158, 492], [1130, 550], [1108, 612], [1092, 682], [1066, 752]], [[1300, 440], [1290, 540], [1262, 640], [1226, 730]], [[1400, 500], [1384, 590], [1346, 690], [1300, 780]]].entries()) stroke(curve(list), 3, { seed: 20 + n, mask: walls, tip: 40 });
for (const m of [cliff, crag]) drawContours(paper, blur(m, 1.6), .5, { thick: 1.9, mask: walls, breaks: .2, smoothing: 5 });

// ---------- Piso del cráter: plano, claro y con la orilla cerrada ----------
erase(paper, floor);
{
    const rnd = random(83);
    for (let y = 700; y < 900; y += 6.4 * mix(.85, 1.15, rnd())) for (let x = X(630) + rnd() * 40; x < X(1290);) {
        const l = mix(26, 110, rnd());
        const line = [];
        for (let q = x; q < x + l; q += 2) line.push([q, y + (q - 600) * .045 + (noise(q / 50, y, 84) - .5) * 1.6]);
        stroke(line, 1.5, { seed: y, mask: floor, tip: 8 });
        x += l + mix(12, 70, rnd());
    }
}
drawContours(paper, blur(floor, 1), .5, { thick: 2.6, breaks: 0, smoothing: 6, mask: only(land, near) });

// ---------- Derrumbe: pocas piedras, con cara clara y cara rayada ----------
{
    const rnd = random(95);
    for (const [x0, y0, r] of [[1140, 722, 10], [1164, 734, 14], [1124, 744, 11], [1192, 750, 12], [1146, 756, 18], [1100, 766, 9], [1176, 772, 20], [1212, 774, 13], [1124, 780, 14], [1152, 792, 11], [1206, 798, 15], [1080, 784, 7], [1240, 806, 9]]) {
        const [cx, cy] = at(x0, y0);
        const n = 6 + (rnd() * 3 | 0);
        const turn = rnd() * 6;
        const rim = Array.from({ length: n }, (_, i) => {
            const a = turn + (i + rnd() * .5) / n * Math.PI * 2;
            const q = r * mix(.82, 1.12, rnd());
            return [cx + Math.cos(a) * q * 1.12, cy + Math.sin(a) * q * .8];
        });
        const m = polygon(rim, .8);
        erase(paper, field((x, y, k) => smooth(.1, .5, m[k])));
        const split = (rnd() - .5) * r * .4;
        for (let c = -r * 2; c < r * 2; c += 3.4) {
            const line = [];
            for (let v = -r * 1.4; v < r * 1.4; v += 1.5) line.push([cx + c + v * .45, cy + v]);
            ink(paper, [line], (x, y) => (m[cell(x, y)] > .6 && (x - cx) * .9 - (y - cy) * .8 < split + r * .45 ? 2 : 0));
        }
        const edge = [...rim, rim[0]];
        ink(paper, [edge], () => 1.6);
    }
}

// ---------- Loma: clara, con capas finas que siguen su forma ----------
erase(paper, near);
const soil = only(near, front.mask);
const st = local(blurIn(L, soil, 4), 60, .85, .05, soil);
const soilWay = soften(slope([[340, 850, -4], [450, 880, -5], [560, 830, -12], [700, 790, 4], [820, 840, 14], [360, 1000, 80], [440, 1050, 78], [520, 980, 62], [600, 1000, 70], [860, 960, -6], [960, 940, -10], [1060, 920, 40], [930, 1040, 20], [1240, 980, 60], [1420, 940, 115], [1560, 890, 60]], 50), 8);
const soilTone = field((x, y, k) => clamp(.31 + (.5 - st[k]) * .7 + lowCast[k] * .5));
fall(soil, field((x, y, k) => soilTone[k] + (noise(x / 60, y / 9, 73) - .5) * .5), soilWay, { pitch: 5.4, thick: 1.9, from: .27, seed: 19 });
for (const [n, list] of [[[330, 868], [420, 864], [500, 852], [560, 838]], [[330, 916], [400, 922], [480, 918], [530, 934], [570, 976]], [[690, 962], [760, 940], [860, 926], [960, 920], [1020, 934]], [[1010, 934], [1040, 966], [1060, 1000]]].entries()) stroke(curve(list), 2.2, { seed: 30 + n, mask: soil, breaks: .22 });
stroke(Array.from(nearY, (y, x) => [x, y + (noise(x / 19, 2, 31) - .5) * 9]).filter((_, x) => x % 2 === 0), 2.6, { seed: 36 });

// ---------- Matas, ramas secas y primer plano ----------
const slopeLight = blurIn(L, hill.mask, 16);
const hillMean = blurIn(L, hill.mask, 120);
const hillSun = field((x, y, k) => clamp(.66 + (slopeLight[k] - hillMean[k]) * 16 + (noise(x / 70, y / 40, 79) - .5) * .5));
const frontTop = Array.from({ length: N }, (_, x) => {
    let y = 0;
    while (y < N - 1 && front.mask[y * N + x] < .5) y++;
    return y;
});
const frontSun = field((x, y) => mix(1, .25, smooth(30, 170, y - frontTop[x])) + (noise(x / 90, y / 45, 78) - .5) * .9);
plant(far, 0, { seed: 42, size: 4.4, fat: 1.6, step: 2.7, crown: 6 });
plant(hill, 0, { seed: 43, size: 4.8, fat: 1.6, step: 2.7, crown: 7.5, light: .66 }, { sun: hillSun });
plant(low, 0, { seed: 44, size: 6, fat: 1.9, step: 3, crown: 9 });
plant(front, 9, { seed: 45, size: 8, fat: 2.3, step: 3.3, crown: 13, light: .62 }, { sun: frontSun, clear: low.mask });
// Cada rama nace dentro de una mata y termina en punta.
for (const [n, [w, ...list]] of [[4, [444, 1096], [434, 1020], [446, 960], [436, 904]], [2.4, [438, 1000], [418, 972], [412, 944]], [4, [838, 1060], [842, 1000], [832, 950], [842, 902]], [2.4, [836, 972], [856, 946], [862, 918]]].entries()) {
    const line = curve(list, 6);
    ink(paper, [line], (x, y, i, l) => w * mix(1, .16, i / l.length));
}
drawContours(paper, blur(land, 2.4), .5, { thick: 2.7, breaks: .04, smoothing: 3 });

export default paper;
