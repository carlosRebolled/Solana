// Monteverde: el puente colgante entre el bosque.
// El bosque sale de la foto; el puente se traza a mano, con coordenadas medidas en la foto original.
import { N, photo, field, clamp, smooth, mix, noise, blur, blurIn, lines, ink, blank, random, percentile } from './nucleo.mjs';
import { polygon, over, erase } from './zonas.mjs';
const X0 = 305;
const VX = 950;
const VY = 785; // punto de fuga del piso, en la foto original
const P = await photo('paisaje-monteverde', { left: X0, top: 0, side: 1280 });
const cell = (x, y) => clamp(y | 0, 0, N - 1) * N + clamp(x | 0, 0, N - 1);
const move = (pts) => pts.map(([x, y]) => [x - X0, y]);
const poly = (pts, soft = .7) => polygon(move(pts), soft);

// ---- Trazos a mano ----
// Curva suave que pasa por los puntos (Catmull-Rom), en pasos cortos.
function curve(pts, step = 2) {
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[Math.max(0, i - 1)];
        const b = pts[i];
        const c = pts[i + 1];
        const d = pts[Math.min(pts.length - 1, i + 2)];
        const n = Math.max(1, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
        for (let j = 0; j < n; j++) {
            const t = j / n;
            const f = (q) => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3);
            out.push([f(0), f(1)]);
        }
    }
    out.push(pts.at(-1));
    return out;
}
// Altura de una curva en cada x (se prolonga recta fuera de sus extremos).
const heightOf = (pts) => {
    const c = curve(pts, 1).sort((a, b) => a[0] - b[0]);
    return (x) => {
        let i = 0;
        let j = c.length - 1;
        if (x <= c[0][0]) {
            j = 12;
        } else if (x >= c[j][0]) {
            i = j - 12;
        } else {
            while (j - i > 1) {
                const m = (i + j) >> 1;
                if (c[m][0] <= x) i = m;
                else j = m;
            }
        }
        return c[i][1] + (x - c[i][0]) / (c[j][0] - c[i][0] || 1) * (c[j][1] - c[i][1]);
    };
};
const paper = blank();
const draw = (pts, width, on = paper) => ink(on, [move(pts)], typeof width === 'number' ? () => width : width); // `width(x, y, i, line)` en píxeles de la lámina
const white = (pts, width) => {
    const layer = blank();
    draw(pts, width, layer);
    erase(paper, layer);
};
const range = (a, b, step) => {
    const out = [];
    for (let v = a; step > 0 ? v <= b : v >= b; v += step) out.push(v);
    return out;
};

// ---- Medidas del puente (píxeles de la foto original) ----
const railL = { top: heightOf([[300, 1122], [380, 1080], [480, 1030], [540, 996], [600, 966], [650, 938], [700, 917], [740, 896], [780, 874], [820, 850], [850, 832], [892, 807]]), low: heightOf([[300, 1180], [340, 1154], [400, 1115], [450, 1080], [500, 1046], [560, 1012], [620, 977], [660, 953], [700, 933], [740, 911], [780, 888], [820, 862], [850, 841], [892, 811]]) };
const railR = { top: heightOf([[1002, 808], [1020, 820], [1045, 836], [1080, 850], [1120, 868], [1160, 889], [1200, 910], [1240, 930], [1280, 949], [1320, 970], [1380, 1000], [1440, 1032], [1500, 1063], [1540, 1084], [1592, 1112]]), low: heightOf([[1002, 811], [1020, 825], [1045, 842], [1080, 858], [1120, 877], [1160, 899], [1200, 922], [1240, 944], [1280, 966], [1320, 989], [1380, 1022], [1440, 1057], [1500, 1092], [1540, 1114], [1592, 1146]]) };
const bottomL = heightOf([[300, 2190], [700, 1325], [730, 1258], [765, 1182], [800, 1110], [840, 1020], [880, 930], [896, 893]]);
const bottomR = heightOf([[1002, 890], [1022, 938], [1047, 992], [1072, 1052], [1096, 1108], [1130, 1185], [1165, 1268], [1600, 2230]]);
const cableL = curve([[888, 445], [881, 475], [872, 510], [862, 540], [850, 566], [840, 588], [822, 613], [806, 638], [780, 672], [745, 711], [690, 768], [640, 810], [596, 855], [560, 886], [500, 941], [440, 1001], [384, 1062]]);
const cableR = curve([[992, 435], [999, 470], [1009, 510], [1022, 545], [1040, 580], [1060, 606], [1082, 632], [1105, 664], [1140, 705], [1160, 728], [1195, 766], [1240, 808], [1282, 850], [1320, 888], [1370, 936], [1420, 986], [1482, 1046], [1502, 1066]]);
const cableW = (x) => {
    const d = Math.abs(x - VX);
    return 3.1 + 15 * (d / 560) ** 1.5;
};

// ---- Bosque ----
// Kuwahara de 8 sectores: junta los píxeles en manchas limpias, con la orilla de cada hoja nítida.
function patches(F, r) {
    const S = Array.from({ length: 8 }, () => []);
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const d = Math.hypot(i, j);
        if (d > r + .3) continue;
        const a = (Math.atan2(j, i) + 2 * Math.PI) / (Math.PI / 4);
        for (let s = 0; s < 8; s++) {
            let q = Math.abs(a - s) % 8;
            q = Math.min(q, 8 - q);
            if (d < .5 || q <= 1) S[s].push([i, j]);
        }
    }
    return field((x, y) => {
        let sum = 0;
        let all = 0;
        for (const s of S) {
            let m = 0;
            let v = 0;
            for (const [i, j] of s) {
                const f = F[cell(x + i, y + j)];
                m += f;
                v += f * f;
            }
            m /= s.length;
            v = v / s.length - m * m;
            const w = 1 / (1e-5 + v) ** 4;
            sum += m * w;
            all += w;
        }
        return sum / all;
    });
}
const roots = [684, 742, 778, 803, 820, 836, 848, 858, 866, 873, 879];
const rods = [1198, 1145, 1110, 1085, 1068, 1054, 1044, 1035, 1027, 1020, 1014];
const yOn = (line) => heightOf(line.filter((_, i) => i % 6 === 0 || i === line.length - 1));
const cL = yOn(cableL);
const cR = yOn(cableR);
// El puente se borra de la foto antes de buscar hojas: si no, su brillo se confunde con follaje.
const steel = blank();
for (const c of [cableL, cableR]) draw(c, (x) => cableW(x + X0) + 13, steel);
for (const x of roots) draw([[x, cL(x)], [x, railL.top(x)]], 9, steel);
for (const x of rods) draw([[x, cR(x)], [x, railR.top(x)]], 9, steel);
for (const [x0, y0, x1, y1] of [[312, 1006, 392, 1090], [560, 828, 606, 950], [1284, 816, 1328, 932], [1498, 1000, 1562, 1084], [672, 750, 702, 830], [734, 698, 750, 760], [1186, 736, 1220, 812], [1138, 686, 1164, 746]]) over(steel, poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], 0));
for (const [q, a, b] of [[railL, 300, 892], [railR, 1002, 1592]]) {
    const xs = range(a, b, 4);
    over(steel, poly([...xs.map((x) => [x, q.top(x) - 7]), [b, 1290], [a, 1290]], 0));
}
const cord = blank();
for (const c of [cableL, cableR]) draw(c, (x) => cableW(x + X0) + 26, cord);
const root = field((x, y, k) => Math.sqrt(P.L[k]));
const clear = field((x, y, k) => 1 - clamp(steel[k]));
const nearby = blurIn(root, clear, 9);
const K = patches(field((x, y, k) => (steel[k] > .3 ? nearby[k] : root[k])), 3);
const mean = blur(K, 60);
const dev = blur(field((x, y, k) => (K[k] - mean[k]) ** 2), 60);
// Huecos de cielo: solo los que de verdad son cielo, no las hojas claras.
const gaps = field(() => 0);
for (const [x0, y0, x1, y1] of [[1030, 0, 1308, 205], [650, 0, 800, 70], [820, 0, 1030, 130]]) for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) gaps[cell(x - X0, y)] = 1;
const heaven = field((x, y, k) => 0);
{
    const raw = blur(field((x, y, k) => (gaps[k] && P.L[k] > .68 ? 1 : 0)), 2.4);
    for (let k = 0; k < N * N; k++) heaven[k] = smooth(.42, .58, raw[k] + ((noise(k % N / 15, (k / N | 0) / 15, 13) - .5) * .8 + (noise(k % N / 6, (k / N | 0) / 6, 12) - .5) * .7) * smooth(.02, .3, raw[k]) * smooth(.98, .7, raw[k]));
}
const deep = field((x, y) => {
    const q = Math.hypot((x + X0 - 950) / 150, (y - 700) / 330);
    return 1 - smooth(.35, 1.15, q);
}); // túnel de sombra al fondo del puente
// Tono de hoja: contraste parejo, para que también salgan las hojas que en la foto están en penumbra.
const near = blur(K, 24);
const nearDev = blur(field((x, y, k) => (K[k] - near[k]) ** 2), 30);
const local = field((x, y, k) => (K[k] - near[k]) / (Math.sqrt(nearDev[k]) + .012));
const tone = field((x, y, k) => clamp(.46 + (K[k] - mean[k]) / (Math.sqrt(dev[k]) + .03) * .16 + local[k] * .08 - deep[k] * .34));
const trunk = field((x, y) => smooth(318, 336, x + X0) * (1 - smooth(446, 474, x + X0)) * (1 - smooth(400, 470, y)));
// Rasguños casi verticales, como los troncos y las raíces que cuelgan en la foto; se inclinan un poco hacia el puente.
const way = field((x, y, k) => Math.PI / 2 + (1 - trunk[k]) * ((x + X0 - VX) / 640 * -.34 + (noise(x / 150, y / 190, 3) - .5) * .7) + (noise(x / 40, y / 90, 4) - .5) * .22);
// Fondo: tinta casi llena con líneas claras.
const amb = blur(K, 12);
const [low, high] = percentile(amb, [.12, .88]);
// Masas: dónde el bosque es claro y dónde es sombra; arriba entra la luz del cielo.
const wideAmb = blur(K, 20);
const [dim, lit] = percentile(wideAmb, [.15, .8]);
const mass = field((x, y, k) => clamp(smooth(dim, lit, wideAmb[k]) + .26 * (1 - smooth(120, 760, y)) - deep[k]));
const glow = blur(field((x, y, k) => (.5 * smooth(low, high, amb[k]) + .5 * smooth(-.6, 1.6, local[k]) + trunk[k] * .3 + .5 * (1 - smooth(140, 640, y))) * (1 - deep[k]) * (1 - clamp(cord[k]))), 1.6);
over(paper, field(() => 1));
const scratch = blank();
ink(scratch, lines(way, { pitch: 5.4, seed: 5, least: 9 }), (x, y, i, l) => (.25 + mix(1.2, 4.3, smooth(.3, .85, mass[cell(x, y)])) * glow[cell(x, y)]) * smooth(.24, .46, noise(x / 7, y / 34, 6) * .8 + glow[cell(x, y)] * .45) * mix(.7, 1.15, noise(x / 12, y / 12, 5)) * (1 - deep[cell(x, y)] * .9) * (y < 9 || y > N - 9 ? 1 : Math.min(1, i / 6, (l.length - i) / 6)), { gone: .75 });
erase(paper, scratch);
erase(paper, heaven);
// Hoja: base, punta, medio ancho y comba. Se dibuja con orilla de tinta, nervio y venas; las venas engordan en la mitad de sombra.
const profile = (s, round) => {
    if (s <= 0 || s >= 1) return 0;
    const slim = 2.02 * s ** .6 * (1 - s) ** .8;
    return round ? mix(slim, Math.sqrt(Math.max(0, 1 - (2 * s - 1.06) ** 2)) * (1 - .5 * smooth(.62, 1, s)), round * .8) : slim;
};
function leaf({ x, y, a, len, wide, bend = 0, value, flip = 1, round = 0 }) {
    const cx = Math.cos(a);
    const cy = Math.sin(a);
    const r = len / 2 + wide * .6 + 3;
    const pitch = clamp(len / 9, 3.4, 6);
    const rib = clamp(len / 40, .45, 1.1);
    const big = smooth(13, 24, len);
    for (let j = Math.max(0, Math.floor(y - r)); j <= Math.min(N - 1, y + r); j++) for (let i = Math.max(0, Math.floor(x - r)); i <= Math.min(N - 1, x + r); i++) {
        const dx = i - x;
        const dy = j - y;
        const s = (dx * cx + dy * cy) / len + .5;
        if (s < -.12 || s > 1.12) continue;
        const q = -dx * cy + dy * cx - bend * len * (4 * s * (1 - s) - .6);
        const h = wide * profile(s, round);
        const inside = h - Math.abs(q);
        const k = j * N + i;
        const halo = clamp(inside + 2 + big * .6) * (s > -.04 && s < 1.04 ? 1 : 0);
        if (halo > 0) paper[k] = Math.max(paper[k], halo);
        const body = clamp(inside + .5);
        if (!body) continue;
        const half = q * flip > 0 ? 1 : 0;
        const depth = Math.abs(q) / (h + .01);
        const here = value + big * clamp((K[k] - near[k]) * 1.6 - .1, -.16, .16);
        const dark = clamp(1 - here * (half ? .9 : 1.4));
        const phase = (s * len - Math.abs(q) * .75) / pitch;
        const gap = Math.abs(phase - Math.round(phase)) * pitch;
        const thick = pitch * clamp(dark * mix(1.2, .5, depth)) / 2;
        const vein = (half ? Math.max(thick, .62 * (1 - depth * .4)) : thick) * big;
        const rim = clamp((inside - .9) / .8);
        const lines = clamp(vein - gap + .5) * smooth(.36, .5, vein) * rim;
        const nerve = clamp(rib * (1.15 - s) * 1.1 - Math.abs(q) + .5) * smooth(1, .9, s) * (len > 14 ? 1 : 0);
        paper[k] = Math.min(paper[k], mix(paper[k], Math.max(lines, nerve), body));
    }
}
// Hojas de la derecha, medidas en la foto: pecíolo, punta, ancho y luz.
const ovate = [[1495, 174, 1486, 133, 29, .95], [1332, 182, 1362, 153, 27, .75], [1398, 190, 1438, 166, 22, .75], [1302, 204, 1268, 176, 26, .95], [1310, 203, 1342, 190, 9, .7], [1326, 217, 1292, 214, 20, .7], [1427, 204, 1397, 200, 16, .65], [1393, 238, 1363, 208, 20, .85], [1452, 246, 1416, 212, 30, 1], [1426, 248, 1392, 246, 20, .65], [1440, 252, 1438, 290, 38, .85], [1504, 292, 1470, 268, 32, .6], [1454, 200, 1430, 180, 16, .4], [1462, 196, 1498, 186, 12, .5], [1460, 244, 1492, 216, 18, .55], [1462, 244, 1490, 238, 9, .85], [1472, 228, 1448, 208, 12, .6], [1510, 228, 1490, 212, 12, .6], [1518, 224, 1545, 212, 10, .8], [1545, 212, 1588, 212, 12, .85], [1541, 211, 1528, 194, 9, .8], [1534, 250, 1505, 255, 26, .9], [1548, 268, 1553, 237, 24, .95], [1558, 314, 1540, 284, 28, .85], [1532, 318, 1502, 298, 24, .65], [1588, 290, 1560, 276, 14, .7], [1515, 357, 1516, 326, 30, .4], [1512, 357, 1480, 346, 9, .75], [1545, 392, 1510, 362, 22, 1], [1556, 386, 1562, 354, 28, 1], [1538, 424, 1508, 392, 12, .9], [1534, 416, 1568, 404, 16, .95], [1540, 430, 1562, 448, 12, .9], [1338, 182, 1360, 196, 14, .5], [1398, 188, 1376, 158, 8, .65], [1520, 178, 1492, 172, 6, .7], [1532, 160, 1558, 176, 12, .5], [1466, 440, 1466, 410, 28, .35], [1438, 436, 1424, 420, 22, .3], [1250, 516, 1286, 508, 9, .75], [1327, 548, 1329, 520, 27, .55], [1362, 508, 1392, 530, 15, .6], [1358, 520, 1340, 506, 20, .45], [1400, 526, 1430, 502, 22, .6], [1398, 516, 1388, 498, 16, .35], [1332, 550, 1366, 558, 24, .45], [1298, 552, 1284, 544, 14, .6], [1296, 562, 1270, 558, 12, .75], [1330, 550, 1304, 542, 6, .6], [1310, 578, 1292, 582, 13, .5], [1312, 580, 1328, 588, 10, .45], [1302, 604, 1330, 596, 7, .55], [1238, 580, 1258, 576, 12, .5], [1412, 592, 1380, 572, 14, .95], [1434, 618, 1410, 584, 12, .95], [1436, 610, 1470, 594, 17, .95], [1540, 540, 1522, 516, 17, .95], [1560, 538, 1553, 512, 12, .75], [1564, 508, 1538, 490, 7, .7], [1511, 586, 1524, 562, 20, .7], [1518, 566, 1540, 548, 18, .7], [1512, 586, 1490, 572, 7, .75], [1508, 590, 1484, 598, 9, .55], [1594, 612, 1565, 590, 30, .7], [1590, 620, 1562, 616, 8, .7], [1266, 612, 1242, 622, 12, .5], [1344, 736, 1340, 712, 16, .4], [1398, 700, 1376, 718, 6, .4], [1414, 676, 1450, 690, 16, .3], [1450, 692, 1492, 694, 16, .3], [1492, 688, 1516, 662, 8, .4], [1500, 700, 1530, 705, 18, .28], [1566, 508, 1588, 488, 24, .5], [1592, 530, 1564, 522, 18, .6], [1446, 844, 1392, 818, 34, .75], [1484, 892, 1483, 856, 28, .9], [1531, 889, 1518, 864, 20, .7], [1418, 902, 1366, 892, 24, .6], [1474, 886, 1428, 880, 22, .55], [1481, 898, 1440, 916, 18, .6], [1500, 902, 1474, 896, 7, .65], [1540, 906, 1518, 890, 12, .55], [1492, 936, 1502, 916, 17, .7], [1478, 948, 1496, 940, 14, .55], [1594, 948, 1550, 910, 34, .85], [1592, 862, 1576, 820, 36, .65], [1590, 870, 1560, 856, 12, .6], [1370, 850, 1318, 836, 20, .45], [1290, 770, 1286, 742, 26, .42], [1340, 818, 1346, 790, 22, .4], [1384, 838, 1372, 816, 20, .45], [1408, 850, 1380, 836, 10, .42], [1410, 890, 1424, 852, 32, .33], [1450, 842, 1492, 812, 34, .38], [1511, 842, 1528, 798, 38, .32], [1512, 854, 1480, 826, 16, .45], [1560, 860, 1515, 858, 24, .32], [1552, 806, 1566, 785, 10, .4], [1386, 794, 1380, 760, 34, .36], [1440, 790, 1438, 770, 18, .32], [1404, 762, 1368, 752, 14, .42], [1446, 745, 1464, 768, 12, .38], [1460, 985, 1432, 978, 14, .6], [1580, 988, 1532, 982, 20, .45], [1472, 1004, 1452, 1002, 14, .62], [1494, 965, 1468, 975, 16, .42], [1252, 848, 1278, 852, 12, .5], [1352, 980, 1374, 958, 8, .55], [1436, 1012, 1402, 1006, 16, .55], [1484, 1010, 1462, 1018, 14, .45]];
// Hojas grandes de la izquierda: contorno, nervio y la luz de la foto por dentro.
const hearts = [ { on: [[540, 462], [552, 466], [566, 478], [580, 492], [594, 506], [606, 522], [621, 536], [606, 532], [594, 524], [584, 512], [572, 504], [562, 502], [566, 490], [554, 474]], mid: [545, 464, 620, 534] }, { on: [[494, 466], [490, 452], [484, 438], [474, 434], [462, 440], [452, 452], [448, 468], [450, 482], [464, 496], [474, 510], [486, 516], [494, 526], [504, 530], [516, 526], [528, 512], [530, 496], [532, 480], [540, 470], [536, 458], [524, 446], [510, 438], [500, 442], [500, 456]], mid: [495, 468, 501, 528] }, { on: [[436, 500], [438, 482], [430, 468], [418, 461], [402, 464], [393, 480], [389, 500], [387, 512], [393, 522], [400, 534], [410, 548], [420, 556], [430, 553], [434, 551], [442, 558], [452, 557], [460, 548], [470, 540], [480, 526], [478, 516], [468, 506], [472, 492], [462, 484], [450, 490], [442, 498]], mid: [435, 502, 420, 556] }, { on: [[558, 518], [554, 502], [546, 492], [536, 488], [528, 494], [528, 510], [532, 530], [532, 540], [542, 554], [552, 568], [566, 578], [580, 582], [588, 588], [592, 578], [604, 570], [606, 552], [600, 536], [592, 518], [580, 510], [568, 512]], mid: [558, 520, 588, 586] }, { on: [[606, 562], [612, 550], [622, 546], [636, 556], [644, 570], [650, 590], [648, 600], [636, 594], [628, 602], [618, 590], [610, 576]], mid: [612, 558, 642, 594] }, { on: [[556, 606], [568, 602], [580, 610], [596, 620], [606, 642], [617, 662], [600, 660], [586, 656], [574, 640], [562, 624]], mid: [562, 608, 615, 660] }, { on: [[290, 600], [318, 594], [336, 598], [350, 602], [372, 594], [390, 596], [400, 603], [394, 616], [384, 624], [378, 638], [360, 630], [358, 646], [340, 654], [324, 662], [290, 664]], mid: [350, 606, 314, 662] }, { on: [[638, 736], [648, 724], [662, 724], [676, 732], [660, 738], [648, 744]], mid: [640, 738, 674, 731] }, { on: [[636, 738], [622, 730], [600, 728], [588, 732], [596, 744], [606, 748], [610, 764], [622, 752], [626, 780], [640, 798], [656, 806], [664, 812], [676, 816], [690, 800], [712, 800], [704, 780], [690, 766], [676, 752], [656, 742]], mid: [638, 740, 698, 812] }, { on: [[400, 856], [396, 836], [406, 826], [418, 832], [420, 846], [412, 860]], mid: [402, 856, 410, 828] }, { on: [[392, 862], [400, 850], [392, 830], [382, 830], [378, 842], [366, 854], [356, 864], [362, 878], [360, 888], [372, 898], [383, 905], [398, 898], [410, 888], [412, 876], [404, 866]], mid: [388, 860, 383, 904] }, { on: [[458, 878], [470, 872], [480, 880], [500, 878], [512, 890], [504, 904], [486, 912], [482, 920], [470, 908], [462, 896]], mid: [462, 880, 502, 902] }, { on: [[440, 892], [436, 878], [428, 874], [416, 884], [414, 896], [420, 910], [430, 926], [442, 938], [452, 940], [454, 928], [462, 930], [468, 920], [462, 906], [452, 896]], mid: [440, 894, 447, 938] }, { on: [[512, 888], [520, 880], [528, 890], [532, 906], [520, 914], [510, 926], [500, 920], [504, 906]], mid: [520, 884, 508, 924] }, { on: [[290, 735], [316, 744], [312, 756], [320, 770], [316, 778], [290, 772]], mid: [290, 740, 318, 774] }, { on: [[290, 776], [312, 782], [322, 800], [320, 820], [318, 846], [308, 826], [290, 812]], mid: [298, 778, 318, 842] }, { on: [[290, 676], [312, 690], [328, 708], [340, 728], [338, 745], [322, 728], [308, 706], [290, 698]], mid: [292, 684, 338, 742] }, { on: [[735, 420], [746, 436], [744, 456], [736, 468], [724, 456], [720, 440], [726, 428]], mid: [734, 420, 736, 466] }];
const taken = new Uint8Array(N * N);
for (const h of hearts) {
    const ring = curve([...h.on, h.on[0]], 2);
    h.mask = poly(ring, .6);
    h.ring = ring;
    for (let k = 0; k < N * N; k++) if (h.mask[k] > .3) taken[k] = 1;
}
function heart({ mask, ring, mid: [x0, y0, x1, y1] }) {
    const v = [];
    for (let k = 0; k < N * N; k++) if (mask[k] > .5) v.push(K[k]);
    v.sort((a, b) => a - b);
    const lo = v[v.length * .06 | 0];
    const hi = v[v.length * .8 | 0];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const cx = (x1 - x0) / len;
    const cy = (y1 - y0) / len;
    const pitch = 5.2;
    draw([...ring, ring[1]], 5);
    erase(paper, field((x, y, k) => smooth(.45, .95, mask[k])));
    const soft = blurred;
    for (let k = 0; k < N * N; k++) if (mask[k] > .02) {
        const dx = k % N + X0 - x0;
        const dy = (k / N | 0) - y0;
        const s = dx * cx + dy * cy;
        const q = -dx * cy + dy * cx;
        const aq = Math.abs(q);
        const dark = clamp(1.05 - smooth(lo, hi, soft[k]) * 1.05);
        const phase = (s - aq * .55 - aq * aq * .004) / pitch;
        const gap = Math.abs(phase - Math.round(phase)) * pitch;
        const w = pitch * (dark * .92) / 2;
        const main = Math.abs(phase / 3 - Math.round(phase / 3)) * pitch * 3;
        const t = Math.max(w > .35 ? clamp(w - gap + .5) : 0, clamp(.75 - main + .5) * .9 * smooth(1, 6, aq), s > -2 && s < len ? clamp(1.5 * (1.1 - s / len * .7) - aq + .5) : 0);
        paper[k] = Math.max(paper[k], t * smooth(.3, .7, mask[k]));
    }
}
const blurred = blur(K, 1.6);
// Busca las demás hojas en la foto: óvalos claros rodeados de sombra, de varios tamaños y direcciones; se quedan los mejores sin encimarse mucho.
const used = new Uint8Array(N * N);
function findLeaves(sizes, least, share) {
    const found = [];
    const inner = [];
    const outer = [];
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) inner.push([i * .17, j * .5]);
    for (let i = 0; i < 16; i++) {
        const t = i * Math.PI / 8;
        outer.push([Math.cos(t) * .62, Math.sin(t) * 1.5]);
    }
    for (const len of sizes) {
        const wide = len * .27;
        const step = Math.max(2, len / 9);
        for (let d = 0; d < 12; d++) {
            const a = d * Math.PI / 12;
            const cx = Math.cos(a);
            const cy = Math.sin(a);
            const put = (l) => l.map(([u, v]) => [u * len * cx - v * wide * cy, u * len * cy + v * wide * cx]);
            const I = put(inner);
            const O = put(outer);
            for (let y = 2; y < N; y += step) for (let x = 2; x < N; x += step) {
                const k = cell(x, y);
                if (under[k] || taken[k] || heaven[k] > .3) continue;
                let m = 0;
                let v = 0;
                for (const [i, j] of I) {
                    const f = K[cell(x + i, y + j)];
                    m += f;
                    v += f * f;
                }
                m /= I.length;
                let o = 0;
                for (const [i, j] of O) o += K[cell(x + i, y + j)];
                o /= O.length;
                if (m <= o) continue;
                const score = (m - o - .6 * Math.sqrt(Math.max(0, v / I.length - m * m))) / (Math.sqrt(nearDev[k]) + .012) * (len / 20) ** .3;
                if (len < 14 && (y < 430 || mass[k] < .5)) continue;
                if (score > mix(least * 3.4, least * (y < 430 ? 1.35 : 1), smooth(.25, .7, mass[k]))) found.push({ x, y, a, len, wide, score });
            }
        }
    }
    found.sort((p, q) => q.score - p.score);
    const kept = [];
    for (const f of found) {
        const cx = Math.cos(f.a);
        const cy = Math.sin(f.a);
        let hit = 0;
        let all = 0;
        const spots = [];
        for (let u = -.45; u <= .46; u += .09) for (let v = -.9; v <= .91; v += .3) {
            const h = profile(u + .5) * f.wide * v;
            const k = cell(f.x + u * f.len * cx - h * cy, f.y + u * f.len * cy + h * cx);
            all++;
            hit += used[k] + 2 * (taken[k] && used[k]);
            spots.push(k);
        }
        if (hit / all > share) continue;
        kept.push(f);
        for (const k of spots) for (const q of [k, k + 1, k + N, k + N + 1, k - 1, k - N]) if (q >= 0 && q < N * N) used[q] = 1;
    }
    return kept;
}
// Debajo del puente no se buscan hojas (barandas, piso y torre).
const under = blur(poly([[300, 1112], [380, 1070], [600, 958], [780, 872], [796, 862], [806, 645], [850, 570], [885, 440], [1008, 440], [1040, 570], [1090, 645], [1098, 852], [1120, 860], [1280, 942], [1440, 1026], [1590, 1108], [1590, 1290], [300, 1290]], 0), 0).map((v) => (v > .5 ? 1 : 0));
const own = ovate.map(([x0, y0, x1, y1, w, v], i) => ({ x: (x0 + x1) / 2 - X0, y: (y0 + y1) / 2, a: Math.atan2(y1 - y0, x1 - x0), len: Math.hypot(x1 - x0, y1 - y0) * 1.05, wide: w / 2, value: v, flip: x1 > x0 ? 1 : -1, bend: (noise(i * 3.7, 1, 2) - .5) * .12, round: smooth(.32, .55, w / Math.hypot(x1 - x0, y1 - y0)) }));
for (const f of own) for (let u = -.45; u <= .46; u += .04) for (let v = -.9; v <= .91; v += .15) taken[cell(f.x + u * f.len * Math.cos(f.a) - v * f.wide * Math.sin(f.a), f.y + u * f.len * Math.sin(f.a) + v * f.wide * Math.cos(f.a))] = 1;
{
    const wide = blur(Float32Array.from(taken), 1.5);
    for (let k = 0; k < N * N; k++) if (wide[k] > .3 || heaven[k] > .4 || cord[k] > .3) taken[k] = 1;
}
const rnd = random(77);
used.set(taken);
const leaves = findLeaves([8, 11, 15, 20, 27, 36], .13, .22);
const faint = findLeaves([19, 25, 32, 38], .035, .1);
for (const f of faint) f.faint = true;
leaves.push(...faint);
for (const f of leaves) {
    const cx = Math.cos(f.a);
    const cy = Math.sin(f.a);
    let t = 0;
    for (let u = -.3; u <= .31; u += .1) t += tone[cell(f.x + u * f.len * cx, f.y + u * f.len * cy)] / 7;
    f.value = clamp((t - .26) / .22, .4, 1);
    if (f.faint) f.value = mix(.24, .56, mass[cell(f.x, f.y)]);
    f.flip = cx > 0 ? 1 : -1;
    if (rnd() < .5) {
        f.a += Math.PI;
        f.flip *= -1;
    }
    f.bend = (rnd() - .5) * .16;
    f.a += (rnd() - .5) * .16;
    f.len *= 1.16;
    f.wide *= mix(.95, 1.25, rnd());
}
// En la penumbra las hojas van en ramitas de tres, para que no parezcan sueltas en el aire.
for (const f of leaves.filter((l) => l.faint)) {
    const bx = f.x - Math.cos(f.a) * f.len / 2;
    const by = f.y - Math.sin(f.a) * f.len / 2;
    f.stem = f.len * .7;
    for (const w of [-1, 1]) {
        const a = f.a + w * mix(.75, 1.15, rnd());
        const len = f.len * mix(.62, .92, rnd());
        const d = len / 2 + 2;
        const leafy = { ...f, a, len, wide: len * mix(.24, .34, rnd()), x: bx + Math.cos(a) * d, y: by + Math.sin(a) * d, stem: 0, value: f.value * mix(.7, 1.3, rnd()), flip: Math.cos(a) > 0 ? 1 : -1 };
        const k = cell(leafy.x, leafy.y);
        const e = cell(bx + Math.cos(a) * len, by + Math.sin(a) * len);
        if (!under[k] && !taken[k] && !under[e] && !taken[e]) leaves.push(leafy);
    }
}
// Pecíolo: rayita clara que une la hoja con su rama.
const petiole = (f) => {
    const l = f.stem ?? f.len * .3;
    if (!l || f.len < 17) return;
    const x = f.x - Math.cos(f.a) * f.len * .5 + X0;
    const y = f.y - Math.sin(f.a) * f.len * .5;
    const a = f.a + Math.PI + f.bend * 3;
    const pts = curve([[x, y], [x + Math.cos(a) * l * .5, y + Math.sin(a) * l * .5], [x + Math.cos(a + .35 * f.flip) * l, y + Math.sin(a + .35 * f.flip) * l]], 2);
    if (pts.some(([u, v]) => {
        const k = cell(u - X0, v);
        return under[k] || cord[k] > .3;
    })) return;
    draw(pts, 3);
    white(pts, (u, v, i, q) => 1.5 - .7 * i / q.length);
};
for (const f of leaves) if (f.len < 17) f.wide *= mix(.72, 1.05, f.value);
for (const list of [leaves, own]) for (const f of list.sort((p, q) => (q.faint ? 1 : 0) - (p.faint ? 1 : 0) || p.value - q.value)) {
    if (list === leaves) petiole(f);
    leaf(f);
}
for (const [x0, y0, x1, y1] of [[1410, 890, 1420, 866], [1449, 843, 1475, 819], [1511, 842, 1523, 814]]) white(curve([[x0, y0], [x1, y1]]), 2);
for (const h of hearts) heart(h);

// ---- Torre del fondo: líneas claras y finas sobre la sombra ----
const beam = (pts, w) => {
    const fade = (x, y) => 1 - .75 * smooth(700, 880, y);
    draw(pts, w + 3);
    white(curve(pts, 3), (x, y) => w * fade(x, y));
};
for (const [a, b, w] of [[[908, 440], [908, 812], 3.2], [[976, 440], [976, 812], 3.2], [[886, 468], [886, 800], 1.6], [[1003, 468], [1003, 800], 1.6], [[912, 442], [972, 442], 3], [[912, 506], [972, 506], 3.4], [[912, 626], [972, 626], 2.6], [[912, 698], [972, 698], 2.8], [[912, 446], [972, 502], 1.7], [[972, 446], [912, 502], 1.7], [[912, 630], [972, 694], 1.6], [[972, 630], [912, 694], 1.6]]) beam([a, b], w);
for (const [xa, xb, from] of [[908, 886, 470], [976, 1003, 470]]) for (let y = from; y < 690; y += 48) beam([[xa, y], [xb, y + 48]], 1.2);

// ---- Mallas ----
const wires = blank();
function mesh(side) {
    // side −1 izquierda, 1 derecha
    const top = side < 0 ? railL.low : railR.low;
    const bottom = side < 0 ? bottomL : bottomR;
    const far = side < 0 ? 58 : 54;
    const lip = (x) => top(x) + (side < 0 ? .012 : .034) * Math.abs(x - VX);
    const edgeIn = VX + side * far;
    const edgeOut = side < 0 ? 300 : 1592;
    const xs = range(edgeIn, edgeOut, side * 4);
    xs.push(edgeOut);
    const panel = poly([...xs.map((x) => [x, top(x)]), ...xs.reverse().map((x) => [x, Math.min(1400, bottom(x))])]);
    over(paper, panel);
    const rows = 17;
    const c = 1.02e-4; // la malla en perspectiva: columnas parejas en 1/distancia, filas parejas en altura
    const last = Math.ceil(1 / (c * far)) + rows;
    for (const way of [1, -1]) for (let k = -rows; k <= last + rows; k++) {
        const line = [];
        for (let j = 0; j <= 240; j++) {
            const v = j / 240;
            const z = c * (k + way * v * rows);
            if (z <= 1 / 700 || z >= 1 / far) continue;
            const x = VX + side / z;
            const y = mix(lip(x), bottom(x), v);
            if (y > 1300) continue;
            line.push([x, y]);
        }
        if (line.length < 2) continue;
        draw(line, (px) => {
            const d = Math.abs(px + X0 - VX);
            const gap = d * d * c;
            const odd = k & 1 ? smooth(4, 7.5, gap) : k & 2 ? smooth(1.6, 3.2, gap) : 1;
            const w = mix(.45, 1, smooth(54, 150, d)) * (way > 0 ? 1.9 : 1.6) * (.62 + d / 420);
            return odd * w < .7 && odd < 1 ? 0 : Math.max(.8, w * odd);
        }, wires);
    }
}
over(paper, poly([[893, 811], [893, 895], [730, 1258], [712, 1300], [760, 1300], [900, 905]]));
over(paper, poly([[1002, 811], [1002, 890], [1096, 1108], [1178, 1300], [1130, 1300], [1000, 905]]));
mesh(-1);
mesh(1);
for (const [low, a, b] of [[bottomL, 893, 716], [bottomR, 1003, 1176]]) draw(range(a, b, Math.sign(b - a) * 3).map((x) => [x, low(x) - 1]), (x) => .5 + Math.abs(x + X0 - VX) / 90, wires);
erase(paper, wires);
for (const x of [448, 656, 772, 822, 856]) {
    const w = 1 + (VX - x) / 110;
    const pts = [[x, railL.low(x)], [x, Math.min(1290, bottomL(x))]];
    draw(pts, w + 3.5);
    white(pts, w);
}
for (const x of [1462, 1226, 1124, 1072]) {
    const w = 1 + (x - VX) / 110;
    const pts = [[x, railR.low(x)], [x, Math.min(1290, bottomR(x))]];
    draw(pts, w + 3.5);
    white(pts, w);
}

// ---- Piso de rejilla ----
const floorL = (y) => VX - .428 * (y - VY);
const floorR = (y) => VX + .405 * (y - VY);
const floor = poly([[floorL(908), 908], [floorR(908), 908], [floorR(1290), 1290], [floorL(1290), 1290]]);
erase(paper, floor);
const light = blur(P.L, 7);
const gloom = (x, y) => clamp(1 - (light[cell(x, y)] - .16) / .34);
const ribs = 26;
for (let i = 0; i <= ribs; i++) {
    const t = mix(-.428, .405, i / ribs);
    draw([...range(908, 1284, 3)].map((y) => [VX + t * (y - VY), y]), (x, y) => (y < 1010 && i & 1 ? 0 : Math.max(.95, (.4 + (y - VY) / 340) * mix(.55, 1.3, gloom(x, y))) + 4.2 * smooth(975, 906, y)));
}
for (const [y, w] of [[934, 1.4], [974, 1.5], [1010, 1.4], [1072, 1.4], [1087, 3], [1186, 3.2], [1212, 3.6]]) draw([[floorL(y), y], [floorR(y), y - 3]], w);
for (let z = 1 / 500, n = 0; z < 1 / 150; z += 5.6e-5, n++) {
    const y = VY + 1 / z;
    const front = y > 1212;
    if (y > 1284 || (!front && n % (y < 1010 ? 6 : 4))) continue;
    draw(range(floorL(y), floorR(y), 2).map((x) => [x, y]), (x) => (front ? mix(1, 1.9, gloom(x, y)) : mix(1, 1.7, gloom(x, y))));
}
draw([[floorL(908), 908], [floorL(1285), 1285]], (x, y) => 1 + (y - 900) / 90);
draw([[floorR(908), 908], [floorR(1285), 1285]], (x, y) => 1 + (y - 900) / 90);

// ---- Tirantes y cables ----
const hang = (x, y0, y1, w) => {
    draw([[x, y0], [x, y1]], w + 3);
    white([[x, y0], [x, y1]], w);
};
for (const x of roots) hang(x, cL(x), railL.top(x) + 1, .9 + (VX - x) / 130);
for (const x of rods) hang(x, cR(x), railR.top(x) + 1, .9 + (x - VX) / 130);
function rope(line) {
    const W = (x) => cableW(x);
    draw(line, (x) => W(x + X0) + 5);
    white(line, (x) => W(x + X0));
    let run = 0;
    for (let i = 1; i < line.length; i++) {
        const [x0, y0] = line[i - 1];
        const [x1, y1] = line[i];
        const l = Math.hypot(x1 - x0, y1 - y0);
        run += l;
        const w = W(x1);
        const step = Math.max(4.2, w * .5);
        let nx = -(y1 - y0) / l;
        let ny = (x1 - x0) / l;
        if (ny < 0) {
            nx = -nx;
            ny = -ny;
        }
        const tx = (x1 - x0) / l;
        const ty = (y1 - y0) / l;
        if (run > step) {
            run -= step;
            if (w > 5.5) draw(range(-1, 1.01, .25).map((q) => [x1 + nx * q * w / 2 + tx * q * w * .28, y1 + ny * q * w / 2 + ty * q * w * .28]), (x, y, j) => mix(.3, w * .2, j / 8));
        }
    }
    const off = line.map(([x, y], i) => {
        const [ax, ay] = line[Math.max(0, i - 1)];
        const [bx, by] = line[Math.min(line.length - 1, i + 1)];
        const l = Math.hypot(bx - ax, by - ay);
        let nx = -(by - ay) / l;
        let ny = (bx - ax) / l;
        if (ny < 0) {
            nx = -nx;
            ny = -ny;
        }
        const w = W(x) * .45;
        return [x + nx * w, y + ny * w];
    });
    draw(off, (x) => W(x + X0) * .2);
}
rope(cableL);
rope(cableR);
rope(curve([[296, 1122], [325, 1100], [358, 1080]]));

// ---- Barandas ----
for (const [r, a, b, s] of [[railL, 300, 892, 1], [railR, 1592, 1002, -1]]) {
    const xs = range(a, b, s * 3);
    const T = xs.map((x) => [x, r.top(x)]);
    const B = xs.map((x) => [x, r.low(x)]);
    over(paper, poly([...T.map(([x, y]) => [x, y - 2.5]), ...[...B].reverse()]));
    erase(paper, poly([...T, ...[...B].reverse()]));
    const w = (x) => .8 + Math.abs(x + X0 - VX) / 230;
    draw(T, (x) => w(x) * .9);
    draw(B, (x) => w(x) * 1.25);
    for (const [q, m] of [[.42, .55], [.58, .6], [.7, .75], [.82, .9]]) draw(xs.map((x) => [x, mix(r.top(x), r.low(x), q)]), (x, y, i) => (Math.abs(x + X0 - VX) < 130 && m < .8 ? 0 : w(x) * m * smooth(.25, .5, noise(i / 26, q * 20, 5) + q * .35)));
}

// ---- Abrazaderas ----
// Cada placa: contorno, canto en sombra con líneas y un perno.
function plate(pts, side, lineW = 1.5) {
    const ring = [...pts, pts[0]];
    draw(ring, 5);
    erase(paper, poly(pts, .5));
    draw(ring, 1.4);
    const [a, b, c, d] = pts;
    for (const q of [.56, .68, .79, .89]) {
        const t = side > 0 ? q : 1 - q;
        draw(curve([[mix(a[0], b[0], t), mix(a[1], b[1], t) + 3], [mix(d[0], c[0], t), mix(d[1], c[1], t) - 2]], 4), (x, y, i, l) => lineW * (q - .1) * Math.min(1, (l.length - i) / 5));
    }
}
const rivet = (x, y, r) => {
    draw([[x, y], [x + .1, y]], r * 2 + 2.6);
    white([[x - r * .2, y - r * .2], [x - r * .2 + .1, y - r * .2]], r * 1.3);
};
const bolt = (x0, x1, y, w) => {
    draw([[x0, y], [x1, y]], w + 4);
    white([[x0, y], [x1, y]], w);
    draw([[x0, y + w * .25], [x1, y + w * .25]], w * .25);
    for (const q of [.55, .68, .81]) draw([[mix(x0, x1, q), y - w / 2], [mix(x0, x1, q) + 1, y + w / 2]], .9);
};
bolt(352, 318, 1038, 7);
plate([[349, 1016], [360, 1014], [357, 1084], [343, 1088]], -1, 1.1);
plate([[362, 1013], [385, 1013], [383, 1062], [364, 1072]], 1);
rivet(376, 1043, 4.5);
bolt(582, 562, 850, 5);
bolt(588, 568, 926, 5);
plate([[583, 834], [597, 833], [601, 944], [590, 944]], 1);
rivet(594, 852, 2.6);
rivet(596, 907, 2.6);
bolt(1526, 1558, 1031, 8);
plate([[1504, 1007], [1512, 1006], [1514, 1064], [1505, 1060]], -1, 1);
plate([[1513, 1006], [1528, 1010], [1531, 1077], [1521, 1070]], 1);
rivet(1522, 1034, 3.4);
bolt(1304, 1322, 838, 5);
bolt(1304, 1324, 915, 5);
plate([[1290, 822], [1304, 824], [1307, 926], [1294, 924]], 1);
rivet(1297, 842, 2.6);
rivet(1299, 912, 2.6);
for (const [x, y0, y1, w] of [[690, 757, 826, 7], [743, 703, 756, 5], [779, 660, 700, 4], [804, 634, 662, 3.4], [821, 607, 632, 3], [1196, 740, 806, 7], [1145, 690, 742, 5], [1109, 653, 690, 4], [1085, 624, 652, 3.4], [1067, 600, 625, 3]]) {
    hang(x, y0, y1, w);
    draw([[x + w * .22, y0], [x + w * .22, y1]], w * .22);
}
bolt(1203, 1216, 805, 3);
bolt(1150, 1160, 739, 2.4);
bolt(1113, 1121, 692, 2);

export default paper;
