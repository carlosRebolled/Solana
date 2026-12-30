// Cuánto dura el acceso a un curso comprado y qué cuesta extenderlo (condiciones, punto 6). Lo usan el servidor y el sitio.
export const ACCESS_MONTHS = 12;
export const EXTENSION_PERCENT = 30;
export const extensionCents = (cents) => Math.round((cents * EXTENSION_PERCENT) / 100);

// El mismo día, `months` meses después: «2026-11-04» → «2027-11-04».
export function addMonths(day, months = ACCESS_MONTHS) {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + months);
    return date.toISOString().slice(0, 10);
}

// Una cuenta sin uso en este tiempo aparece en Personas para que la administración decida. Nada se borra solo.
export const UNUSED_MONTHS = 24;
export function unusedSince(now = new Date()) {
    const date = new Date(now);
    date.setUTCMonth(date.getUTCMonth() - UNUSED_MONTHS);
    return date.toISOString();
}
