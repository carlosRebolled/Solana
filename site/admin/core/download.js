// Descargas en Excel de las listas del panel. El botón «Excel» del menú «Descargar» (downloadMenu, en core/html.js) pide las mismas
// filas que el CSV, con los mismos filtros y el mismo permiso, y el archivo se arma aquí (core/xlsx.js).
import { environment } from '../../js/environment.js';
import { schoolToday } from '../../js/course-sale.js';
import { saveFile } from '../../js/save-file.js';
import { exportTable } from '../models/site.js';
import { locale, tr } from './language.js';
import { plural } from './format.js';
import { busy, toast } from './ui.js';
import { xlsx, XLSX_TYPE } from './xlsx.js';

// Ancho de cada columna según lo más largo que lleva, entre 9 y 48 letras.
const widthOf = (title, rows, index) => Math.min(48, Math.max(9, title.length + 2, ...rows.slice(0, 500).map((row) => String(row[index] ?? '').length + 1)));

// La hoja de una lista. `tags`: los filtros puestos, como se leen en la página. Las fechas van en hora UTC, como en el CSV, y lo dicen.
export function listSheet({ name, columns, rows, tags = [], generatedAt = new Date() }) {
    const moment = new Intl.DateTimeFormat(locale(), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(generatedAt);
    const parts = [`Solara Field School · ${name}`, tags.length ? `${tr('Filtros', 'Filters')}: ${tags.join(', ')}` : '', `${tr('generado', 'generated')} ${moment} UTC`, environment.backend ? '' : tr('Datos de ejemplo de la demostración', 'Sample data from the demo')];
    return {
        name, note: parts.filter(Boolean).join(' · '), rows,
        columns: columns.map(({ title, type }, index) => ({ title: type === 'date' ? `${title} (UTC)` : title, type, width: type === 'date' ? Math.max(18, title.length + 8) : widthOf(title, rows, index) }))
    };
}

// Un solo oyente para todo el panel: las listas se dibujan una y otra vez.
export function bindDownloads(root) {
    root.addEventListener('click', async ({ target }) => {
        const button = target.closest('[data-excel]');
        if (!button) return;
        const { excel: kind, query, name } = button.dataset;
        const tags = button.closest('dialog') ? [] : [...root.querySelectorAll('.adm-main .adm-result .is-tag')].map((tag) => tag.firstChild.textContent);
        const data = await busy(button, () => exportTable(kind, JSON.parse(query || '{}')));
        if (!data) return;
        saveFile(new Blob([xlsx([listSheet({ name, ...data, tags })])], { type: XLSX_TYPE }), `solara-${data.file}-${schoolToday()}.xlsx`);
        toast(tr(`Excel descargado con ${plural(data.rows.length, 'fila', 'filas')}.`, `Excel file downloaded with ${plural(data.rows.length, 'row', 'rows')}.`));
    });
}
