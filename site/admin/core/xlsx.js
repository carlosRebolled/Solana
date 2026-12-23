// Archivo de Excel (.xlsx) armado en el navegador, sin librerías. Un .xlsx es un ZIP con hojas en XML:
// aquí se guardan sin comprimir, que Excel, LibreOffice y Google Sheets abren sin problema.
//
//   xlsx([{ name: 'Resumen', columns: [{ title: 'Mes', width: 12 }, { title: 'Total', type: 'money' }], rows: [['2026-01', 39]] }])
//
// Tipos de columna: 'text' (por defecto), 'int', 'money' (2 decimales) y 'date' (fecha y hora ISO).
// Una fila puede ser { cells: [...], bold: true } para totales. Todo texto va como texto, nunca como
// fórmula: una celda que empieza con «=» se ve tal cual y no se ejecuta.

import { tr } from './language.js';

const encoder = new TextEncoder();

// Fecha y hora según el idioma del panel («2026-01-10 15:05» o «Jan 10, 2026 3:05 PM»). En inglés ocupa más: con menos ancho,
// Excel mostraría ##### en vez de la fecha.
const DATE_FORMAT = tr('yyyy-mm-dd hh:mm', '[$-409]mmm\\ d\\,\\ yyyy\\ h:mm\\ AM/PM');
const DATE_WIDTH = tr(0, 22);

// Quita los caracteres de control que el XML no admite y escapa los especiales.
const xml = (value) => String(value).replace(/[^\t\n\r -퟿-�\u{10000}-\u{10FFFF}]/gu, '').replace(/[<>&"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[char]);

// A, B, … Z, AA, AB…
export function columnName(index) {
    let name = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    return name;
}

// Fecha ISO → número de serie de Excel (días desde 1899-12-30), en hora UTC.
export const excelDate = (iso) => Date.parse(iso) / 86400000 + 25569;

// Estilos: 0 normal, 1 encabezado, 2 dinero, 3 fecha y hora, 4 total en negrita, 5 dinero en negrita, 6 entero en negrita.
const STYLE = { text: 0, int: 0, money: 2, date: 3 };
const BOLD = { text: 4, int: 6, money: 5, date: 4 };

function cell(ref, value, type, bold) {
    if (value === null || value === undefined || value === '') return '';
    const style = (bold ? BOLD : STYLE)[type] ?? 0;
    const s = style ? ` s="${style}"` : '';
    if (type === 'date') {
        const serial = excelDate(value);
        return Number.isFinite(serial) ? `<c r="${ref}"${s}><v>${serial}</v></c>` : '';
    }
    if ((type === 'money' || type === 'int') && Number.isFinite(Number(value))) return `<c r="${ref}"${s}><v>${Number(value)}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
}

function sheetXml({ columns, rows = [], note }) {
    const lines = [];
    let rowNumber = 1;
    if (note) lines.push(`<row r="${rowNumber}">${cell(`A${rowNumber++}`, note, 'text')}</row>`);
    const headerRow = rowNumber;
    lines.push(`<row r="${rowNumber}">${columns.map((column, index) => `<c r="${columnName(index)}${rowNumber}" t="inlineStr" s="1"><is><t xml:space="preserve">${xml(column.title)}</t></is></c>`).join('')}</row>`);
    rowNumber++;
    for (const row of rows) {
        const cells = Array.isArray(row) ? row : row.cells;
        const bold = !Array.isArray(row) && row.bold;
        lines.push(`<row r="${rowNumber}">${columns.map((column, index) => cell(`${columnName(index)}${rowNumber}`, cells[index], column.type ?? 'text', bold)).join('')}</row>`);
        rowNumber++;
    }
    const widths = columns.map((column, index) => `<col min="${index + 1}" max="${index + 1}" width="${column.type === 'date' ? Math.max(column.width ?? 16, DATE_WIDTH) : column.width ?? 16}" customWidth="1"/>`).join('');
    // El encabezado queda fijo al bajar por la hoja.
    const pane = `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`;
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${pane}<cols>${widths}</cols><sheetData>${lines.join('')}</sheetData></worksheet>`;
}

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="${DATE_FORMAT}"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8F0D9"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="7">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

// Nombre de hoja válido para Excel: sin : \ / ? * [ ], hasta 31 caracteres y sin repetir.
function sheetNames(sheets) {
    const used = new Set();
    return sheets.map((sheet, index) => {
        let name = String(sheet.name ?? '').replace(/[:\\/?*[\]]/g, ' ').trim().slice(0, 31) || `${tr('Hoja', 'Sheet')} ${index + 1}`;
        while (used.has(name.toLowerCase())) name = `${name.slice(0, 28)} ${index + 1}`;
        used.add(name.toLowerCase());
        return name;
    });
}

export function xlsxFiles(sheets) {
    const names = sheetNames(sheets);
    const files = {
        '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
        '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((name, index) => `<sheet name="${xml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
        'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
        'xl/styles.xml': STYLES
    };
    sheets.forEach((sheet, index) => { files[`xl/worksheets/sheet${index + 1}.xml`] = sheetXml(sheet); });
    return files;
}

// ---------- ZIP sin compresión ----------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
});
export function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

// Fecha fija 1980-01-01 en cada archivo del ZIP (el formato no admite una anterior).
const DOS_DATE = (0 << 9) | (1 << 5) | 1;

export function zip(files) {
    const parts = [];
    const central = [];
    let offset = 0;
    for (const [path, content] of Object.entries(files)) {
        const name = encoder.encode(path);
        const data = typeof content === 'string' ? encoder.encode(content) : content;
        const crc = crc32(data);
        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034B50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true); local.setUint16(12, DOS_DATE, true);
        local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true); local.setUint16(26, name.length, true);
        parts.push(new Uint8Array(local.buffer), name, data);
        const entry = new DataView(new ArrayBuffer(46));
        entry.setUint32(0, 0x02014B50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true); entry.setUint16(8, 0x0800, true); entry.setUint16(14, DOS_DATE, true);
        entry.setUint32(16, crc, true); entry.setUint32(20, data.length, true); entry.setUint32(24, data.length, true); entry.setUint16(28, name.length, true);
        entry.setUint32(42, offset, true);
        central.push(new Uint8Array(entry.buffer), name);
        offset += 30 + name.length + data.length;
    }
    const size = central.reduce((sum, part) => sum + part.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    const count = Object.keys(files).length;
    end.setUint32(0, 0x06054B50, true); end.setUint16(8, count, true); end.setUint16(10, count, true); end.setUint32(12, size, true); end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((sum, part) => sum + part.length, 0));
    let position = 0;
    for (const part of all) { out.set(part, position); position += part.length; }
    return out;
}

export const xlsx = (sheets) => zip(xlsxFiles(sheets));
export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
