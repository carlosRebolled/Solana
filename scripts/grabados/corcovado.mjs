// Corcovado: el tronco en la playa, el bosque y la costa que se aleja.
import { N, photo, field, clamp, smooth, mix, noise, blur, blurIn, flow, soften, lines, ink, blank, random } from './nucleo.mjs';
import { polygon, clean, at2, foliage, snap, scale, local, stretch, sky, outline, over, drawContours, hatch, detail } from './zonas.mjs';
const crop = { left: 70, top: 0, side: 1175 };
const at = scale(crop);
const P = await photo('paisaje-corcovado', crop);
const { L, R, G, B } = P;
const Q = (pts) => pts.map(([x, y]) => at(x, y));
const poly = (pts, soft) => polygon(Q(pts), soft);
const cell = (x, y) => (y | 0) * N + (x | 0);
const Y = (y) => at(0, y)[1];
const X = (x) => at(x, 0)[0];
const and = (a, b) => field((x, y, k) => a[k] * b[k]);
const not = (a, b) => field((x, y, k) => a[k] * (1 - b[k]));
// Quita las motas: borra las manchas de menos de `least` píxeles.
const holes = (F, least) => {
    const c = clean(field((x, y, k) => 1 - F[k]), least);
    return field((x, y, k) => 1 - c[k]);
};
// Rayas sueltas de buril: cada una nace fina, engorda y termina en punta; el tono decide cuántas hay y su grueso.
const spot = (x, y) => cell(clamp(x, 0, N - 1), clamp(y, 0, N - 1));
function strokes(paper, mask, dark, { pitch = 6, thick = 2, length = 60, seed = 1, wave = 0, slope = 0, gap = 26, sure = .55 } = {}) {
    const rnd = random(seed);
    const lean = Math.abs(slope) * N;
    for (let y0 = -lean, row = 0; y0 < N + lean; y0 += pitch * mix(.86, 1.14, rnd()), row++) for (let x = -rnd() * length; x < N + 8;) {
        const l = length * mix(.4, 1.7, rnd());
        const chance = rnd();
        const lift = (rnd() - .5) * pitch * .35;
        const line = [];
        let sum = 0;
        let n = 0;
        for (let q = x; q < x + l; q += 2) {
            const y = y0 + lift + slope * q + wave * (noise(q / 44, row * .3, seed) - .5) * 2;
            if (y < 0 || y >= N) continue;
            line.push([q, y]);
            const k = spot(q, y);
            if (mask[k] > .5) {
                sum += dark[k];
                n++;
            }
        }
        const d = n ? sum / n : 0;
        x += l + gap * rnd() * (1.3 - d);
        if (line.length < 4 || chance > smooth(0, sure, d)) continue;
        // El tramo que cae dentro de la zona se dibuja con sus propias puntas.
        let run = [];
        const flush = () => {
            if (run.length > 3) {
                const m = run.length - 1;
                ink(paper, [run], (a, b, i) => thick * Math.pow(Math.max(0, dark[spot(a, b)] * .55 + d * .45), .7) * Math.min(1, i / 5 + .12, (m - i) / 7 + .06) * mix(.8, 1.1, noise(a / 15, row, seed + 1)));
            }
            run = [];
        };
        for (const p of line) {
            const k = spot(p[0], p[1]);
            if (mask[k] > .5 && dark[k] > .03) run.push(p);
            else flush();
        }
        flush();
    }
}

// ---------- Zonas (coordenadas de la foto original) ----------
const logTop = [[497, 649], [515, 663], [538, 683], [585, 686], [620, 682], [655, 682], [696, 689], [737, 704], [777, 727], [807, 750], [842, 772], [888, 799], [935, 826], [976, 850], [999, 854], [1020, 870], [1034, 887], [1063, 904], [1090, 918], [1110, 926]];
const logLow = [[500, 706], [532, 737], [567, 750], [608, 762], [649, 771], [678, 782], [702, 800], [731, 829], [760, 855], [789, 882], [824, 914], [859, 943], [900, 975], [941, 1007], [976, 1036], [1005, 1055], [1034, 1075], [1058, 1092]];
const tip = [[1121, 938], [1136, 949], [1141, 958], [1136, 968], [1125, 978], [1102, 981], [1087, 979], [1079, 990], [1066, 995], [1085, 1008], [1100, 1018], [1112, 1031], [1121, 1042], [1121, 1054], [1118, 1062], [1120, 1076], [1115, 1091], [1100, 1099], [1080, 1101]];
const rim = [[1058, 1092], [1046, 1076], [1039, 1058], [1035, 1041], [1025, 1025], [1020, 1005], [1027, 985], [1034, 965], [1040, 948], [1057, 938], [1074, 926], [1090, 920], [1110, 926]];
const faceRaw = poly([...rim, ...tip]);
const trunkRaw = blur(snap(poly([...logTop, ...tip, ...[...logLow].reverse()]), L, 4), 2.4);
const trunk = field((x, y, k) => smooth(.38, .62, trunkRaw[k]));
const face = field((x, y, k) => smooth(.35, .65, faceRaw[k]) * trunk[k]);
const pileLine = [[0, 507], [48, 499], [43, 464], [59, 467], [99, 488], [93, 459], [107, 451], [123, 459], [120, 432], [149, 419], [155, 427], [131, 453], [136, 472], [171, 496], [184, 496], [172, 467], [208, 463], [219, 472], [216, 488], [205, 504], [240, 507], [315, 507], [325, 507], [328, 469], [336, 453], [357, 440], [368, 451], [395, 459], [400, 451], [421, 456], [424, 480], [443, 475], [464, 469], [477, 448], [477, 421], [504, 413], [501, 420], [488, 432], [483, 459], [477, 477], [501, 491], [525, 515], [512, 518], [475, 513], [464, 520], [496, 525], [528, 544], [549, 560], [587, 568], [613, 557], [640, 551], [678, 543], [705, 540], [719, 558], [754, 584], [772, 607], [770, 634], [748, 657], [734, 666], [702, 667], [649, 666], [649, 680], [602, 684], [538, 683], [503, 651], [500, 700], [507, 720], [528, 741], [507, 755], [469, 752], [437, 741], [432, 722], [373, 739], [368, 731], [288, 733], [240, 722], [200, 700], [176, 707], [123, 728], [75, 747], [0, 765]];
const pile = not(snap(poly(pileLine), L, 3), trunk);
const shadeAll = poly([[240, 716], [290, 733], [326, 726], [345, 744], [366, 758], [410, 763], [459, 765], [500, 765], [533, 769], [552, 775], [570, 786], [597, 815], [632, 858], [667, 899], [713, 943], [754, 978], [777, 1010], [795, 1045], [824, 1083], [853, 1108], [880, 1117], [912, 1123], [970, 1128], [1034, 1128], [1063, 1126], [1076, 1121], [1064, 1111], [1046, 1099], [1022, 1083], [1003, 1068], [992, 1052], [980, 1035], [900, 950], [700, 770], [600, 735], [520, 700], [400, 690], [300, 700]], 1);
const shade = not(not(field((x, y, k) => smooth(.35, .65, shadeAll[k])), trunk), pile);
const airRaw = blur(field((x, y, k) => (y < Y(470) ? smooth(.08, .17, B[k] - R[k]) * smooth(.42, .56, L[k]) : 0)), 1.1);
const air = holes(clean(airRaw, 90), 260);
const seaFlat = snap(poly([[470, 484], [640, 484], [800, 482], [1000, 479], [1260, 476], [1260, 672], [1160, 660], [1090, 640], [1040, 625], [1000, 612], [945, 597], [890, 588], [850, 570], [780, 562], [720, 548], [640, 534], [500, 530]]), L, 4);
const sea = field((x, y) => at2(seaFlat, x, y > Y(520) ? y + (noise(x / 23, 4, 15) - .5) * 11 + Math.abs(noise(x / 9, 7, 16) - .5) * 7 : y));
const shoreAt = field((x) => Y(mix(477, 473, smooth(X(600), X(1250), x))) + (noise(x / 17, 1, 5) - .5) * 9 * (1 - smooth(X(560), X(900), x) * .6) + (noise(x / 5, 2, 6) - .5) * 5);
const beach = field((x, y, k) => smooth(-.7, .7, y - shoreAt[k]));
const above = field((x, y, k) => Math.max(trunk[k], pile[k], shade[k]));
const rocks = [[[360, 821], [365, 800], [376, 788], [391, 781], [404, 782], [416, 787], [425, 798], [429, 811], [427, 832], [412, 836], [395, 834]], [[360, 917], [381, 907], [405, 909], [420, 916], [431, 925], [427, 936], [408, 938], [385, 930]], [[235, 1013], [248, 1003], [264, 1005], [275, 1021], [267, 1029], [251, 1029]], [[224, 752], [240, 749], [256, 755], [251, 763], [227, 764]], [[163, 760], [175, 758], [187, 760], [186, 768], [163, 767]], [[277, 774], [293, 767], [314, 774], [299, 780]], [[327, 781], [339, 779], [348, 789], [333, 790]], [[325, 799], [336, 796], [344, 799], [336, 804]], [[328, 831], [337, 829], [344, 833], [336, 837]], [[280, 747], [290, 739], [299, 736], [309, 741], [304, 750]], [[56, 763], [75, 757], [99, 768], [80, 772]], [[205, 768], [214, 763], [224, 764], [227, 772], [211, 773]], [[186, 1080], [196, 1071], [210, 1074], [211, 1088], [203, 1097], [190, 1092]], [[1139, 1036], [1150, 1030], [1160, 1044], [1148, 1046]]];
const stone = blank();
for (const r of rocks) over(stone, poly(r, 1.6));
const stones = snap(field((x, y, k) => smooth(.35, .65, stone[k])), L, 3);
const ground = field((x, y, k) => beach[k] * (1 - sea[k]) * (1 - above[k]));
const water = not(sea, above);
const wood = field((x, y, k) => (1 - air[k]) * (1 - beach[k]) * (1 - pile[k]));
const blue = blur(field((x, y, k) => B[k] - R[k]), 5);
const wet = field((x, y, k) => ground[k] * smooth(.02, .06, blue[k]) * (x > X(500) ? 1 : 0));
const dry = not(ground, wet);
const paper = blank();
const block = (m) => {
    for (let k = 0; k < N * N; k++) paper[k] *= 1 - smooth(.35, .65, m[k]);
};

// ---------- Cielo: rayitas finas; de las nubecitas quedan solo las más tenues ----------
const haze = blur(L, 2.5);
const usual = Array.from({ length: N }, (_, y) => {
    const v = [];
    for (let x = X(420) | 0; x < N; x += 3) if (air[cell(x, y)] > .5) v.push(haze[cell(x, y)]);
    v.sort((a, b) => a - b);
    return v.length ? v[v.length >> 1] : 1;
});
const patch = blur([[[556, 84], [610, 66], [645, 74], [610, 100], [562, 100]], [[700, 224], [840, 214], [850, 238], [715, 243]]].reduce((m, p) => over(m, poly(p, 0)), blank()), 7);
const cloud = blur(field((x, y, k) => smooth(.0, .07, haze[k] - usual[y] + (noise(x / 40, y / 9, 14) - .5) * .02) * patch[k] * air[k]), 3.5);
sky(paper, air, field((x, y, k) => mix(.82, .24, smooth(0, Y(450), y)) * (1 - smooth(.1, .4, cloud[k]))), { thick: 1.4, calm: .95 });

// ---------- Hojas ----------
const leafTone = field((x, y, k) => .35 * L[k] + .65 * G[k]);
const farness = field((x) => smooth(X(520), X(600), x));
const swayed = field((x, y) => leafTone[cell(clamp(x + (noise(x / 13, y / 13, 23) - .5) * 26, 0, N - 1), clamp(y + (noise(x / 13, y / 13, 24) - .5) * 12, 0, N - 1))]);
const nearLeaf = foliage(leafTone, wood, { seed: 41, light: .62 });
const farLeaf = foliage(swayed, wood, { seed: 42, size: 5, fat: 1.7, step: 2.7, crown: 7, light: .86, twig: .95 });
over(paper, field((x, y, k) => (noise(x / 9, y / 9, 77) > farness[k] * 1.02 - .01 ? nearLeaf[k] : farLeaf[k])));
// Ramitas sueltas contra el cielo.
for (const [w, ...pts] of [[2.4, [334, 252], [331, 205], [331, 176], [322, 152], [306, 131], [288, 117]], [1.6, [331, 180], [344, 160], [353, 139]], [2.2, [372, 217], [370, 190], [376, 168], [393, 155]], [1.4, [370, 191], [386, 179], [405, 181]], [1.6, [331, 205], [318, 186], [306, 171], [298, 149]], [1.2, [322, 152], [336, 141], [340, 128]]]) {
    const q = Q(pts);
    const line = [];
    for (let i = 0; i < q.length - 1; i++) for (let n = 0; n < 12; n++) {
        const t = n / 12;
        const x = mix(q[i][0], q[i + 1][0], t);
        const y = mix(q[i][1], q[i + 1][1], t);
        line.push([x + (noise(x / 12, y / 12, 8) - .5) * 5, y + (noise(x / 12, y / 12, 9) - .5) * 5]);
    }
    ink(paper, [line], (x, y, i, l) => w * mix(1, .35, i / l.length));
}

// ---------- Mar: rayas sueltas, y la espuma en papel con su orilla ----------
const seaTone = stretch(blur(L, 2), water, .05, .8);
const foamRaw = blur(field((x, y, k) => water[k] * smooth(.6, .8, L[k])), 2.2);
const curlFlat = blur(poly([[1138, 522], [1150, 511], [1160, 507], [1172, 500], [1186, 503], [1200, 503], [1214, 509], [1230, 510], [1250, 515], [1250, 535], [1215, 534], [1180, 529], [1150, 526]], 0), 1.5);
const curl = field((x, y) => at2(curlFlat, x, y + Math.abs(noise(x / 8, 2, 19) - .5) * 12 + (noise(x / 3.5, 3, 20) - .5) * 5));
const under = poly([[1140, 526], [1180, 531], [1250, 537], [1250, 548], [1190, 543], [1145, 533]], 2);
strokes(paper, water, field((x, y, k) => clamp(((1 - seaTone[k]) * mix(1.12, .78, smooth(Y(540), Y(620), y)) + .2 * (1 - smooth(Y(490), Y(570), y))) * (1 - foamRaw[k] * .75) * (1 - curl[k]))), { pitch: 4.4, thick: 2.7, wave: 1.6, length: 34, seed: 51 });
over(paper, clean(outline(L, field((x, y, k) => water[k] * (y > Y(486) ? 1 : 0)), { from: .008, to: .03, thin: 1.3, length: 9 }), 26), .95);
drawContours(paper, blur(field((x, y, k) => (y < Y(500) ? 1 : sea[k])), 1.5), .5, { thick: 2.7, breaks: .06, smoothing: 4, mask: field((x, y, k) => (above[k] < .1 && x > X(720) ? 1 : 0)) });
drawContours(paper, curl, .5, { thick: 1.7, breaks: .22, smoothing: 3, mask: field((x, y, k) => (y < Y(518) && x > X(1149) ? 1 : 0)) });
strokes(paper, curl, field((x, y, k) => clamp(1.3 - L[k] * 1.3)), { pitch: 4, thick: 1.9, length: 13, seed: 55, slope: .2, wave: 3, gap: 8, sure: .5 });
strokes(paper, under, field(() => .95), { pitch: 4, thick: 2.6, length: 40, seed: 53, gap: 8 });
drawContours(paper, beach, .5, { thick: 1.5, breaks: .2, smoothing: 2, mask: field((x, y, k) => 1 - above[k]) });

// ---------- Arena ----------
// Cuánto falta para llegar a la espuma, hacia arriba.
const sinceFoam = blank();
for (let x = 0; x < N; x++) {
    let last = -999;
    for (let y = 0; y < N; y++) {
        const k = cell(x, y);
        if (sea[k] > .5) last = y;
        sinceFoam[k] = y - last;
    }
}
const calm = blur(above, 5);
const wetTone = stretch(blur(L, 2), wet, .04, .9);
strokes(paper, wet, field((x, y, k) => clamp((1.05 - wetTone[k] * .9) * mix(1, .3, smooth(6, 90, sinceFoam[k])))), { pitch: 4.8, thick: 2.2, length: 90, wave: .8, seed: 61, gap: 26, slope: -.03 });
const dryTone = stretch(blurIn(L, dry, 5), dry, .03, .95);
const sandy = field((x, y, k) => dry[k] * (1 - stones[k]));
strokes(paper, sandy, field((x, y, k) => clamp(.72 - dryTone[k] * .66)), { pitch: 6.4, thick: 1.8, length: 44, seed: 62, wave: 1.3, slope: -.05, gap: 16 });
const marks = field((x, y, k) => (dry[k] * (1 - stones[k]) + wet[k]) * (calm[k] < .04 ? 1 : 0) * beach[k] * (y > Y(490) ? 1 : 0));
const prints = detail(L, marks, { cut: .2, punch: 2.2, reach: 70, thin: 1.3, wide: 8 });
const nearStone = blur(stones, 12);
strokes(paper, marks, blur(prints, 1.6), { pitch: 3.4, thick: 2.4, length: 16, seed: 63, wave: 2, slope: .12, gap: 5, sure: .25 });
over(paper, clean(field((x, y, k) => prints[k] * (nearStone[k] > .06 || wet[k] > .5 ? 1 : 0)), 40));
const belly = blur(stones, 5);
hatch(paper, stones, field(() => .5), field((x, y, k) => clamp(1.1 - L[k] * 1.3 + (y + 7 < N ? smooth(.0, .45, belly[k - 3 * N] - belly[k + 3 * N]) * .8 : 0))), { pitch: 4, thick: 2.4, crossThick: 0, least: 4, taper: 3 });
drawContours(paper, blur(stones, 1), .5, { thick: 1.8, breaks: .05, least: 14 });

// ---------- Sombra: tinta con rayas finas de papel, más hacia la orilla de afuera, que se deshace ----------
over(paper, shade);
const deep = blur(field((x, y, k) => Math.max(shadeAll[k], trunk[k], pile[k])), 42);
const cuts = blank();
strokes(cuts, field((x, y, k) => shade[k] * (y > Y(745) ? 1 : 0)), field((x, y, k) => clamp(1.98 - deep[k] * 1.75)), { pitch: 5.2, thick: 2.2, length: 40, seed: 91, slope: -.04, gap: 12, sure: .75 });
for (let k = 0; k < N * N; k++) paper[k] *= 1 - cuts[k];

// ---------- Montón de troncos: cada palo con sus líneas a lo largo ----------
block(pile);
over(paper, and(shadeAll, field((x, y, k) => (pile[k] > .3 && pile[k] < .65 ? 1 : 0))));
const sticks = [[-.16, [0, 624], [107, 624], [160, 635], [187, 656], [192, 700], [123, 728], [75, 747], [0, 763]], [1.42, [430, 530], [468, 530], [478, 600], [492, 690], [492, 700], [470, 690], [437, 700], [437, 640], [433, 590]], [.07, [490, 582], [640, 590], [668, 598], [668, 637], [560, 632], [500, 620]], [1.62, [300, 580], [330, 580], [327, 650], [310, 650], [293, 655]], [.6, [352, 530], [385, 545], [430, 575], [418, 590], [410, 590], [360, 560]]];
const PF = flow(L, 5, 1.3);
let cs = field((x, y, k) => Math.cos(2 * PF.angle[k]));
let sn = field((x, y, k) => Math.sin(2 * PF.angle[k]));
const rounded = blank();
for (const [t, ...pts] of sticks) {
    const m = blur(poly(pts, 0), 3);
    const soft = blur(poly(pts, 0), 9);
    for (let k = 0; k < N * N; k++) {
        const w = m[k] * .88;
        cs[k] = mix(cs[k], Math.cos(2 * t), w);
        sn[k] = mix(sn[k], Math.sin(2 * t), w);
        rounded[k] = Math.max(rounded[k], m[k] * (.12 + .4 * (1 - smooth(.55, 1, soft[k]))));
    }
}
const pileWay = soften(field((x, y, k) => .5 * Math.atan2(sn[k], cs[k])), 2);
const pt = stretch(local(L, 50, .35, .05, pile), pile, .03, .95);
hatch(paper, pile, pileWay, blur(field((x, y, k) => clamp(1.02 - pt[k] * 1.1 + rounded[k])), 1), { pitch: 4.6, thick: 3, solidAt: .84, crossAt: .66, crossThick: 1.6, seed: 71 });
over(paper, clean(outline(L, pile, { from: .004, to: .025, thin: 1.3 }), 20));
drawContours(paper, blur(pile, 1), .5, { thick: 2, breaks: .05, smoothing: 3, mask: field((x, y, k) => 1 - shadeAll[k]) });

// Lo que en la foto es negro (huecos y sombra bajo los palos) queda en tinta llena, sin filos claros entre una zona y otra.
const pit = blur(L, 1.4);
over(paper, field((x, y, k) => smooth(.17, .12, pit[k]) * smooth(.3, .6, Math.max(pile[k], shadeAll[k] * (x < X(545) ? 1 : 0)))));

// ---------- Tronco grande: líneas que siguen su curva, luz arriba y sombra propia abajo ----------
block(trunk);
const nearest = (line, x, y) => {
    let best = 1e9;
    let t = 0;
    for (let i = 0; i < line.length - 1; i++) {
        const [ax, ay] = line[i];
        const [bx, by] = line[i + 1];
        const dx = bx - ax;
        const dy = by - ay;
        const q = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy));
        const d = Math.hypot(x - ax - dx * q, y - ay - dy * q);
        if (d < best) {
            best = d;
            t = Math.atan2(dy, dx);
        }
    }
    return [best, t];
};
const topQ = Q(logTop);
const lowQ = Q(logLow);
const across = blank();
const grain0 = blank();
for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k++) if (trunk[k] > .01) {
    const [a, s] = nearest(topQ, x, y);
    const [b, t] = nearest(lowQ, x, y);
    const v = a / (a + b + 1e-6);
    across[k] = v;
    grain0[k] = mix(s, t, v);
}
const grain = soften(grain0, 9, trunk);
const bark = not(trunk, face);
const lt = stretch(local(L, 40, .5, .05, bark), bark, .03, .9);
const round = field((x, y, k) => clamp((smooth(.25, .84, across[k]) - smooth(.88, 1, across[k]) * .3) * .82 + (1 - lt[k]) * .42 - .06));
hatch(paper, bark, grain, round, { pitch: 4.8, thick: 3.7, crossThick: 0, seed: 81, taper: 10, least: 20 });
over(paper, clean(outline(L, bark, { from: .007, to: .03, thin: 1.2, length: 9 }), 40));
const ft = stretch(local(L, 30, .3, .05, face), face, .03, .95);
hatch(paper, face, field((x, y) => 1.45 + (noise(x / 16, y / 16, 3) - .5) * 1.5), blur(field((x, y, k) => clamp(1.12 - ft[k] * 1.2)), 1.5), { pitch: 4.3, thick: 3.4, crossThick: 0, seed: 83, least: 5, taper: 3, wobble: .7, solidAt: .8 });
over(paper, clean(detail(L, face, { cut: .24, punch: 2.2, reach: 40, thin: 1.2, wide: 6 }), 24));
ink(paper, lines(grain, { pitch: 11, inside: (x, y) => bark[cell(x, y)] > .5 && across[cell(x, y)] > .07 && across[cell(x, y)] < .5, seed: 85, least: 30 }), (x, y, i, l) => 1.5 * smooth(.58, .75, noise(i / 26, (l[0][0] + l[0][1] * 3) / 9, 86)) * Math.min(1, i / 8, (l.length - i) / 8));
for (const [w, seed, ...pts] of [[3.4, 1, [905, 921], [940, 943], [985, 968], [1028, 992]], [2.6, 2, [893, 938], [925, 972], [950, 1000], [985, 1030]], [2, 3, [905, 921], [899, 930], [893, 938]], [1.8, 4, [925, 950], [965, 982], [1010, 1014]], [1.6, 5, [700, 724], [745, 752], [790, 792]], [1.5, 6, [820, 800], [870, 832], [905, 850]], [1.4, 7, [600, 700], [650, 704], [690, 718]]]) {
    const q = Q(pts);
    const line = [];
    for (let i = 0; i < q.length - 1; i++) for (let n = 0; n < 16; n++) {
        const t = n / 16;
        line.push([mix(q[i][0], q[i + 1][0], t), mix(q[i][1], q[i + 1][1], t) + (noise(i * 3 + t * 3, seed, 17) - .5) * 5]);
    }
    ink(paper, [line], (x, y, i, l) => w * Math.min(1, (i + 2) / 9, (l.length - i) / 14) * mix(.45, 1.15, noise(i / 5, seed, 18)) * (bark[cell(x, y)] > .5 ? 1 : 0));
}
drawContours(paper, trunkRaw, .5, { thick: 2.8, breaks: 0, smoothing: 5 });

export default paper;
