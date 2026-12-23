// Manuel Antonio: la punta con su árbol solitario, la isla al fondo, la playa y quienes caminan por ella.
import { SKY, N, photo, field, clamp, smooth, mix, noise, random, blur, blurIn, lines, ink, segment, blank } from './nucleo.mjs';
import { polygon, snap, scale, local, stretch, over, erase, drawContours, clean, foliage } from './zonas.mjs';

const crop = { left: 230, top: 0, side: 1205 };
const at = scale(crop);
const P = await photo('paisaje-manuel-antonio', crop);
const { L, R, G, B } = P;
const paper = blank();
const pts = (list) => list.map(([x, y]) => at(x, y));
const poly = (list, soft) => polygon(pts(list), soft);
const cell = (x, y) => clamp(y | 0, 0, N - 1) * N + clamp(x | 0, 0, N - 1);
const Y = (y) => at(0, y)[1];
const X = (x) => at(x, 0)[0];

// ---------- Herramientas propias ----------
// Tapa los huecos de menos de `least` píxeles.
const holes = (F, least) => {
    const c = clean(field((x, y, k) => 1 - F[k]), least);
    return field((x, y, k) => 1 - c[k]);
};
// Trazo a mano por varios puntos (curva suave); el ancho va de `a` a `b`.
function stroke(list, a, b, target = paper) {
    const p = pts(list);
    const out = [];
    for (let i = 0; i < p.length - 1; i++) {
        const [p0, p1, p2, p3] = [p[Math.max(0, i - 1)], p[i], p[i + 1], p[Math.min(p.length - 1, i + 2)]];
        const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2));
        for (let j = 0; j < n; j++) {
            const t = j / n;
            out.push([0, 1].map((c) => .5 * (2 * p1[c] + (p2[c] - p0[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t * t + (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * t ** 3)));
        }
    }
    out.push(p.at(-1));
    for (let i = 0; i < out.length - 1; i++) segment(target, out[i][0], out[i][1], out[i + 1][0], out[i + 1][1], mix(a, b, i / out.length) / 2, mix(a, b, (i + 1) / out.length) / 2);
}
const wash = (list, width) => {
    const layer = blank();
    stroke(list, width, width, layer);
    erase(paper, layer);
}; // papel limpio a lo largo de un trazo
// Rayitas sueltas: cada una nace fina, engorda y termina en punta. `dark` decide cuántas hay y su grueso; `path(x, y0)` es su camino.
function dashes(mask, dark, { from, to, pitch, thick, long, gap, seed, path = (x, y0) => y0 }) {
    const rnd = random(seed);
    for (let y0 = from; y0 < to; y0 += pitch(y0) * mix(.8, 1.2, rnd())) for (let x = -rnd() * long(y0); x < N;) {
        const l = long(y0) * mix(.4, 1.6, rnd());
        const chance = rnd();
        const lift = (rnd() - .5) * pitch(y0) * .5;
        const m = cell(x + l / 2, path(x + l / 2, y0) + lift);
        const d = dark[m];
        const x0 = x;
        x += l + gap * mix(.4, 1.6, rnd());
        if (chance > d) continue;
        const line = [];
        for (let q = x0; q <= x0 + l; q += 2) line.push([q, path(q, y0) + lift]);
        const runs = [[]];
        for (const p of line) {
            if (p[1] >= 0 && p[1] < N && mask[cell(p[0], p[1])] > .5) runs.at(-1).push(p);
            else if (runs.at(-1).length) runs.push([]);
        }
        for (const run of runs) if (run.length > 4) ink(paper, [run], (a, b, i, r) => thick(y0) * mix(.6, 1.15, d) * Math.min(1, i / 4, (r.length - 1 - i) / 6), { gone: .12 });
    }
}

// ---------- Zonas (en píxeles de la foto original) ----------
// Orilla de hojas para una línea trazada a mano: la corre unos píxeles con un ruido de dos tamaños.
const jag = (mask, amount = 6, size = 9) => field((x, y) => mask[cell(x + (noise(x / size, y / size, 71) - .5) * amount * 2 + (noise(x / 3.2, y / 3.2, 73) - .5) * amount, y + (noise(x / size, y / size, 72) - .5) * amount * 2 + (noise(x / 3.2, y / 3.2, 74) - .5) * amount)]);
const blue = field((x, y, k) => smooth(.12, .24, B[k] - R[k]) * smooth(.5, .62, L[k]) * (y < Y(560) ? 1 : 0));
const open = poly([[230, 0], [1330, 0], [1326, 60], [1250, 250], [1090, 262], [960, 345], [840, 430], [620, 430], [560, 470], [230, 440]], 0);
const heaven = holes(clean(field((x, y, k) => Math.max(blue[k], open[k])), 8), 5);
const shore = [[230, 978], [300, 973], [355, 960], [430, 958], [480, 945], [540, 930], [600, 915], [640, 905], [700, 895], [760, 885], [812, 871]];
const rockLow = [[812, 866], [840, 860], [900, 850], [960, 836], [974, 829], [1040, 817], [1066, 796], [1066, 778], [1126, 776], [1154, 772], [1212, 758], [1307, 757], [1380, 757], [1440, 752]];
const rockTop = [[1440, 645], [1345, 640], [1278, 640], [1221, 645], [1183, 655], [1164, 676], [1130, 678], [1097, 674], [1080, 640], [1040, 626], [1000, 624], [983, 634], [960, 648], [900, 648], [850, 645], [820, 640], [780, 632], [740, 622], [700, 612], [692, 590], [684, 588], [668, 598], [650, 612], [623, 630], [600, 660], [575, 684], [545, 707], [535, 720], [555, 733]];
const shelf = [[480, 738], [420, 738], [395, 748], [385, 762], [350, 766], [344, 780], [313, 788], [311, 810], [395, 808], [490, 809], [548, 806], [556, 800], [560, 812], [530, 830], [560, 836], [640, 833], [700, 832], [730, 847], [770, 857]];
const tidy = (F, s = 1.6) => {
    const b = blur(F, s);
    return field((x, y, k) => smooth(.4, .6, b[k]));
}; // orilla de trazo, sin pelusa
const rock = tidy(snap(jag(poly([...rockTop, ...shelf, ...rockLow]), 3, 14), L, 5, 1e-3));
// Piedras sueltas de la playa, de la derecha hacia la orilla.
const STONES = [ [[1173, 780], [1185, 775], [1195, 768], [1215, 760], [1240, 752], [1270, 752], [1300, 759], [1307, 765], [1312, 780], [1316, 796], [1290, 800], [1260, 804], [1230, 806], [1212, 805], [1205, 800], [1195, 794], [1180, 795], [1173, 793]], [[1122, 801], [1130, 795], [1145, 792], [1147, 785], [1155, 779], [1168, 779], [1173, 785], [1172, 794], [1182, 795], [1181, 806], [1165, 812], [1145, 815], [1130, 813]], [[1144, 848], [1150, 841], [1165, 835], [1180, 829], [1190, 829], [1192, 838], [1192, 849], [1175, 854], [1155, 856], [1145, 854]], [[1182, 866], [1190, 862], [1198, 856], [1205, 848], [1215, 841], [1240, 836], [1260, 832], [1266, 832], [1270, 838], [1272, 846], [1262, 862], [1250, 874], [1232, 876], [1225, 872], [1222, 868], [1205, 873], [1192, 878], [1183, 878]], [[1247, 886], [1252, 866], [1262, 856], [1272, 845], [1282, 834], [1296, 825], [1315, 820], [1325, 817], [1329, 824], [1333, 840], [1335, 858], [1330, 870], [1326, 878], [1331, 888], [1310, 886], [1285, 886], [1262, 888]], [[1274, 906], [1276, 893], [1281, 883], [1287, 876], [1293, 870], [1305, 868], [1320, 872], [1328, 882], [1332, 888], [1342, 893], [1348, 905], [1346, 915], [1342, 925], [1338, 933], [1322, 934], [1306, 933], [1304, 928], [1290, 932], [1265, 932], [1264, 930], [1274, 926], [1276, 915]], [[1335, 870], [1340, 858], [1335, 835], [1345, 828], [1358, 823], [1370, 826], [1374, 838], [1392, 836], [1410, 822], [1425, 817], [1442, 817], [1442, 962], [1420, 964], [1400, 965], [1375, 962], [1367, 958], [1366, 945], [1350, 935], [1346, 925], [1350, 905], [1335, 890]], [[1205, 960], [1215, 952], [1228, 946], [1235, 946], [1242, 953], [1247, 965], [1230, 966], [1220, 961]], [[1151, 954], [1156, 949], [1168, 948], [1175, 944], [1190, 949], [1180, 951], [1166, 951]], [[1312, 964], [1318, 956], [1328, 951], [1345, 953], [1356, 962], [1347, 967], [1330, 972], [1314, 974], [1318, 966]], [[1112, 911], [1120, 904], [1128, 903], [1138, 904], [1150, 907], [1140, 912], [1122, 913]], [[1366, 778], [1380, 774], [1398, 775], [1412, 776], [1415, 788], [1404, 794], [1402, 805], [1388, 803], [1376, 790]], [[1340, 783], [1344, 778], [1352, 777], [1359, 783]], [[1155, 1135], [1194, 1120], [1224, 1106], [1236, 1094], [1256, 1090], [1276, 1090], [1287, 1106], [1287, 1122], [1254, 1130], [1218, 1142], [1182, 1146]], [[460, 918], [465, 912], [475, 910], [483, 914], [488, 910], [496, 913], [505, 918], [502, 922], [485, 921], [470, 923]], [[453, 946], [460, 937], [468, 932], [476, 935], [486, 945], [475, 947], [462, 950]], [[443, 974], [450, 968], [462, 964], [468, 959], [476, 960], [484, 967], [470, 970], [455, 972]], [[322, 960], [332, 953], [345, 949], [353, 953], [350, 958], [330, 963]], [[505, 930], [515, 924], [525, 921], [532, 926], [527, 932], [512, 935]], [[493, 944], [502, 938], [515, 936], [523, 938], [510, 942]], [[545, 931], [560, 921], [575, 914], [588, 918], [585, 924], [565, 929], [550, 934]], [[589, 922], [600, 916], [613, 917], [602, 922]], [[418, 959], [425, 955], [439, 956], [425, 960]], [[236, 971], [248, 964], [258, 968], [250, 973]], [[318, 973], [330, 967], [344, 969], [330, 973]], [[404, 950], [412, 945], [420, 947]], [[280, 969], [290, 964], [298, 967]], [[279, 931], [285, 926], [293, 928], [285, 932]], [[562, 885], [570, 879], [580, 879], [588, 885], [600, 890], [608, 896], [590, 897], [575, 894]], [[507, 895], [515, 890], [530, 890], [546, 894], [549, 899], [530, 899], [512, 897]], [[578, 905], [590, 901], [625, 899], [650, 898], [630, 906], [612, 912], [595, 914]], ].filter((s) => [0, 1].every((i) => Math.max(...s.map((p) => p[i])) - Math.min(...s.map((p) => p[i])) >= [20, 11][i])); // las migas no se dibujan
const stones = tidy(snap(field((() => {
    const all = STONES.map((s) => poly(s, .9));
    return (x, y, k) => {
        let v = 0;
        for (const s of all) if (s[k] > v) v = s[k];
        return v;
    };
})()), L, 4, 2e-3), 1.1);
const bay = poly([[230, 684], [830, 684], [830, 860], ...shore.toReversed()], .8);
const sea = field((x, y, k) => (y >= Y(685) ? bay[k] : 0) * (1 - rock[k]) * (1 - stones[k]));
const beach = poly([...shore, ...rockLow, [1445, 1212], [225, 1212]], .8);
const sand = field((x, y, k) => beach[k] * (1 - rock[k]) * (1 - stones[k]));
// Bosque: la isla y el cerro que asoma detrás del árbol van lejos; el resto es primer plano.
const rest = field((x, y, k) => (heaven[k] > .5 || sea[k] > .5 || beach[k] > .5 && y > Y(700) ? 0 : 1));
const farPoly = jag(poly([[200, 380], [600, 480], [637, 530], [658, 548], [668, 562], [680, 574], [690, 586], [668, 602], [650, 616], [623, 634], [600, 664], [575, 690], [200, 690]], 1), 3);
const back = jag(poly([[731, 552], [731, 505], [800, 480], [846, 500], [849, 530], [843, 560], [846, 585], [838, 592], [826, 578], [812, 580], [802, 570], [790, 566], [783, 553], [770, 558], [757, 549], [746, 543], [738, 547]], 1), 5);
const far = field((x, y, k) => (rest[k] && rock[k] < .5 && y < Y(686) && Math.max(farPoly[k], back[k]) > .5 ? 1 : 0));
const wood = field((x, y, k) => (rest[k] && !far[k] && rock[k] < .5 && y < Y(700) ? 1 : 0));
const crownZone = poly([[628, 470], [650, 435], [700, 428], [760, 428], [808, 470], [806, 498], [760, 504], [738, 503], [700, 510], [672, 510], [628, 498]], 0);
const lone = field((x, y, k) => wood[k] * crownZone[k]);
// ---------- Cielo ----------
// Se aclara hacia el horizonte; las rayas se cortan más mientras más bajan, y cerca del árbol se apartan.
{
    const halo = blur(field((x, y, k) => (y < Y(520) ? lone[k] : 0)), 5);
    const rnd = random(3);
    let row = 0;
    for (let y = 2.8; y < Y(560); y += SKY.pitch * mix(1 - SKY.jitter, 1 + SKY.jitter, rnd()), row++) {
        const line = [];
        for (let x = 0; x < N + 3; x += 2) line.push([x, y + (noise(x / 170, row, 3) - .5) * 1.1]);
        ink(paper, [line], (x, yy) => {
            const k = cell(x, yy);
            if (heaven[k] < .5) return 0;
            const down = clamp(yy / Y(500));
            const band = noise(x / 420 + 3, yy / 62, 8);
            const d = mix(.9, .22, down ** 1.1) + (band - .5) * mix(.62, .72, down) - smooth(.05, .4, halo[k]) * .9;
            const cut = noise(x / 90 + row * 7.3, row * 3.1, 3) * .7 + noise(x / 17, row * 5.7, 4) * .3;
            return SKY.thin * 1.4 * smooth(cut * .95 - .06, cut * .95 + .12, d) * mix(.62, 1.12, clamp(d)) * mix(.85, 1.1, noise(x / 70, row, 5));
        }, { gone: SKY.gone });
    }
}
// ---------- Isla y cerro del fondo: copitas de línea fina, más claras que el cerro cercano ----------
{
    const cliff = jag(poly([[225, 648], [262, 660], [300, 672], [345, 668], [400, 660], [430, 664], [500, 662], [535, 668], [560, 676], [585, 680], [585, 690], [225, 690]], 0), 2, 7);
    const near = blur(far, 3);
    const trees = field((x, y, k) => far[k] * (cliff[k] > .5 ? 0 : 1));
    const lum = field((x, y, k) => .4 * L[k] + .6 * G[k]);
    // Copas redondas de atrás hacia adelante: luz arriba a la izquierda, sombra abajo; la foto dice cuáles son más oscuras.
    const soft = blur(trees, .7);
    const mean = stretch(blurIn(lum, far, 9), far, .05, .95);
    const tone = field(() => .35);
    const rnd = random(47);
    const tops = [];
    for (let n = 0; n < 9000 && tops.length < 700; n++) {
        const x = rnd() * X(850);
        const y = mix(Y(460), Y(690), rnd());
        const r = mix(9, 20, rnd() ** 1.4);
        if (trees[cell(x, y + r * .3)] > .5 && tops.every((q) => Math.hypot((q[0] - x) * .8, q[1] - y) > (q[2] + r) * .52)) tops.push([x, y, r]);
    }
    tops.sort((a, b) => a[1] + a[2] - b[1] - b[2]);
    const edge = blank();
    for (const [cx, cy, r] of tops) {
        const rim = (a) => r * (1 + (noise(a * 1.1 + 9, cx, 48) - .5) * .45 + (noise(a * 4 + 9, cx, 50) - .5) * .16);
        const own = mean[cell(cx, cy)];
        for (let y = Math.max(0, cy - r * 1.4 | 0); y < Math.min(N, cy + r * 1.4); y++) for (let x = Math.max(0, cx - r * 1.4 | 0); x < Math.min(N, cx + r * 1.4); x++) {
            const dx = x - cx;
            const dy = (y - cy) * 1.1;
            const d = Math.hypot(dx, dy) / rim(Math.atan2(dy, dx));
            if (d > 1) continue;
            const k = cell(x, y);
            edge[k] = 0;
            tone[k] = clamp(.52 - (dy * .75 + dx * .35) / r * .6 + (own - .5) * .8);
        }
        const arc = [];
        for (let a = -2.9; a < -.1; a += .09) {
            const q = rim(a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a);
            arc.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q / 1.1]);
        }
        ink(edge, [arc], (x, y, i, l) => 1.15 * smooth(.3, .5, noise(i / 5, cx, 49)) * Math.min(1, i / 5, (l.length - i) / 6), { gone: .3 });
    }
    // Es el mismo follaje, al revés: hojitas de tinta en la sombra de cada copa.
    const dim = field((x, y, k) => 1 - tone[k]);
    const leaf = foliage(dim, soft, { seed: 41, size: 5, fat: 1.6, step: 2.7, crown: 2, light: .84, twig: 9 });
    over(paper, field((x, y, k) => Math.max(smooth(.3, .6, soft[k]) - leaf[k], edge[k] * soft[k])));
    drawContours(paper, blur(field((x, y, k) => 1 - heaven[k]), 1), .5, { thick: 1.9, breaks: 0, smoothing: 2, mask: field((x, y, k) => near[k] * 2) });
    // Barranco claro: su filo, unas rayitas que caen y la orilla.
    const face = field((x, y, k) => far[k] * (cliff[k] > .5 ? 1 : 0));
    for (let x = 2; x < X(585); x += 5 + rnd() * 9) {
        let y = Y(645);
        while (y < Y(684) && face[cell(x, y)] < .5) y++;
        const h = (Y(683) - y) * mix(.3, .8, rnd());
        if (h > 4) segment(paper, x, y, x + (rnd() - .5) * 5, y + h, .75, .2);
    }
    stroke([[230, 685], [300, 684.4], [380, 685.2], [470, 684.4], [540, 685], [578, 684.6]], 1.6, 1.3);
}
// ---------- Rocas: bloques con cara de arriba en papel y cara de sombra con rayas finas ----------
// Cada bloque: `top` y `foot` de izquierda a derecha, `brow` es el filo donde empieza la sombra y `turn` el ángulo de sus rayas.
const BLOCKS = [ { top: [[1158, 690], [1166, 676], [1185, 653], [1221, 643], [1278, 636], [1345, 636], [1445, 640]], brow: [[1158, 690], [1200, 690], [1260, 690], [1340, 676], [1445, 690]], foot: [[1165, 733], [1203, 748], [1250, 717], [1296, 689], [1335, 684], [1370, 682], [1400, 698], [1445, 702]], turn: 1.9 }, { top: [[1062, 748], [1090, 730], [1120, 732], [1150, 742], [1206, 753]], brow: [[1062, 764], [1120, 758], [1206, 758]], foot: [[1064, 779], [1126, 777], [1154, 773], [1208, 760]], turn: 1.3 }, { top: [[1212, 754], [1240, 735], [1265, 716], [1300, 693], [1325, 695], [1345, 712], [1375, 732], [1382, 744]], brow: [[1212, 756], [1260, 742], [1300, 730], [1340, 738], [1382, 750]], foot: [[1212, 758], [1307, 758], [1382, 756]], turn: 1.2 }, { top: [[1378, 747], [1400, 726], [1425, 713], [1445, 711]], brow: [[1378, 750], [1410, 736], [1445, 728]], foot: [[1385, 757], [1410, 756], [1445, 753]], turn: 1.8 }, { top: [[535, 722], [547, 708], [560, 701], [575, 685], [600, 658], [622, 632], [648, 614], [668, 598], [694, 590]], brow: [[535, 721], [570, 709], [605, 684], [640, 652], [668, 624], [694, 604]], foot: [[537, 724], [560, 721], [585, 711], [612, 691], [640, 668], [665, 641], [694, 612]], turn: 1.05 }, { top: [[556, 730], [562, 723], [587, 713], [614, 693], [642, 670], [662, 666], [686, 682], [700, 698]], brow: [[556, 742], [600, 722], [640, 706], [670, 698], [702, 704]], foot: [[554, 735], [590, 747], [625, 750], [652, 741], [680, 725], [702, 714]], turn: 1.35 }, { top: [[700, 696], [720, 682], [760, 680], [800, 687], [835, 696], [860, 692], [872, 700]], brow: [[700, 712], [760, 714], [820, 713], [872, 712]], foot: [[702, 719], [760, 724], [820, 724], [872, 721]], turn: 1.5 }, { top: [[940, 682], [958, 664], [983, 636], [1000, 624], [1030, 626], [1058, 645], [1080, 672]], brow: [[940, 702], [985, 696], [1030, 684], [1078, 678]], foot: [[938, 713], [985, 715], [1020, 705], [1060, 708], [1078, 698]], turn: 1.75 }, { top: [[864, 702], [878, 685], [905, 672], [930, 667], [948, 680], [946, 696]], brow: [[864, 708], [885, 705], [908, 700], [925, 688], [947, 682]], foot: [[868, 720], [895, 726], [920, 718], [944, 703]], turn: 1.95 }, { top: [[626, 755], [655, 742], [692, 724], [760, 728], [820, 728], [870, 726]], brow: [[626, 759], [700, 754], [760, 748], [870, 738]], foot: [[630, 762], [700, 768], [745, 760], [790, 743], [830, 736], [870, 741]], turn: 1.3 }, { top: [[870, 728], [900, 727], [940, 717], [985, 718], [1020, 709], [1062, 712], [1070, 745]], brow: [[868, 742], [920, 741], [1000, 738], [1070, 732]], foot: [[868, 748], [920, 747], [970, 751], [1010, 750], [1070, 752]], turn: 1.6 }, { top: [[622, 768], [640, 759], [680, 762], [702, 772]], brow: [[622, 784], [660, 783], [704, 780]], foot: [[624, 800], [655, 806], [690, 798], [704, 786]], turn: 1.4 }, { top: [[707, 784], [725, 768], [745, 762], [760, 772]], brow: [[707, 790], [730, 782], [762, 780]], foot: [[710, 796], [735, 796], [764, 791]], turn: 1.8 }, { top: [[742, 778], [765, 757], [795, 742], [830, 738], [852, 744], [861, 760]], brow: [[742, 784], [790, 779], [830, 778], [861, 770]], foot: [[752, 789], [785, 791], [815, 800], [859, 797]], turn: 1.35 }, { top: [[863, 760], [885, 750], [925, 748], [948, 754], [955, 768]], brow: [[862, 776], [900, 771], [935, 768], [956, 764]], foot: [[864, 814], [885, 810], [910, 798], [940, 785], [955, 777]], turn: 1.65 }, { top: [[953, 776], [964, 759], [985, 753], [1003, 762]], brow: [[952, 783], [980, 775], [1004, 772]], foot: [[957, 789], [980, 791], [1003, 794]], turn: 1.9 }, { top: [[1002, 768], [1016, 753], [1045, 748], [1064, 754], [1068, 772], [1075, 792]], brow: [[1002, 778], [1030, 770], [1052, 768], [1075, 762]], foot: [[1006, 794], [1022, 805], [1055, 801], [1075, 795]], turn: 1.5 }, { top: [[700, 833], [760, 826], [815, 822], [862, 822]], brow: [[700, 844], [760, 848], [862, 850]], foot: [[704, 835], [735, 848], [812, 866], [862, 859]], turn: .1, flat: 1 }, { top: [[862, 824], [930, 824], [1000, 812], [1070, 800]], brow: [[862, 850], [930, 842], [1070, 808]], foot: [[862, 859], [900, 850], [974, 829], [1040, 817], [1070, 802]], turn: .1, flat: 1 }, { top: [[640, 815], [665, 803], [690, 807], [715, 802], [730, 814]], brow: [[640, 822], [690, 820], [735, 822]], foot: [[640, 835], [690, 832], [735, 832]], turn: 1.55 }, { top: [[722, 805], [745, 793], [775, 791], [800, 800], [814, 812]], brow: [[722, 813], [760, 812], [814, 811]], foot: [[728, 820], [750, 826], [785, 821], [814, 816]], turn: 1.3 }, { top: [[925, 812], [942, 798], [960, 792], [974, 799], [979, 812]], brow: [[925, 820], [950, 814], [979, 806]], foot: [[928, 824], [945, 828], [965, 826], [979, 818]], turn: 1.8 }, { top: [[393, 754], [415, 741], [445, 737], [480, 737], [500, 742], [506, 760]], brow: [[393, 766], [450, 762], [506, 760]], foot: [[396, 777], [440, 781], [490, 779], [506, 774]], turn: 1.4 }, { top: [[504, 758], [508, 745], [530, 738], [555, 736], [590, 747], [622, 755]], brow: [[504, 766], [560, 762], [622, 762]], foot: [[508, 777], [550, 777], [590, 772], [622, 766]], turn: 1.7 }, { top: [[545, 800], [556, 782], [580, 777], [605, 772], [622, 780]], brow: [[545, 798], [580, 789], [622, 788]], foot: [[550, 806], [580, 800], [624, 800]], turn: 1.4 }, { top: [[528, 830], [552, 816], [558, 803], [576, 801], [590, 813], [612, 802], [640, 812]], brow: [[528, 830], [570, 820], [640, 822]], foot: [[532, 834], [570, 837], [640, 836]], turn: 1.6 }, { top: [[346, 784], [347, 768], [365, 761], [392, 768], [410, 782]], brow: [[346, 788], [380, 780], [410, 788]], foot: [[350, 804], [398, 806], [410, 802]], turn: 1.2 }, { top: [[311, 808], [315, 792], [325, 781], [345, 779], [358, 792]], brow: [[311, 802], [335, 795], [360, 794]], foot: [[312, 811], [335, 812], [362, 808]], turn: 1.7 }, { top: [[412, 802], [420, 785], [438, 783], [455, 790]], brow: [[412, 796], [435, 793], [456, 792]], foot: [[414, 806], [435, 807], [454, 807]], turn: 1.9 }, { top: [[458, 803], [470, 785], [490, 784], [500, 796]], brow: [[458, 798], [480, 794], [500, 793]], foot: [[460, 808], [480, 809], [498, 808]], turn: 1.35 }, { top: [[502, 804], [515, 789], [535, 788], [546, 800]], brow: [[502, 803], [525, 798], [546, 797]], foot: [[504, 809], [525, 809], [546, 807]], turn: 1.75 }, ];
const lineAt = (list) => {
    const p = pts(list);
    return (x) => {
        if (x <= p[0][0]) return p[0][1];
        for (let i = 1; i < p.length; i++) if (x <= p[i][0]) return mix(p[i - 1][1], p[i][1], (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0]));
        return p.at(-1)[1];
    };
};
// Contorno de piedra: esquinas apenas suavizadas y orilla irregular.
const chip = (list) => {
    const p = pts(list);
    const out = [];
    for (let i = 0; i < p.length; i++) {
        const a = p[i];
        const b = p[(i + 1) % p.length];
        const n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3));
        for (let j = 0; j < n; j++) {
            const x = mix(a[0], b[0], j / n);
            const y = mix(a[1], b[1], j / n);
            out.push([x + (noise(x / 15, y / 15, 81) - .5) * 12 + (noise(x / 5, y / 5, 84) - .5) * 5, y + (noise(x / 15, y / 15, 82) - .5) * 12 + (noise(x / 5, y / 5, 85) - .5) * 5]);
        }
    }
    return out.map((q, i) => {
        const a = out.at(i - 1);
        const b = out[(i + 1) % out.length];
        return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
};
const stoneTone = blur(L, 2.4);
const solid = blank(); // `solid`: lo que ya es piedra; el agua y la arena la respetan
function boulder({ top, foot, brow, turn, flat = 0, heavy = 0 }, seed) {
    const edge = chip([...top, ...foot.toReversed()]);
    const m = polygon(edge, .6);
    const line = lineAt(brow);
    const x0 = Math.min(...edge.map((p) => p[0]));
    const x1 = Math.max(...edge.map((p) => p[0]));
    const y0 = Math.min(...edge.map((p) => p[1]));
    const y1 = Math.max(...edge.map((p) => p[1]));
    const inside = (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1 && m[cell(x, y)] > .5;
    for (let k = 0; k < N * N; k++) {
        paper[k] *= 1 - m[k];
        if (m[k] > solid[k]) solid[k] = m[k];
    }
    const shade = (x, y) => {
        const down = smooth(-4, 14, y - line(x) + 11 + (noise(x / 16, y / 16, seed) - .5) * 30);
        return clamp(down * (.42 + heavy) + smooth(.6, .26, stoneTone[cell(x, y)]) * mix(.42, .75, down));
    };
    if (!flat) ink(paper, lines(field((x, y) => turn + (noise(x / 30, y / 30, seed + 1) - .5) * 1.1), { pitch: 3.9, inside, least: 6, seed }), (x, y, i, l) => 2.9 * smooth(.2, .95, shade(x, y) + (noise(x / 11, y / 5, seed + 7) - .5) * .3) * Math.min(1, (i + 1) / 4, (l.length - i) / 6), { gone: .45 });
    if (!flat) ink(paper, lines(field((x, y) => turn + .75 + (noise(x / 30, y / 30, seed + 1) - .5) * .8), { pitch: 4.3, inside, least: 5, seed: seed + 9 }), (x, y, i, l) => 2 * smooth(.74, 1, shade(x, y) + (noise(x / 9, y / 9, seed + 8) - .5) * .25) * Math.min(1, i / 4, (l.length - i) / 4), { gone: .45 });
    // Unas pocas rayitas en la cara de arriba, a lo largo de la piedra.
    const lie = Math.atan2(top.at(-1)[1] - top[0][1], top.at(-1)[0] - top[0][0]) * .6;
    ink(paper, lines(field(() => lie), { pitch: 7, inside: (x, y) => inside(x, y) && (flat || y < line(x) - 2), least: 10, seed: seed + 3 }), (x, y, i, l) => 1.3 * smooth(.56, .68, noise(x / 17 + y / 50, y / 6, seed + 6)) * Math.min(1, i / 5, (l.length - i) / 5), { gone: .3 });
    for (let i = 0; i < edge.length; i++) {
        const a = edge[i];
        const b = edge[(i + 1) % edge.length];
        const low = smooth(-6, 6, a[1] - line(a[0]));
        const w = (flat ? .9 : mix(1.1, 2.6, low)) * mix(.35, 1.4, noise(i / 7, seed, 83)) / 2;
        segment(paper, a[0], a[1], b[0], b[1], w, w);
    }
}
{
    // El fondo de la roca es tinta: lo que queda entre bloque y bloque son las grietas y las cuevas.
    over(paper, rock);
    for (let k = 0; k < N * N; k++) solid[k] = rock[k];
    // Unos brillos sueltos dentro de la cueva, para que no sea una mancha plana.
    const cuts = blank();
    ink(cuts, lines(field((x, y) => -.5 + (noise(x / 25, y / 25, 58) - .5) * 1.4), { pitch: 7, inside: (x, y) => rock[cell(x, y)] > .5, least: 8, seed: 53 }), (x, y, i, l) => 1.6 * smooth(.55, .7, noise(x / 13, y / 7, 54)) * Math.min(1, i / 5, (l.length - i) / 5));
    erase(paper, cuts);
    BLOCKS.forEach((b, i) => boulder(b, 100 + i * 11));
    for (let k = 0; k < N * N; k++) if (rock[k] < .5 && wood[k]) paper[k] = 0;
    STONES.forEach((s, i) => {
        const xs = s.map((p) => p[0]);
        const ys = s.map((p) => p[1]);
        const [a, b, c, d] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const left = s.findIndex((p) => p[0] === a);
        const ring = [...s.slice(left), ...s.slice(0, left)];
        const far2 = ring.findIndex((p) => p[0] === b);
        const one = ring.slice(0, far2 + 1);
        const two = [...ring.slice(far2), ring[0]].toReversed();
        const mean = (l) => l.reduce((q, p) => q + p[1], 0) / l.length;
        const [top, foot] = mean(one) < mean(two) ? [one, two] : [two, one];
        boulder({ top, foot: foot.slice(1, -1), brow: i ? [[a, mix(c, d, .55)], [b, mix(c, d, .4)]] : [[1173, 781], [1210, 781], [1250, 785], [1290, 778], [1310, 764]], turn: 1.2 + (i * .37) % .8, heavy: i === 0 ? .4 : i < 7 ? .2 : .5 }, 700 + i * 11);
    });
}
// ---------- Bosque del cerro ----------
{
    const spread = blur(wood, 2.5);
    const hang = (x, y, k) => y > Y(590) && x > X(690) && rock[k] > .5 && wood[cell(x, y - 26 * noise(x / 21, 4, 91) * noise(x / 6, 5, 92) * 1.5)]; // unas ramas cuelgan sobre la roca
    const mask = blur(clean(field((x, y, k) => ((wood[k] || rock[k] > .1 && spread[k] > .3 || hang(x, y, k)) && !lone[k] ? 1 : 0)), 400), .7);
    const leaf = foliage(field((x, y, k) => .35 * L[k] + .65 * G[k]), mask, { seed: 44, size: 7.5, fat: 2.3, step: 3.3, crown: 13, light: .64 });
    for (let k = 0; k < N * N; k++) paper[k] = paper[k] * (1 - smooth(.3, .6, mask[k])) + leaf[k];
    // Pasto seco y raíces que cuelgan sobre la cueva, por matas.
    const cuts = blank();
    const rnd = random(57);
    const roof = (x) => {
        let y = Y(585) | 0;
        while (y < Y(720) && rock[cell(x, y)] < .5) y++;
        return y;
    };
    for (let x = X(688); x < X(1215); x += 1.6 + rnd() * 2.6) {
        if (x > X(925) && x < X(1065)) continue;
        const tuft = noise(x / 19, 2, 59);
        if (rnd() > smooth(.25, .6, tuft)) continue;
        const y = roof(x) - 4 - rnd() * 14;
        const h = mix(10, 34, tuft) * mix(.6, 1.1, rnd());
        const bend = (rnd() - .5) * 7;
        segment(cuts, x, y, x + bend * .3, y + h * .5, .4, .95);
        segment(cuts, x + bend * .3, y + h * .5, x + bend, y + h, .95, .15);
    }
    for (let k = 0; k < N * N; k++) if (solid[k] > .5 && rock[k] < .5) cuts[k] = 0;
    erase(paper, cuts);
    const lum0 = blur(L, .8);
    const soft = blur(lone, .8);
    over(paper, holes(clean(field((x, y, k) => smooth(.3, .6, soft[k]) * (1 - smooth(.47, .53, smooth(.52, .74, lum0[k]) * smooth(.02, .22, G[k] - B[k])))), 6), 7));
}
// ---------- Mar: rayitas cortas, con un filo de papel al pie de la roca ----------
{
    const foam = blank();
    stroke([[226, 902], [262, 899], [292, 894], [320, 890], [355, 887], [392, 883], [430, 879]], 13, 5, foam);
    stroke([[436, 877], [470, 875], [500, 870], [524, 863]], 9, 4, foam); // espuma en papel
    const near = blur(field((x, y, k) => (solid[k] > .5 || y > Y(700) && beach[k] > .5 ? 1 : 0)), 3);
    const open2 = field((x, y, k) => (sea[k] > .5 && near[k] < .06 && foam[k] < .1 ? 1 : 0));
    const tone = stretch(local(blurIn(L, sea, 3), 50, .5, .04, sea), sea);
    const deep = (y) => clamp((y - Y(685)) / (Y(980) - Y(685)));
    dashes(open2, field((x, y, k) => clamp(1.25 - tone[k] * .8)), { from: Y(688), to: Y(985), pitch: (y) => mix(4, 6.4, deep(y)), thick: (y) => mix(1.5, 2.4, deep(y)), long: (y) => mix(34, 58, deep(y)), gap: 12, seed: 31, path: (x, y0) => y0 + mix(.5, 4, deep(y0)) * (noise(x / 48, y0 / 9, 31) - .5) * 2 });
}
const tide = blank(); // orilla del agua
for (const [l, a, b] of [[[[230, 907], [262, 904], [292, 898], [320, 894], [355, 891], [392, 886], [430, 882]], 2.2, .8], [[[436, 881], [470, 879], [500, 874], [524, 866]], 1.8, .8]]) stroke(l, a, b);
stroke([[230, 979], [300, 974], [355, 961], [430, 959], [480, 946], [540, 931], [600, 916], [640, 906], [700, 896], [760, 886], [806, 873]], 2.3, 1.1, tide);
for (let k = 0; k < N * N; k++) if (solid[k] < .1) paper[k] = Math.max(paper[k], tide[k] * smooth(.2, .32, noise((k % N) / 22, 3, 63)));
// ---------- Arena: rayitas que siguen la caída de la playa, más juntas hacia el agua y con una franja de papel en la orilla ----------
{
    const near = blur(solid, 3);
    const dry = field((x, y, k) => (beach[k] > .5 && near[k] < .1 ? 1 : 0));
    const edge = lineAt([...shore, [900, 850], [1066, 800], [1440, 765]]);
    dashes(dry, field((x, y) => {
        const d = y - edge(x);
        return smooth(8, 34, d) * clamp(.2 + .4 * smooth(210, 20, d) + (noise(x / 150, y / 38, 66) - .5) * .5);
    }), { from: Y(740), to: N + 260, pitch: () => 5.4, thick: (y) => mix(1, 1.7, clamp((y - 900) / 400)), long: () => 22, gap: 16, seed: 61, path: (x, y0) => y0 - x * .17 + 34 * Math.sin(x / N * Math.PI) + (noise(x / 90, y0 / 14, 61) - .5) * 8 });
}
// ---------- Ramas y troncos ----------
{
    // Árbol solitario: tronco claro con su lado de sombra y ramas que abren la copa.
    const trunk = [[729.5, 549], [728, 535], [727.3, 520], [727, 508], [727.5, 496]];
    wash(trunk, 7);
    stroke(trunk.map(([x, y]) => [x + 2.4, y]), 1.7, 1.5);
    stroke(trunk.map(([x, y]) => [x - 2, y]), 1, .9);
    for (const [l, a, b] of [[[[727.5, 497], [727, 486], [724, 476], [717, 466]], 2.8, 1.2], [[[728, 494], [734, 482], [741, 472], [744, 462]], 2.4, 1.1], [[[730, 513], [736, 506], [742, 500], [752, 496]], 2.4, 1.2], [[[741, 474], [752, 470], [764, 468]], 1.6, .8], [[[695, 508], [693, 500], [690, 488], [686, 474]], 2.6, 1.2], [[[700, 508], [697, 498], [699, 488]], 1.8, 1], [[[678, 511], [668, 506], [661, 498], [655, 489]], 2, 1], [[[727, 490], [716, 484], [706, 482]], 1.5, .8]]) stroke(l, a, b);
    // Rama seca al borde de la punta, contra la isla.
    for (const [l, a, b] of [[[[694, 592], [685, 582], [682, 570], [672, 558], [662, 550]], 3.6, 2.2], [[[683, 575], [674, 568], [665, 563], [662, 553]], 2.2, 1.4], [[[662, 550], [655, 541], [648, 537], [640, 536]], 1.7, .7], [[[659, 546], [658, 537], [653, 530]], 1.4, .7], [[[662, 550], [664, 540], [661, 532]], 1.2, .6], [[[652, 539], [645, 532]], 1, .6]]) stroke(l, a, b);
    // Árboles secos en lo alto del cerro.
    for (const [l, a, b] of [[[[1129, 345], [1127, 328], [1123, 312], [1121, 300], [1124, 286], [1132, 276]], 2.4, .8], [[[1123, 312], [1112, 301], [1106, 289]], 1.6, .7], [[[1112, 301], [1096, 295]], 1.2, .6], [[[1139, 333], [1148, 313], [1160, 300], [1170, 285], [1180, 275]], 2, .7], [[[1160, 300], [1170, 294]], 1, .6], [[[1148, 313], [1141, 306], [1135, 304]], 1.2, .6], [[[1121, 300], [1113, 289]], 1, .6], [[[1060, 358], [1056, 342], [1053, 332]], 1.6, .7], [[[1060, 356], [1048, 346], [1032, 350], [1014, 354]], 1.4, .6], [[[1064, 352], [1076, 340], [1090, 331]], 1.4, .6], [[[1076, 340], [1082, 329]], 1, .6]]) stroke(l, a, b);
    for (const [l, w] of [[[[1151, 402], [1143, 382], [1129, 367], [1110, 372], [1090, 379], [1074, 393]], 2.6], [[[1071, 426], [1066, 405], [1064, 386], [1061, 366]], 2.8], [[[983, 512], [980, 495], [976, 475], [972, 453]], 3.4]]) wash(l, w);
}
// ---------- Quienes caminan: siluetas de tinta con un toque de luz ----------
{
    const figure = blank();
    const body = blank(); // tinta de las figuras y lugar que ocupan
    const fill = (list, tone, dx) => {
        const p = pts(list.map(([x, y]) => [x + dx, y]));
        const m = polygon(p.flatMap((q, i) => {
            const n = p[(i + 1) % p.length];
            return [[mix(q[0], n[0], .2), mix(q[1], n[1], .2)], [mix(q[0], n[0], .8), mix(q[1], n[1], .8)]];
        }), .5);
        for (let k = 0; k < N * N; k++) if (m[k]) {
            figure[k] = mix(figure[k], tone, m[k]);
            body[k] = Math.max(body[k], m[k]);
        }
    };
    const limb = (list, w, dx) => {
        const l = list.map(([x, y]) => [x + dx, y]);
        stroke(l, w, w * .75, figure);
        stroke(l, w, w * .75, body);
    };
    const light = (list, w, dx) => {
        const c = blank();
        stroke(list.map(([x, y]) => [x + dx, y]), w, w * .5, c);
        erase(figure, c);
    };
    const PEOPLE = [ { dx: -7, fills: [[[833, 813], [840, 812.5], [843, 817], [842, 824], [837, 827], [832, 824], [831, 817]], [[828, 826], [837, 828], [844, 827], [848, 842], [843.5, 843], [844, 858], [820, 858], [820.5, 843], [815, 842], [820, 829]], [[820.5, 859.5], [843.5, 859.5], [843, 875], [833.5, 875], [832, 869], [830.5, 875], [821.5, 875]]], limbs: [[[817, 842], [815.5, 852], [816, 861]], [[846, 842], [848, 852], [847.5, 861]], [[827, 875], [828, 886], [830, 899], [827.5, 902]], [[838.5, 875], [836.5, 887], [833.5, 900]]], w: 3.6, lights: [[[832.5, 814], [837, 812.8], [842, 816]], [[823, 832], [822.5, 844], [822.5, 856]]] }, { dx: -7, fills: [[[873, 808], [879, 806], [883, 810], [882, 818], [876, 819], [873, 815]], [[873, 819], [882, 818], [886, 830], [885, 845], [874, 845], [872, 832]], [[870, 818], [871.5, 830], [869, 841], [861, 842], [856, 835], [860, 825]], [[874, 846.5], [886, 846.5], [885, 860], [874, 860]]], limbs: [[[877, 860], [876.5, 870], [875, 877]], [[883, 860], [883, 870], [884, 877]]], w: 3.4, lights: [[[874, 809], [878, 806.8]], [[860, 829], [863, 824], [867, 821]]] }, { dx: 0, fills: [[[886, 802], [891, 800], [896, 803], [896.5, 811], [892, 815], [887, 813]], [[885, 815], [897, 814.5], [906, 820], [909, 829], [903.5, 831], [903.5, 847], [883, 847], [883, 831], [878.5, 830], [880, 820]], [[882.5, 848.5], [904, 848.5], [905, 867], [896, 868], [893.5, 858], [891.5, 868], [882.5, 868]]], limbs: [[[880.5, 830], [879.5, 842], [881, 853]], [[906, 830], [907.5, 842], [906.5, 853]], [[887.5, 867], [889, 880], [890, 892], [886.5, 895.5]], [[900.5, 867], [899, 880], [895.5, 891]]], w: 3.8, lights: [[[887.5, 803], [891, 801.4]], [[886.5, 852], [886.5, 865]]], pack: [[887, 824], [895, 823.5], [898, 832], [897, 842], [888, 843], [885.5, 834]] }, { dx: 0, fills: [[[942, 802], [948, 801], [951.5, 805], [951, 812], [946, 815], [942, 812]], [[941, 816], [953, 814.5], [959, 819], [962, 846], [943, 850], [942, 833], [936, 832], [937, 821]], [[943.5, 851.5], [962.5, 847.5], [962, 864], [954.5, 865.5], [952.5, 860], [951.5, 866], [944.5, 866]]], limbs: [[[938, 832], [936, 844], [933, 855]], [[948, 865], [949, 877], [947.5, 889]], [[958.5, 863], [957.5, 875], [957.5, 887.5]]], w: 3.8, lights: [[[943, 804.5], [946.5, 802.4]], [[944.5, 821], [945.5, 833], [946.5, 845]]], bag: [[929, 856], [937, 856], [938.5, 876], [934, 879], [927.5, 875]] }, ];
    for (const { dx, fills, limbs, w, lights, pack, bag } of PEOPLE) {
        if (bag) {
            fill(bag, 0, dx);
            for (let i = 0; i < bag.length; i++) stroke([bag[i], bag[(i + 1) % bag.length]], 1.2, 1.2, figure);
        }
        for (const l of limbs) limb(l, w, dx);
        for (const f of fills) fill(f, 1, dx);
        for (const l of lights) light(l, 1.6, dx);
        if (pack) {
            fill(pack, 0, dx);
            stroke([[887, 834], [897, 832.5]], 1.2, 1, figure);
        }
    }
    const halo = blur(body, 2);
    for (let k = 0; k < N * N; k++) paper[k] = Math.max(paper[k] * (1 - smooth(.04, .22, halo[k])), figure[k]);
    // Sombra corta de cada quien sobre la arena.
    for (const [x, y] of [[828, 903], [892, 896], [958, 889]]) for (let i = 0; i < 3; i++) stroke([[x + i * 5, y + i * 1.6], [x + 26 - i * 4, y - 3 + i * 2]], 1.3, .5);
}

export default paper;
