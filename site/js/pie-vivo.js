// El paisaje del pie, dibujado en vivo con el estilo de la portada: papel recortado, por capas y en los cuatro modos de color.
// Los colores y las formas son los de todos los dibujos del sitio (arte-solara.js).
// Es el mismo dibujo de media/pie-paisaje.jpg (volcán, lomas, potreros con vacas, cerca y árboles). El cielo es el de siempre (solara.css).
// La imagen queda debajo: es la que se ve en el celular, con contraste alto, al imprimir y cuando en el panel se cambia por otra.

import { calm } from './motion.js';
import { near } from './hero-brisa.js';
import { PALETTE, PEOPLE, bird, crown, cut as paperCut, modeName, poly, random } from './arte-solara.js';

// El dibujo se piensa en este tamaño y se ajusta al ancho, pegado abajo.
const [W, H] = [1600, 428];
const EDGE = 60;

// Perfiles de cada capa: puntos [x, y] del borde de arriba, de lado a lado.
const RIDGES = {
    range: [[-60, 236], [70, 226], [180, 202], [260, 226], [420, 236], [700, 250], [1040, 240], [1122, 217], [1160, 224], [1210, 210], [1290, 230], [1370, 238], [1440, 217], [1520, 232], [1660, 246]],
    hill: [[-60, 262], [60, 256], [200, 236], [300, 206], [362, 194], [430, 214], [520, 250], [640, 280], [780, 298], [960, 296], [1080, 284], [1210, 250], [1330, 270], [1450, 284], [1660, 268]],
    back: [[-60, 318], [180, 330], [400, 318], [560, 326], [720, 346], [860, 336], [1010, 318], [1160, 322], [1290, 312], [1440, 326], [1660, 316]],
    field: [[-60, 372], [180, 368], [400, 378], [620, 384], [800, 366], [960, 350], [1110, 346], [1260, 362], [1420, 352], [1660, 336]],
    front: [[-60, 392], [110, 384], [320, 400], [560, 410], [820, 416], [1020, 416], [1200, 406], [1390, 392], [1660, 378]],
};
function heightAt(points, x) {
    const i = Math.max(1, points.findIndex(([px]) => px >= x));
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const k = Math.min(1, Math.max(0, (x - ax) / (bx - ax)));
    return ay + (by - ay) * (1 - Math.cos(k * Math.PI)) / 2;
}

// Árboles que se mecen: [tipo, x, base, tamaño]. Los de atrás van en el potrero y los demás, delante.
const BACK_TREES = [['round', 455, 334, 40], ['round', 742, 354, 44], ['round', 1046, 332, 66], ['round', 1224, 324, 46], ['round', 1420, 332, 40], ['round', 1520, 330, 60], ['pine', 1286, 338, 58], ['pine', 1316, 342, 74], ['pine', 1340, 338, 60], ['pine', 1364, 344, 70], ['pine', 1474, 340, 92]];
const FRONT_TREES = [['flat', 104, 384, 138], ['round', 28, 396, 108], ['flat', 236, 396, 158], ['round', 344, 402, 108], ['round', 494, 410, 74], ['round', 1050, 424, 62], ['pine', 1420, 424, 134], ['pine', 1506, 420, 122], ['pine', 1586, 414, 138], ['round', 1300, 418, 58], ['pine', 1364, 424, 76]];
const COWS = [[528, 346, 0.98, 1], [574, 351, 1.04, 1], [622, 356, 1, -1], [668, 359, 1.06, 1], [902, 384, 1.6, 1], [974, 379, 1.6, -1]];

const TREES = {
    round(g, h, look, seed) {
        poly(g, [[-h * 0.05, 0], [-h * 0.03, -h * 0.5], [h * 0.03, -h * 0.5], [h * 0.05, 0]], look.trunk);
        crown(g, 0, -h * 0.6, h * 0.46, h * 0.4, look.crown, seed);
    },
    // De copa ancha y plana, como los del dibujo
    flat(g, h, look, seed) {
        g.strokeStyle = look.trunk;
        g.lineCap = 'round';
        for (const [x, y, w] of [[-0.3, -0.62, 0.035], [0.3, -0.6, 0.035], [0.05, -0.74, 0.045]]) {
            g.lineWidth = h * w;
            g.beginPath();
            g.moveTo(0, -h * 0.26);
            g.quadraticCurveTo(h * x * 0.3, -h * 0.46, h * x, h * y);
            g.stroke();
        }
        poly(g, [[-h * 0.05, 0], [-h * 0.028, -h * 0.3], [h * 0.028, -h * 0.3], [h * 0.05, 0]], look.trunk);
        crown(g, -h * 0.28, -h * 0.66, h * 0.27, h * 0.14, look.crown, seed);
        crown(g, h * 0.3, -h * 0.64, h * 0.25, h * 0.13, look.crown, seed + 1);
        crown(g, 0, -h * 0.82, h * 0.36, h * 0.17, look.crown, seed + 2);
    },
    pine(g, h, { crown: [outer, inner], trunk }) {
        poly(g, [[-h * 0.03, 0], [-h * 0.03, -h * 0.2], [h * 0.03, -h * 0.2], [h * 0.03, 0]], trunk);
        for (let i = 0; i < 4; i++) {
            const [base, top, half] = [-h * (0.1 + i * 0.2), -h * (0.46 + i * 0.18), h * (0.27 - i * 0.055)];
            poly(g, [[-half, base], [0, top], [half, base], [half * 0.4, base - h * 0.035], [0, base + h * 0.02], [-half * 0.4, base - h * 0.035]], outer);
            poly(g, [[-half, base], [0, top], [0, base + h * 0.02], [-half * 0.4, base - h * 0.035]], inner);
        }
    },
};

// Las figuras van en cuadritos, como las personas de las portadas: bloques de color, sin curvas ni rostro.
const box = (g, x, y, w, h, fill) => { g.fillStyle = fill; g.fillRect(x, y, w, h); };

function cow(g, x, y, size, side, [coat, patch], t) {
    // Pasta casi todo el tiempo y a ratos levanta la cabeza
    const up = Math.max(0, Math.sin(t * 0.35 + x)) ** 3;
    g.save();
    g.translate(x, y);
    g.scale(size * side, size);
    box(g, -15, 0, 31, 2, 'rgba(0, 0, 0, .18)');
    for (const leg of [-9, 7]) box(g, leg, -8, 3.4, 8, 'rgba(0, 0, 0, .55)');
    for (const leg of [-13, 3]) box(g, leg, -8, 3.6, 8, patch);
    box(g, -16 + Math.sin(t * 2 + x) * 0.8, -19, 2, 10, patch);
    box(g, -14, -20, 25, 13, coat);
    box(g, -14, -10, 25, 3, 'rgba(0, 0, 0, .12)');
    box(g, -10, -20, 8, 7, patch);
    box(g, 2, -15, 6, 6, patch);
    g.translate(10, -13 - up * 8);
    box(g, -3, -3, 6, 8, coat);
    box(g, 0, -3, 9, 9, coat);
    box(g, 0, -3, 4, 5, patch);
    box(g, 6, 2, 5, 4, '#DDA890');
    box(g, -2, -5, 3, 2.4, patch);
    g.restore();
}

// Una persona, con los mismos bloques y colores que en la portada: chaqueta en dos tonos, mochila, cabeza cuadrada y pelo.
function hiker(g, x, y, { coat, patch, pack, skin, hair, guide }, t, i, lamp) {
    const step = Math.sin(t * 5 + i * 1.7);
    g.save();
    g.translate(x, y - Math.abs(step) * 0.8);
    if (lamp) {
        const glow = g.createRadialGradient(15, -17, 1, 15, -17, 52);
        glow.addColorStop(0, 'rgba(255, 226, 150, .75)');
        glow.addColorStop(0.3, 'rgba(255, 210, 130, .26)');
        glow.addColorStop(1, 'rgba(255, 210, 130, 0)');
        box(g, -38, -70, 106, 106, glow);
    }
    box(g, -13, -0.5, 26, 2.2, 'rgba(0, 0, 0, .2)');
    // Piernas y botas
    for (const [at, move] of [[-6, step], [1.4, -step]]) {
        box(g, at + move * 2.2, -10, 4.8, 8, '#26332F');
        box(g, at + move * 2.2, -2.6, 6.4, 2.8 - Math.max(0, move) * 0.6, '#5C4430');
    }
    // Mochila
    box(g, -15, -26, 9, 15, pack);
    box(g, -15, -16, 9, 5, 'rgba(0, 0, 0, .18)');
    box(g, -15, -26, 9, 2.4, 'rgba(255, 255, 255, .22)');
    // Chaqueta
    poly(g, [[-8, -26], [7, -26], [9.5, -9], [-9.5, -9]], coat);
    poly(g, [[-8, -26], [1, -26], [-3.5, -9], [-9.5, -9]], patch);
    box(g, -4.6, -26, 2.4, 9, '#26332F');
    // Brazo y linterna
    box(g, 3, -21, 9.5, 4, patch);
    box(g, 12, -21, 3.4, 4, skin);
    box(g, 13, -17, 4.6, 6, lamp ? '#FFE9A8' : '#F3F5ED');
    box(g, 12.4, -17.8, 5.8, 1.6, '#5A4028');
    box(g, 12.4, -11.6, 5.8, 1.4, '#5A4028');
    // Cabeza y pelo; quien guía lleva sombrero
    box(g, -5, -37, 11.5, 11, skin);
    poly(g, [[-7, -39], [7, -39], [7, -34.4], [-1.6, -33.4], [-2.2, -28], [-7, -28]], hair);
    if (guide) {
        box(g, -10.5, -37.4, 22, 3.2, '#896A4B');
        box(g, -6.5, -43, 13.6, 6, '#896A4B');
        box(g, -6.5, -39.4, 13.6, 2, '#D9EE92');
    }
    g.restore();
}

// Nube hecha de cuadros de esquinas cortadas, con la base recta y en sombra.
const PUFFS = [[-42, 5, 15], [-18, -7, 24], [13, -13, 29], [42, 1, 18]];
function cloud(g, x, y, size, color, shade) {
    g.save();
    g.translate(x, y);
    g.scale(size, size);
    // Un solo trazo para todos los cuadros: así no se marcan donde se enciman
    g.beginPath();
    for (const [px, py, r] of PUFFS) {
        const k = r * 0.5;
        [[-k, -r], [k, -r], [r, -k], [r, k], [k, r], [-k, r], [-r, k], [-r, -k]].forEach(([dx, dy], n) => (n ? g.lineTo(px + dx, py + dy) : g.moveTo(px + dx, py + dy)));
        g.closePath();
    }
    [[-62, 9], [64, 9], [70, 15], [64, 21], [-62, 21], [-68, 15]].forEach(([px, py], n) => (n ? g.lineTo(px, py) : g.moveTo(px, py)));
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.clip();
    box(g, -70, 14, 142, 8, shade);
    poly(g, [[42, -13], [42, -2], [36, 12], [48, 14], [62, 14], [62, -20]], shade.replace(/[\d.]+\)$/, (alpha) => `${parseFloat(alpha) / 2})`));
    g.restore();
}

// Sol en cuadros girados uno sobre otro: ocho puntas, como las copas de los árboles.
function sun(g, x, y, t, color) {
    const square = (half, turn, alpha, fill = color) => {
        g.save();
        g.globalAlpha = alpha;
        g.translate(x, y);
        g.rotate(turn);
        box(g, -half, -half, half * 2, half * 2, fill);
        g.restore();
    };
    const spin = t * 0.06;
    square(42, spin * 0.6, 0.16);
    square(42, spin * 0.6 + Math.PI / 4, 0.16);
    square(30, -spin + 0.3, 0.26);
    square(30, -spin + 0.3 + Math.PI / 4, 0.26);
    square(21, spin, 1);
    square(21, spin + Math.PI / 4, 1);
    square(12, -spin, 0.42, '#F2C45A');
    square(12, -spin + Math.PI / 4, 0.42, '#F2C45A');
}

// Luna de lados rectos, con el mismo halo de cuadros que el sol
function moon(g, x, y, color) {
    g.save();
    g.translate(x, y);
    for (const turn of [0.2, 0.2 + Math.PI / 4]) { g.save(); g.rotate(turn); g.globalAlpha = 0.07; box(g, -33, -33, 66, 66, color); g.restore(); }
    g.rotate(-0.35);
    g.globalAlpha = 0.95;
    poly(g, [[6, -20], [-8, -19], [-19, -9], [-19, 9], [-8, 19], [6, 20], [14, 14], [3, 11], [-4, 5], [-4, -5], [3, -11], [14, -14]], color);
    g.restore();
}

export function drawFooter(canvas) {
    const ctx = canvas.getContext('2d');
    const pointer = { x: -999, y: -999, seen: false };
    let look, scale, ratio, left, top;
    let layers = {};
    let sprites = [];

    // Una capa de papel: se dibuja una sola vez por tamaño y modo, con la sombra que deja sobre la de atrás.
    function paper(draw) {
        const sheet = document.createElement('canvas');
        sheet.width = Math.ceil((W + EDGE * 2) * scale * ratio);
        sheet.height = Math.ceil(H * scale * ratio);
        const g = sheet.getContext('2d');
        g.scale(scale * ratio, scale * ratio);
        g.translate(EDGE, 0);
        const cut = (paint, blur) => paperCut(g, look, scale * ratio, paint, blur);
        draw(g, cut);
        return sheet;
    }
    const ground = (g, points, fill, lift = 0) => {
        const edge = [];
        for (let x = -EDGE; x <= W + EDGE; x += 8) edge.push([x, heightAt(points, x) + lift]);
        poly(g, [...edge, [W + EDGE, H + 20], [-EDGE, H + 20]], fill);
    };
    // Dos papeles por loma: el del borde, iluminado, y el de encima, un poco más abajo.
    const slope = (g, cut, points, [base, rim], step = 7) => { cut(() => ground(g, points, rim)); ground(g, points, base, step); };
    const bushes = (g, points, from, to, count, size, drop, colors) => {
        for (let i = 0; i < count; i++) {
            const x = from + (to - from) * ((i + random(i + from) * 0.7) / count);
            const r = size * (0.7 + random(i * 3 + to) * 0.6);
            crown(g, x, heightAt(points, x) + drop - r * 0.25, r, r * 0.8, colors, i);
        }
    };

    function paint() {
        look = PALETTE[modeName()];
        const far = [look.hill[0], look.hill[1], 'transparent'];
        layers = {
            range: paper((g, cut) => slope(g, cut, RIDGES.range, look.range, 10)),
            cone: paper((g, cut) => {
                const [base, sunny, shade] = look.cone;
                const outline = [[440, 262], [520, 238], [610, 211], [690, 172], [752, 132], [784, 111], [800, 114], [822, 110], [852, 130], [918, 175], [1000, 217], [1090, 243], [1200, 268], [1200, 330], [440, 330]];
                cut(() => poly(g, outline, base), 14);
                // Las caras del volcán, de la boca a la falda
                poly(g, [[784, 111], [800, 114], [790, 170], [760, 214], [742, 262], [690, 290], [600, 292], [660, 240], [716, 196], [744, 152]], sunny);
                poly(g, [[784, 111], [752, 132], [690, 172], [610, 211], [520, 238], [600, 236], [680, 206], [740, 160]], look.range[1]);
                poly(g, [[822, 110], [852, 130], [918, 175], [1000, 217], [1090, 243], [1200, 268], [1080, 280], [980, 258], [900, 214], [848, 164]], shade);
                poly(g, [[806, 113], [818, 170], [850, 226], [884, 290], [830, 290], [812, 236], [800, 180]], shade);
                poly(g, [[822, 110], [836, 162], [890, 220], [960, 270], [930, 288], [870, 240], [832, 190]], sunny);
                poly(g, [[784, 111], [800, 114], [822, 110], [812, 121], [794, 121]], shade);
            }),
            hill: paper((g, cut) => {
                slope(g, cut, RIDGES.hill, look.hill, 9);
                poly(g, [[362, 200], [430, 220], [520, 256], [610, 282], [500, 290], [420, 262]], look.hill[1]);
                poly(g, [[1210, 256], [1300, 270], [1390, 286], [1290, 292]], look.hill[1]);
                bushes(g, RIDGES.back, -40, 420, 16, 20, 0, look.crown);
                bushes(g, RIDGES.back, 560, 1000, 18, 13, 2, look.crown);
                bushes(g, RIDGES.back, 1080, 1640, 22, 15, 2, look.crown);
            }),
            back: paper((g, cut) => {
                slope(g, cut, RIDGES.back, look.back, 6);
                bushes(g, RIDGES.field, 640, 860, 9, 14, 2, far);
                bushes(g, RIDGES.field, -40, 420, 13, 24, 4, look.crown);
                bushes(g, RIDGES.field, 1130, 1640, 15, 17, 2, look.crown);
            }),
            field: paper((g, cut) => {
                slope(g, cut, RIDGES.field, look.field, 6);
                // El sendero de los exploradores, el mismo de la portada
                for (const [drop, tall, color] of [[3, 13, look.path[0]], [5, 9, look.path[1]], [7, 2.5, look.path[2]]]) {
                    const top = [];
                    for (let x = -EDGE; x <= W + EDGE; x += 10) top.push([x, heightAt(RIDGES.field, x) + drop]);
                    poly(g, [...top, ...top.map(([x, y]) => [x, y + tall]).reverse()], color);
                }
                // Surcos del potrero
                g.strokeStyle = look.field[1];
                g.lineWidth = 1.4;
                for (const drop of [26, 38, 52]) {
                    g.beginPath();
                    for (let x = 500; x <= 1300; x += 10) g.lineTo(x, heightAt(RIDGES.field, x) + drop);
                    g.stroke();
                }
            }),
            front: paper((g, cut) => {
                // La cerca
                const posts = [650, 704, 758, 824, 888, 940, 1000];
                g.strokeStyle = look.post;
                g.lineWidth = 1;
                for (const wire of [-22, -13]) {
                    g.beginPath();
                    posts.forEach((x) => g.lineTo(x, heightAt(RIDGES.front, x) + wire));
                    g.stroke();
                }
                for (const x of posts) poly(g, [[x - 2.6, 428], [x - 2.2, heightAt(RIDGES.front, x) - 28], [x + 2.4, heightAt(RIDGES.front, x) - 30], [x + 2.8, 428]], look.post);
                slope(g, cut, RIDGES.front, look.front, 6);
                bushes(g, RIDGES.front, -50, 420, 13, 26, 14, look.crown);
                bushes(g, RIDGES.front, 1080, 1650, 15, 22, 14, look.crown);
            }),
        };
        sprites = [BACK_TREES, FRONT_TREES].map((trees) => trees.map(([kind, x, y, h], i) => {
            const image = document.createElement('canvas');
            image.width = Math.ceil(h * 1.4 * scale * ratio);
            image.height = Math.ceil(h * 1.15 * scale * ratio);
            const g = image.getContext('2d');
            g.scale(scale * ratio, scale * ratio);
            g.translate(h * 0.7, h * 1.08);
            TREES[kind](g, h, look, i * 1.3);
            return { image, x, y, h, phase: i * 2.1 };
        }));
    }

    function resize() {
        const box = canvas.getBoundingClientRect();
        if (!box.width) return false;
        ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.round(box.width * ratio);
        canvas.height = Math.round(box.height * ratio);
        scale = Math.max(box.width / W, box.height / H);
        [left, top] = [(box.width - W * scale) / 2, box.height - H * scale];
        paint();
        return true;
    }

    function sky(t) {
        // Sol de día y luna de noche, detrás del volcán
        if (look.sun) sun(ctx, 1010, 124, t, look.orb);
        else moon(ctx, 1160, 104, look.orb);
        if (!look.sun) {
            for (let i = 0; i < 46; i++) {
                const sy = 24 + random(i + 9) * 150;
                ctx.globalAlpha = Math.min(1, sy / 90) * (0.35 + 0.35 * Math.sin(t * 1.4 + i * 2));
                ctx.fillStyle = '#F3F5ED';
                const dot = 1.4 + random(i + 5) * 1.6;
                ctx.fillRect(random(i + 1) * W, sy, dot, dot);
            }
        }
        ctx.globalAlpha = 1;
        for (const [start, y0, size, speed] of [[180, 132, 1, 5], [620, 88, 0.7, 7], [1330, 128, 1.15, 4], [1050, 178, 0.6, 6]]) cloud(ctx, ((start + t * speed) % (W + 260)) - 130, y0, size, look.cloud, look.dust ? 'rgba(166, 127, 88, .30)' : look.day ? 'rgba(120, 168, 156, .34)' : 'rgba(0, 0, 0, .10)');
        // Las dos lapas de la portada, solo de día
        if (look.sun) for (const i of [0, 1]) bird(ctx, ((t * 34 + 380 - i * 40) % (W + 200)) - 100, 118 + i * 18 + Math.sin(t * 0.8 + i) * 12, 0.72, Math.sin(t * 7 + i * 1.4));
    }

    // En el aire: luciérnagas de noche, semillas de día y polvo en la temporada seca.
    function air(t) {
        for (let i = 0; i < 44; i++) {
            const speed = look.dust ? 46 + random(i) * 50 : 7;
            const x = look.sun ? (random(i + 3) * W + t * speed) % W : random(i + 3) * W + Math.sin(t * 0.5 + i) * 16;
            const y = (look.dust ? 200 : 262) + random(i + 7) * 150 + Math.sin(t * 0.7 + i * 1.9) * 8;
            const pulse = 0.5 + 0.5 * Math.sin(t * 1.8 + i * 2.4);
            ctx.fillStyle = look.dust ? `rgba(246, 222, 180, ${0.2 + pulse * 0.3})` : look.sun ? `rgba(255, 253, 236, ${0.3 + pulse * 0.4})` : `rgba(217, 238, 146, ${pulse * 0.85})`;
            if (look.dust) { ctx.fillRect(x, y, 9 + random(i) * 9, 1.1); continue; }
            const dot = look.sun ? 2.2 : 3;
            ctx.fillRect(x, y, dot, dot);
        }
    }

    let waiting = false;
    let visible = false;
    let ready = false;
    function ask() {
        if (waiting || !visible || !ready || document.hidden) return;
        waiting = true;
        requestAnimationFrame(render);
    }

    function render(now) {
        waiting = false;
        const still = calm();
        const t = still ? 12 : now / 1000;
        const box = canvas.getBoundingClientRect();
        // Al bajar, las capas suben a distinta velocidad hasta quedar en su sitio cuando el paisaje se ve entero.
        const rise = still ? 0 : Math.min(1, Math.max(0, (box.bottom - innerHeight) / box.height));
        const cursor = { x: (pointer.x - box.left - left) / scale, y: (pointer.y - box.top - top) / scale };
        const lean = still || !pointer.seen ? 0 : Math.max(-1, Math.min(1, (cursor.x - W / 2) / (W / 2)));
        const depth = (k) => [-lean * k * 14, rise * k * 54];

        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(scale * ratio, 0, 0, scale * ratio, left * ratio, top * ratio);
        const at = (k, draw) => { ctx.save(); ctx.translate(...depth(k)); draw(); ctx.restore(); };
        const sheet = (name) => ctx.drawImage(layers[name], -EDGE, 0, W + EDGE * 2, H);
        const trees = (list) => {
            for (const { image, x, y, h, phase } of list) {
                const breeze = look.sun && !still && pointer.seen ? near(cursor, x, y - h * 0.6, 190) : 0;
                const away = x < cursor.x ? -1 : 1;
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(Math.sin(t * 0.9 + phase) * 0.012 + breeze * (away * 0.09 + Math.sin(t * 3 + phase) * 0.05));
                ctx.drawImage(image, -h * 0.7, -h * 1.08, h * 1.4, h * 1.15);
                ctx.restore();
            }
        };

        sky(t);
        at(0.1, () => sheet('range'));
        at(0.22, () => sheet('cone'));
        at(0.42, () => sheet('hill'));
        at(0.6, () => { sheet('back'); trees(sprites[0]); COWS.slice(0, 4).forEach(([x, y, size, side]) => cow(ctx, x, y, size, side, look.cow, t)); });
        at(0.8, () => {
            sheet('field');
            COWS.slice(4).forEach(([x, y, size, side]) => cow(ctx, x, y, size, side, look.cow, t));
            // Los seis exploradores de la portada cruzan el potrero; de noche, cada uno con su linterna
            PEOPLE.forEach((person, i) => { const x = ((t * 11 + 640 - i * 44) % (W + 160)) - 80; hiker(ctx, x, heightAt(RIDGES.field, x) + 10, person, t, i, !look.sun); });
        });
        at(1, () => { sheet('front'); trees(sprites[1]); });
        air(t);

        // De noche el cursor alumbra el paisaje (no el cielo)
        if (!look.sun && pointer.seen) {
            ctx.globalCompositeOperation = 'source-atop';
            const light = ctx.createRadialGradient(cursor.x, cursor.y, 6, cursor.x, cursor.y, 230);
            light.addColorStop(0, 'rgba(236, 244, 190, .34)');
            light.addColorStop(0.45, 'rgba(190, 220, 170, .13)');
            light.addColorStop(1, 'rgba(190, 220, 170, 0)');
            ctx.fillStyle = light;
            ctx.fillRect(-EDGE, 0, W + EDGE * 2, H);
            ctx.globalCompositeOperation = 'source-over';
        }
        if (!still) ask();
    }

    new ResizeObserver(() => { ready = resize(); ask(); }).observe(canvas);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; ask(); }).observe(canvas);
    addEventListener('pointermove', (event) => { Object.assign(pointer, { x: event.clientX, y: event.clientY, seen: true }); ask(); }, { passive: true });
    document.addEventListener('visibilitychange', ask);
    new MutationObserver((changes) => {
        if (ready && changes.some(({ attributeName }) => attributeName === 'data-theme')) paint();
        ask();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-a11y-calm'] });
}

// ¿La imagen es la de siempre? Si en el panel se puso otra, se deja esa. Se compara la claridad de unos trocitos a tamaño real:
// reducir la imagen entera daba valores distintos en cada navegador y el dibujo no salía.
const PATCH = 24;
const ORIGINAL = [[60, 40, 255], [1120, 60, 255], [2100, 60, 255], [1120, 200, 104], [1040, 260, 129], [1240, 280, 93], [300, 320, 118], [560, 380, 104], [1000, 430, 75], [1700, 440, 93], [180, 480, 29], [1980, 500, 26]];
const patches = (image) => {
    const dot = Object.assign(document.createElement('canvas'), { width: PATCH, height: PATCH }).getContext('2d', { willReadFrequently: true });
    return ORIGINAL.map(([x, y]) => {
        dot.drawImage(image, -x, -y);
        const { data } = dot.getImageData(0, 0, PATCH, PATCH);
        return data.reduce((sum, value, i) => (i % 4 === 3 ? sum : sum + value), 0) / (PATCH * PATCH * 3);
    });
};
const isOriginal = (image) => image.naturalWidth === 2240 && image.naturalHeight === 600 && patches(image).every((value, i) => Math.abs(value - ORIGINAL[i][2]) < 14);

// El pie se vuelve a armar al cambiar de idioma: el lienzo es siempre el mismo y solo cambia de lugar.
let canvas = null;
export async function liveFooter(art) {
    const image = art.querySelector('img');
    try { image.loading = 'eager'; await image.decode(); } catch { return; }
    if (!art.isConnected || !isOriginal(image)) return;
    const fresh = !canvas;
    canvas ??= document.createElement('canvas');
    art.append(canvas);
    art.classList.add('is-live');
    if (fresh) drawFooter(canvas);
}
