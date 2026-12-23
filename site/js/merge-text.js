// Une dos versiones de una misma nota escritas en lugares distintos (dos pestañas o dos dispositivos). Primero el texto
// de aquí, tal como se escribió, y al final las líneas que agregó el otro: no se pierde nada y el cursor de quien está
// escribiendo no se mueve. `before` es lo último que las dos tenían en común.
// La usan la libreta del campus (notebook.js) y el servidor (server/src/lib/stateMerge.js): así las dos dan lo mismo.
export function mergeText(before, own, other) {
    const known = new Set([...String(before ?? '').split('\n'), ...String(own).split('\n')]);
    const extra = String(other).split('\n').filter((line) => line.trim() && !known.has(line));
    return (own ? [own, ...extra] : extra).join('\n');
}
