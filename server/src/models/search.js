// Piezas de SQL que comparten las listas del panel: buscar por palabras, juntar los filtros y contar días.

// Letras con tilde del español. SQLite no las cambia con lower(), así que se reemplazan una por una. La tabla es la
// misma en los dos lados: si solo se quitaran las tildes de lo escrito, «João» dejaría de encontrarse.
const FOLD = [['á', 'a'], ['é', 'e'], ['í', 'i'], ['ó', 'o'], ['ú', 'u'], ['ü', 'u'], ['ñ', 'n']];
const FOLD_SQL = [...FOLD, ...FOLD.map(([from, to]) => [from.toUpperCase(), to])];
const plain = (text) => FOLD.reduce((value, [from, to]) => value.replaceAll(from, to), String(text ?? '').normalize('NFC').toLowerCase());

// Palabras buscadas, como lista JSON: sin tildes ni mayúsculas, 120 letras y 8 palabras como máximo.
export const words = (q) => JSON.stringify(plain(q).slice(0, 120).split(/\s+/).filter(Boolean).slice(0, 8));

// Junta las columnas de dos en dos: así la consulta anida menos (D1 admite 100 niveles y SQLite normal, 1 000).
const joined = (parts) => {
    const half = parts.length >> 1;
    return half ? `(${joined(parts.slice(0, half))} || ' ' || ${joined(parts.slice(half))})` : parts[0];
};
const plainSql = (columns) => FOLD_SQL.reduce((sql, [from, to]) => `replace(${sql}, '${from}', '${to}')`, `lower(${joined(columns.map((column) => `coalesce(${column}, '')`))})`);

// Cada palabra debe estar en alguna columna, en cualquier orden. Sin LIKE: D1 limita su patrón a 50 bytes.
export const matchesWords = (columns) => `NOT EXISTS (SELECT 1 FROM json_each(?) w WHERE instr(${plainSql(columns)}, w.value) = 0)`;

// Un teléfono sin espacios, guiones ni paréntesis: así «80010001» encuentra «8001 0001».
export const digits = (column) => ["' '", "'-'", "'('", "')'"].reduce((sql, mark) => `replace(${sql}, ${mark}, '')`, column);

// Une condiciones: [¿se usa?, SQL con un «?» por valor, ...valores].
export function where(rules) {
    const used = rules.filter(([use]) => use);
    return { where: used.length ? `WHERE ${used.map(([, sql]) => `(${sql})`).join(' AND ')}` : '', binds: used.flatMap(([, , ...values]) => values) };
}

// Desde un momento (incluido) y hasta otro (sin incluirlo), como los da `dayRange` en requests/lists.js.
export const between = (column, { fromIso = null, beforeIso = null }) => [[fromIso, `${column} >= ?`, fromIso], [beforeIso, `${column} < ?`, beforeIso]];
