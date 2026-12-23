// Código QR de un texto corto (el enlace que verifica un certificado). Se calcula en el navegador, sin pedirle nada
// a otro sitio. Modo bytes, corrección M (se lee aunque se dañe cerca del 15 %) y versiones 1 a 10: hasta 213 bytes.

// Por versión: palabras de corrección por bloque y los bloques [cuántos, palabras de datos] (ISO/IEC 18004, nivel M).
const BLOCKS = [
    [10, [1, 16]], [16, [1, 28]], [26, [1, 44]], [18, [2, 32]], [24, [2, 43]],
    [16, [4, 27]], [18, [4, 31]], [22, [2, 38], [2, 39]], [22, [3, 36], [2, 37]], [26, [4, 43], [1, 44]]
];
// Centros de los cuadros de alineación por versión.
const ALIGNMENT = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const MASKS = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0
];

// Aritmética de Reed-Solomon en GF(256) con el polinomio 0x11D.
const EXP = [];
const LOG = [];
for (let value = 1, power = 0; power < 255; power++) {
    EXP[power] = value;
    LOG[value] = power;
    value = value << 1 ^ (value & 128 ? 0x11d : 0);
}
const multiply = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

// Palabras de corrección de un bloque.
export function correction(data, length) {
    let divisor = [1];
    for (let power = 0; power < length; power++) {
        const next = [...divisor, 0];
        divisor.forEach((value, index) => { next[index + 1] ^= multiply(value, EXP[power]); });
        divisor = next;
    }
    const rest = [...data, ...Array(length).fill(0)];
    data.forEach((_, index) => {
        const factor = rest[index];
        if (factor) divisor.forEach((value, offset) => { rest[index + offset] ^= multiply(value, factor); });
    });
    return rest.slice(data.length);
}

// Texto → palabras de datos y corrección, ya intercaladas entre los bloques.
function codewords(bytes, version) {
    const [length, ...groups] = BLOCKS[version - 1];
    const sizes = groups.flatMap(([count, size]) => Array(count).fill(size));
    const total = sizes.reduce((sum, size) => sum + size, 0);
    const bits = [];
    const push = (value, count) => { for (let bit = count - 1; bit >= 0; bit--) bits.push(value >> bit & 1); };
    push(4, 4);
    push(bytes.length, version < 10 ? 8 : 16);
    bytes.forEach((byte) => push(byte, 8));
    push(0, Math.min(4, total * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = [];
    for (let at = 0; at < bits.length; at += 8) data.push(parseInt(bits.slice(at, at + 8).join(''), 2));
    for (let pad = 0xec; data.length < total; pad ^= 0xec ^ 0x11) data.push(pad);
    let at = 0;
    const blocks = sizes.map((size) => data.slice(at, at += size));
    const checks = blocks.map((block) => correction(block, length));
    const mix = (lists) => Array.from({ length: Math.max(...lists.map((list) => list.length)) }, (_, index) => lists.map((list) => list[index])).flat().filter((value) => value !== undefined);
    return [...mix(blocks), ...mix(checks)];
}

// Resto de la división de códigos BCH: así se protegen el formato y la versión.
const bch = (value, generator, length) => {
    let rest = value;
    for (let bit = 0; bit < length; bit++) rest = rest << 1 ^ (rest >> length - 1 & 1 ? generator : 0);
    return value << length | rest & (1 << length) - 1;
};

// Puntos en contra de un dibujo: cuanto menos, más fácil de leer (las cuatro reglas del estándar).
function penalty(grid) {
    const size = grid.length;
    const columns = grid.map((_, x) => grid.map((row) => row[x]));
    let points = 0;
    for (const lines of [grid, columns]) {
        for (const line of lines) {
            let run = 0;
            line.forEach((value, index) => {
                run = index && value === line[index - 1] ? run + 1 : 1;
                if (run === 5) points += 3;
                else if (run > 5) points += 1;
            });
            const text = `0000${line.map(Number).join('')}0000`;
            for (const pattern of ['10111010000', '00001011101']) for (let at = text.indexOf(pattern); at >= 0; at = text.indexOf(pattern, at + 1)) points += 40;
        }
    }
    for (let y = 1; y < size; y++) for (let x = 1; x < size; x++) if (grid[y][x] === grid[y - 1][x] && grid[y][x] === grid[y][x - 1] && grid[y][x] === grid[y - 1][x - 1]) points += 3;
    const dark = grid.flat().filter(Boolean).length / (size * size);
    return points + Math.floor(Math.abs(dark * 100 - 50) / 5) * 10;
}

// Cuadrícula del código (true = oscuro), sin el borde blanco: quien lo dibuja debe dejar 4 cuadros libres alrededor.
export function qrMatrix(text) {
    const bytes = [...new TextEncoder().encode(text)];
    const version = BLOCKS.findIndex(([, ...groups], index) => groups.reduce((sum, [count, size]) => sum + count * size, 0) - (index < 9 ? 2 : 3) >= bytes.length) + 1;
    if (!version) throw new Error('El texto es demasiado largo para el código QR.');
    const size = version * 4 + 17;
    const grid = Array.from({ length: size }, () => Array(size).fill(false));
    const fixed = Array.from({ length: size }, () => Array(size).fill(false));
    const set = (x, y, dark) => { if (x < 0 || y < 0 || x >= size || y >= size) return; grid[y][x] = Boolean(dark); fixed[y][x] = true; };

    for (let at = 0; at < size; at++) { set(6, at, at % 2 === 0); set(at, 6, at % 2 === 0); }
    for (const [left, top] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
        for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) { const ring = Math.max(Math.abs(x), Math.abs(y)); set(left + x, top + y, ring !== 2 && ring !== 4); }
    }
    const centers = ALIGNMENT[version - 1];
    const last = centers.length - 1;
    centers.forEach((cx, i) => centers.forEach((cy, j) => {
        if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
        for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(cx + x, cy + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
    }));
    const format = (mask) => {
        const bits = bch(mask, 0x537, 10) ^ 0x5412; // El nivel M es 00: solo queda el número de la máscara.
        const bit = (index) => bits >> index & 1;
        for (let index = 0; index < 6; index++) set(8, index, bit(index));
        set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
        for (let index = 9; index < 15; index++) set(14 - index, 8, bit(index));
        for (let index = 0; index < 8; index++) set(size - 1 - index, 8, bit(index));
        for (let index = 8; index < 15; index++) set(8, size - 15 + index, bit(index));
        set(8, size - 8, true);
    };
    format(0);
    if (version >= 7) {
        const bits = bch(version, 0x1f25, 12);
        for (let index = 0; index < 18; index++) { const a = size - 11 + index % 3; const b = Math.floor(index / 3); set(a, b, bits >> index & 1); set(b, a, bits >> index & 1); }
    }

    // Los datos suben y bajan en zigzag, de dos en dos columnas, saltando la columna de la guía.
    const stream = codewords(bytes, version).flatMap((byte) => Array.from({ length: 8 }, (_, index) => byte >> 7 - index & 1));
    let next = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        const up = (right + 1 & 2) === 0;
        for (let step = 0; step < size; step++) for (const x of [right, right - 1]) { const y = up ? size - 1 - step : step; if (!fixed[y][x]) grid[y][x] = Boolean(stream[next++]); }
    }
    const draw = (mask) => { const copy = grid.map((row, y) => row.map((dark, x) => (fixed[y][x] ? dark : dark !== MASKS[mask](x, y)))); return copy; };
    let best = null;
    for (let mask = 0; mask < 8; mask++) {
        format(mask);
        const option = draw(mask);
        const points = penalty(option);
        if (!best || points < best.points) best = { points, option };
    }
    return best.option;
}
