// Archivos CSV del panel: los arma el servidor y, en la demostración, el navegador.

// Lo que empieza con = + - @ (también los de ancho completo o con espacios antes) se escapa para que una hoja de cálculo no lo
// ejecute. Lo mismo después de un «;», una tabulación o un salto de línea: en un Excel en español, que separa por «;», ahí
// empieza otra celda.
export function csvCell(value) {
    if (value === null || value === undefined) return '';
    let cell = String(value);
    if (/^\s*[=+\-@＝＋－＠]|^[\t\r\n]/.test(cell)) cell = `'${cell}`;
    cell = cell.replace(/([;\t\r\n][\s"]*)(?=[=+\-@＝＋－＠])/g, "$1'");
    return /[",;\t\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
}

// `columns`: encabezados, para que un archivo sin filas también los tenga.
export function toCsv(rows, columns = Object.keys(rows[0] ?? {})) {
    // La marca BOM hace que Excel abra el archivo como UTF-8.
    return `\ufeff${[columns.join(','), ...rows.map((row) => columns.map((column) => csvCell(row[column])).join(','))].join('\r\n')}`;
}
