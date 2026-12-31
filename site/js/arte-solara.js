// El estilo de los dibujos de Solara: papel recortado, por capas. Lo usan la portada (hero-bosque.js), Organizaciones (hero-campamento.js) y
// el pie (pie-vivo.js), para que se vean de la misma mano. Un dibujo nuevo toma de aquí los colores, las copas, las nubes, las aves y las personas.
// La guía, con las reglas y cómo hacer uno nuevo, está en docs/marca/estilo-de-dibujos.md.

// Los colores de cada modo. Cada par es [color, borde iluminado].
// sun: es de día, así que el cursor mueve el aire (hero-brisa.js); de noche alumbra y las linternas van encendidas.
// range, cone y hill: cerros, volcán y lomas; back y field: potreros; front: lo más cercano; crown: copa [borde, centro, brillo];
// path: sendero [borde, tierra, huella]; water: agua [color, brillo]; veil: lo que va detrás del texto.
export const PALETTE = {
    dark: {
        range: ['#4B7667', '#5B8878'], cone: ['#2F5F53', '#427A69', '#224A41'], hill: ['#22503F', '#2D6150'], back: ['#33664B', '#417A58'], field: ['#25543E', '#30664B'], front: ['#132A1F', '#1B3A2B'],
        crown: ['#0E443B', '#1B6757', 'rgba(168, 203, 185, .30)'], trunk: '#1B2A22', path: ['#4A3B2B', '#6B553C', '#80684A'], water: ['#2C5F68', '#5E929A'],
        cow: ['#E4E6DA', '#2A3A33'], cloud: 'rgba(168, 203, 185, .20)', post: '#6C7F70', orb: '#EAF0D8', veil: '16, 32, 25',
    },
    black: {
        range: ['#383D3A', '#454B47'], cone: ['#262B28', '#39403C', '#1A1E1C'], hill: ['#1C221F', '#28302B'], back: ['#28302B', '#343E37'], field: ['#1B211E', '#262E29'], front: ['#0F1210', '#181D1A'],
        crown: ['#141A17', '#232C27', 'rgba(217, 238, 146, .16)'], trunk: '#0E1210', path: ['#24211C', '#37322A', '#453F35'], water: ['#1B2B30', '#34494F'],
        cow: ['#B9BDB4', '#1A1F1C'], cloud: 'rgba(200, 204, 198, .10)', post: '#565C57', orb: '#DADDD2', veil: '9, 12, 10',
    },
    brown: {
        sun: true, day: true, dust: true,
        range: ['#CDB08A', '#D9BF9B'], cone: ['#A67F58', '#C09A70', '#8A6645'], hill: ['#A88554', '#BC9A67'], back: ['#CDAF74', '#DCC188'], field: ['#B8935A', '#CBA86E'], front: ['#5E4128', '#745336'],
        crown: ['#7D6A35', '#A18C4C', 'rgba(250, 232, 178, .42)'], trunk: '#5A3E26', path: ['#A07344', '#C79C68', '#DDB888'], water: ['#8FA39A', '#BFCBBE'],
        cow: ['#FBF1DF', '#5A3A24'], cloud: 'rgba(250, 238, 216, .80)', post: '#8A6440', orb: '#FFE2A0', veil: '233, 219, 194',
    },
    light: {
        sun: true, day: true,
        range: ['#86B3A5', '#9AC3B4'], cone: ['#5B9A86', '#7DB8A2', '#437D6B'], hill: ['#478A66', '#5DA078'], back: ['#A3C96B', '#B8DA82'], field: ['#78B05E', '#8DC16D'], front: ['#1C5440', '#28694F'],
        crown: ['#2B7855', '#469A6C', 'rgba(217, 238, 146, .50)'], trunk: '#5A4028', path: ['#A9845A', '#CDA878', '#DFC296'], water: ['#7DB8C0', '#B5DADB'],
        cow: ['#FBFBF4', '#4A3A2E'], cloud: 'rgba(255, 255, 255, .92)', post: '#8A6A4A', orb: '#FFF0B0', veil: '240, 244, 234',
    },
};
export const modeName = () => (PALETTE[document.documentElement.dataset.theme] ? document.documentElement.dataset.theme : 'dark');

// El mismo grupo de seis en todos los dibujos; la primera persona guía.
export const PEOPLE = [
    { guide: true, coat: '#D9EE92', patch: '#B8CE6F', pack: '#896A4B', skin: '#B57B54', hair: '#26332F' },
    { coat: '#A8CBB9', patch: '#7EA893', pack: '#C86D4B', skin: '#9E6846', hair: '#2A1E19' },
    { coat: '#005044', patch: '#176B5C', pack: '#D9EE92', skin: '#C9966E', hair: '#3B281E' },
    { coat: '#E0C16C', patch: '#C8A349', pack: '#26332F', skin: '#8A5638', hair: '#1E1A18' },
    { coat: '#4D7B73', patch: '#325A54', pack: '#A27B58', skin: '#B57B54', hair: '#241C19' },
    { coat: '#C96F4B', patch: '#9F5234', pack: '#A8CBB9', skin: '#D4A57E', hair: '#4A3122' },
];

export const random = (seed) => { const n = Math.sin(seed * 127.1) * 43758.5453; return n - Math.floor(n); };

// Mezcla dos colores #RRGGBB: 0 es el primero y 1 el segundo.
export function mix(a, b, k) {
    const [from, to] = [a, b].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
    return `#${from.map((value, i) => Math.round(value + (to[i] - value) * k).toString(16).padStart(2, '0')).join('')}`;
}

export function poly(g, points, fill) {
    g.fillStyle = fill;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
}

// Un papel recortado: todo lo que se pinta dentro deja su sombra sobre lo de atrás. `unit` son los puntos de pantalla por unidad del dibujo.
export function cut(g, look, unit, paint, blur = 9) {
    g.save();
    Object.assign(g, { shadowColor: look.sun ? 'rgba(20, 40, 32, .30)' : 'rgba(0, 0, 0, .45)', shadowBlur: blur * unit, shadowOffsetY: -2 * unit });
    paint();
    g.restore();
}

// Copa con picos: la forma de árbol de Solara. De lado va sobre un tronco; desde arriba, sola.
export function crown(g, x, y, rx, ry, [outer, inner, shine], turn = 0) {
    const star = (k, spin, spikes = 9) => Array.from({ length: spikes * 2 }, (_, i) => {
        const a = (i * Math.PI) / spikes + spin;
        const r = (i % 2 ? 0.74 : 1) * k;
        return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r];
    });
    poly(g, star(1, turn), outer);
    poly(g, star(0.66, turn + 0.2).map(([px, py]) => [px - rx * 0.08, py - ry * 0.12]), inner);
    poly(g, [[x - rx * 0.1, y - ry * 0.1], [x - rx * 0.5, y - ry * 0.32], [x - rx * 0.16, y - ry * 0.58]], shine);
}

// Copas vistas desde arriba, dibujadas una vez: cuatro verdes cercanos de la misma paleta.
export function crownSprites(look, radii = [56, 48, 66, 40]) {
    const [outer, inner, shine] = look.crown;
    const tones = [look.crown, [mix(outer, look.front[0], 0.3), mix(inner, look.front[1], 0.3), shine], [mix(outer, look.hill[0], 0.35), mix(inner, look.hill[1], 0.3), shine], [mix(outer, look.field[0], 0.3), mix(inner, look.field[1], 0.3), shine]];
    return radii.map((radius, i) => {
        const sprite = document.createElement('canvas');
        sprite.width = sprite.height = Math.ceil(radius * 2 + 44);
        const g = sprite.getContext('2d');
        g.translate(sprite.width / 2, sprite.height / 2);
        g.save();
        Object.assign(g, { shadowColor: look.sun ? 'rgba(20, 40, 32, .38)' : 'rgba(0, 0, 0, .5)', shadowBlur: 9, shadowOffsetX: 6, shadowOffsetY: 9 });
        crown(g, 0, 0, radius, radius, tones[i % tones.length], i * 1.3);
        g.restore();
        crown(g, 0, 0, radius, radius, tones[i % tones.length], i * 1.3);
        return sprite;
    });
}

// El suelo visto desde arriba: las mismas lomas del pie, un papel sobre otro.
export function terraces(g, look, unit, width, height, step = 168) {
    const deep = [mix(look.field[0], look.hill[0], 0.5), mix(look.field[1], look.hill[1], 0.5)];
    const tones = [look.back, look.field, deep, look.field];
    const edge = (i, drop) => {
        const points = [];
        for (let x = -20; x <= width + 20; x += 12) {
            const k = x / 1440;
            points.push([x, i * step + drop + Math.sin(k * 4.6 + i * 2.1) * 36 + Math.sin(k * 10.5 + i * 1.3) * 13]);
        }
        return [...points, [width + 20, height + 60], [-20, height + 60]];
    };
    g.fillStyle = deep[0];
    g.fillRect(0, 0, width, height);
    for (let i = 0; i * step < height + 60; i++) {
        const [base, rim] = tones[i % tones.length];
        cut(g, look, unit, () => poly(g, edge(i, 0), rim), 14);
        poly(g, edge(i, 9), base);
    }
}

// Nube de papel, con la base recta.
export function cloud(g, x, y, size) {
    g.beginPath();
    for (const [dx, dy, r] of [[-44, 6, 14], [-20, -4, 24], [10, -8, 28], [38, 1, 19], [58, 8, 12]]) { g.moveTo(x + dx * size + r * size, y + dy * size); g.arc(x + dx * size, y + dy * size, r * size, 0, Math.PI * 2); }
    g.rect(x - 44 * size, y + 4 * size, 102 * size, 16 * size);
    g.fill();
}

// Lapa en vuelo, de día.
export const MACAW = ['#D8402F', '#2B74B8', '#E9B93A'];
export function bird(g, x, y, size, flap, colors = MACAW) {
    g.save();
    g.translate(x, y);
    g.rotate(-0.22);
    g.scale(size, size);
    for (const side of [-1, 1]) {
        const reach = side * (12 + flap * 9);
        poly(g, [[5, 0], [-3, 0], [-5, reach * 0.6], [1, reach * 0.62]], colors[0]);
        poly(g, [[1, reach * 0.55], [-5, reach * 0.52], [-9, reach], [-3, reach * 0.95]], colors[1]);
    }
    poly(g, [[13, 0], [7, -3], [-7, -2], [-7, 2], [7, 3]], colors[0]);
    poly(g, [[-7, -2], [-24, 0], [-7, 2]], colors[2]);
    g.restore();
}

// Lo que va detrás del texto de una portada, para que se lea: más tapado a la izquierda y en los bordes de arriba y abajo.
export function textVeil(ctx, look, width, height) {
    const [dx, dy] = [0.99, 0.139]; // 98 grados
    const half = (width * dx + height * dy) / 2;
    const [across, ends] = look.day ? [[0.96, 0.86, 0.1, 0], [0.1, 0]] : [[0.9, 0.72, 0.16, 0], [0.4, 0.6]];
    const side = ctx.createLinearGradient(width / 2 - dx * half, height / 2 - dy * half, width / 2 + dx * half, height / 2 + dy * half);
    [0, 0.34, 0.58, 0.8].forEach((stop, i) => side.addColorStop(stop, `rgba(${look.veil}, ${across[i]})`));
    const down = ctx.createLinearGradient(0, 0, 0, height);
    for (const [stop, alpha] of [[0, ends[0]], [0.24, 0], [0.76, 0], [1, ends[1]]]) down.addColorStop(stop, `rgba(${look.veil}, ${alpha})`);
    for (const fill of [down, side]) {
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, width, height);
    }
}
