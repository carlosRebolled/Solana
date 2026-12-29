// Gráficas del panel en SVG, sin librerías. Funciones puras; todo texto se escapa.
// Un solo color (el de acento). Los textos van en HTML, no dentro del SVG: así no se deforman y siguen el tamaño elegido.
import { esc } from './format.js';

const pct = (value) => `${Math.round(value * 100) / 100}%`;

// Escala con números redondos: 0, 20, 40, 60 para un máximo de 49. Siempre de 2 a 5 marcas.
export function ticks(max) {
    if (!(max > 0)) return [0];
    const unit = 10 ** Math.floor(Math.log10(max));
    const size = [0.5, 1, 2, 2.5, 5, 10].map((times) => times * unit).find((step) => max / step <= 4);
    return Array.from({ length: Math.ceil(max / size - 1e-9) + 1 }, (_, index) => Math.round(index * size * 100) / 100);
}

// Una columna por fila. `rows`: [{ label, value, text, tick }]; `text` es lo que se lee («14 dic 2026: $98 USD · 2 pedidos») y `tick`,
// si su fecha se escribe debajo. `none`: qué decir encima del eje cuando todo está en cero.
export function bars({ id, rows, label, format, none = '' }) {
    const blank = !rows.some((row) => row.value > 0);
    const scale = ticks(Math.max(0, ...rows.map((row) => row.value)));
    const top = scale.at(-1) || 1;
    const slot = 100 / rows.length;
    const best = rows.reduce((high, row, index) => (row.value > rows[high].value ? index : high), 0);
    return `<figure class="adm-plot${blank ? ' is-blank' : ''}" id="${esc(id)}"><p class="adm-plot-read" role="status" data-plot-read>${esc(blank ? '' : rows[best]?.text)}</p>
        <div class="adm-plot-body"><div class="adm-plot-y" aria-hidden="true">${scale.map((value) => `<small style="bottom:${pct((value / top) * 100)}">${esc(format(value))}</small>`).join('')}</div>
        ${blank && none ? `<p class="adm-plot-none">${esc(none)}</p>` : ''}<svg width="100%" height="170" role="img" tabindex="0" aria-label="${esc(label)}">${scale.map((value) => { const y = pct(100 - (value / top) * 100); return `<line class="grid" x1="0" x2="100%" y1="${y}" y2="${y}"/>`; }).join('')}
            ${rows.map((row, index) => { const height = (row.value / top) * 100; return `<g data-point="${index}" data-text="${esc(row.text)}"><rect class="hit" x="${pct(index * slot)}" y="0" width="${pct(slot)}" height="100%"/>${row.value > 0 ? `<rect class="bar" x="${pct((index + 0.14) * slot)}" y="${pct(100 - height)}" width="${pct(slot * 0.72)}" height="${pct(height + 5)}" rx="4"/>` : ''}</g>`; }).join('')}</svg></div>
        <div class="adm-plot-x" aria-hidden="true">${rows.map((row, index) => (row.tick ? `<small style="left:${pct((index + 0.5) * slot)}">${esc(row.label)}</small>` : '')).join('')}</div></figure>`;
}

// Avance de algo sobre un total: «3 de 5 clases con video».
export const meter = ({ value, max, label }) => `<span class="adm-meter"><span class="adm-meter-track" aria-hidden="true"><span style="width:${pct(max > 0 ? Math.min(1, value / max) * 100 : 0)}"></span></span><small>${esc(label)}</small></span>`;

// Lista de mayor a menor con su barra: cursos con más estudiantes.
export const rankBars = (rows) => { const top = Math.max(1, ...rows.map((row) => row.value)); return `<ol class="adm-rank">${rows.map((row) => `<li><a href="${esc(row.href)}">${esc(row.label)}</a><strong>${esc(row.value)}</strong><span class="adm-meter-track" aria-hidden="true"><span style="width:${pct((row.value / top) * 100)}"></span></span></li>`).join('')}</ol>`; };

// Línea pequeña para la cifra de ingresos. Es un adorno de la cifra: el dato exacto está en la gráfica grande.
export function sparkline(values) {
    const top = Math.max(...values, 0) || 1;
    const points = values.map((value, index) => `${Math.round((index / Math.max(1, values.length - 1)) * 1000) / 10},${Math.round((1 - value / top) * 260 + 20) / 10}`).join(' ');
    return `<svg class="adm-spark" viewBox="0 0 100 30" preserveAspectRatio="none" width="100%" height="30" aria-hidden="true"><polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}

// Lee la columna con el mouse, con el dedo o con las flechas.
export function bindPlot(root) {
    for (const plot of root.querySelectorAll('.adm-plot')) {
        const [svg, read, points] = [plot.querySelector('svg'), plot.querySelector('[data-plot-read]'), [...plot.querySelectorAll('[data-point]')]];
        let now = -1;
        const show = (index) => { now = Math.max(0, Math.min(points.length - 1, index)); points.forEach((point, place) => point.classList.toggle('is-on', place === now)); read.textContent = points[now].dataset.text; };
        svg.addEventListener('pointermove', (event) => { const point = event.target.closest('[data-point]'); if (point) show(Number(point.dataset.point)); });
        svg.addEventListener('pointerdown', (event) => { const point = event.target.closest('[data-point]'); if (point) show(Number(point.dataset.point)); });
        svg.addEventListener('keydown', (event) => { const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key]; if (!move) return; event.preventDefault(); show(now < 0 ? (move > 0 ? 0 : points.length - 1) : now + move); });
    }
}
