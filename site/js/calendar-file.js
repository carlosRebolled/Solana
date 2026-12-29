// Archivo .ics (RFC 5545) que abren los calendarios de siempre: las piezas que comparten el calendario del campus y la ficha del
// curso. Se arma en el navegador; no se envía nada.
export const icsText = (value) => String(value).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
export const icsMoment = (date) => `${date.toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`;
// Ninguna línea pasa de 75 bytes; la que sigue empieza con un espacio.
export function fold(line) {
    const encoder = new TextEncoder();
    const rows = [''];
    let size = 0;
    for (const letter of line) {
        const bytes = encoder.encode(letter).length;
        if (size + bytes > 75) { rows.push(' '); size = 1; }
        rows[rows.length - 1] += letter;
        size += bytes;
    }
    return rows.join('\r\n');
}

// Un día completo. `date`: «2027-01-30»; `url`: a dónde lleva el evento.
function dayEvent({ id, date, title, text, url }, now) {
    const next = new Date(`${date}T00:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const compact = (value) => value.replaceAll('-', '');
    return [
        'BEGIN:VEVENT', `UID:${id}@solarafieldschool.com`, `DTSTAMP:${icsMoment(now)}`,
        `DTSTART;VALUE=DATE:${compact(date)}`, `DTEND;VALUE=DATE:${compact(next.toISOString().slice(0, 10))}`,
        `SUMMARY:${icsText(title)}`, `DESCRIPTION:${icsText(text)}`, `URL:${url}`, 'TRANSP:TRANSPARENT', 'END:VEVENT'
    ];
}
export const daysFile = (list, now = new Date()) => `${['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Solara Field School//Cursos//ES', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', ...list.flatMap((entry) => dayEvent(entry, now)), 'END:VCALENDAR'].map(fold).join('\r\n')}\r\n`;
// Un solo día: la apertura de un curso.
export const dayFile = (entry, now = new Date()) => daysFile([entry], now);
