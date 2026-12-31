// Reglas del equipo que usan el servidor y el campus: cuándo toca repasar un curso y los pasos y medidas de un piloto.
/** El día en que toca repasar un curso terminado, según los meses de su puesto. null: no se repasa. */
export function refreshOn({ state, finishedAt }, months) {
    if (state !== 'finished' || !finishedAt || !months) return null;
    const date = new Date(`${finishedAt.slice(0, 10)}T12:00:00.000Z`);
    const day = date.getUTCDate();
    date.setUTCMonth(date.getUTCMonth() + months);
    if (date.getUTCDate() !== day) date.setUTCDate(0); // el 31 en un mes de 30 días
    return date.toISOString().slice(0, 10);
}

/** Los pasos de un piloto, en orden. */
export const PILOT_STEPS = [
    ['kickoff', 'Reunión de inicio con quien dirige', 'Kickoff call with the director'],
    ['track', 'Ruta de formación elegida', 'Training track chosen'],
    ['invited', 'Equipo invitado', 'Team invited'],
    ['survey', 'Encuesta de inicio respondida', 'Starting survey answered'],
    ['middle', 'Revisión a la mitad del piloto', 'Mid-pilot review'],
    ['final', 'Reunión final y encuesta de cierre', 'Final meeting and closing survey'],
    ['decision', 'Decisión del campamento: seguir o no', 'The camp’s decision: continue or not']
];
const share = (part, total) => (total ? Math.round((part / total) * 100) : null);
/** El uso de una organización, en porcentajes; null si todavía no hay de qué. */
export const usageOf = (row) => ({
    joined: share(row.people, row.people + row.invited), started: share(row.started, row.assigned), finished: share(row.finished, row.assigned),
    startDays: row.start_days === null || row.start_days === undefined ? null : Math.round(row.start_days)
});
const QUIET_DAYS = 14;
/** Casi no se usa: dos semanas después de asignar, menos de la mitad empezó; o dos semanas después de crearla, no hay nada asignado. */
export function lowUse(row, now = new Date()) {
    if (!row.active || (row.ends_at && row.ends_at < now.toISOString())) return false;
    const days = (now - new Date(row.first_assigned ?? row.created_at)) / 864e5;
    return days >= QUIET_DAYS && (!row.first_assigned || (usageOf(row).started ?? 0) < 50);
}

/** Cuántos días antes de que termine su plan se le avisa a quien dirige. */
export const RENEWAL_DAYS = [30, 7];

/**
 * El tablero del negocio, igual en el servidor y en la demostración. Solo suma lo acordado con cada cliente; sin monto anotado, la organización
 * se cuenta aparte. `rows`: el uso de cada organización. `events`: cuándo empezó, pasó del piloto a un plan, renovó o terminó.
 */
export function boardOf(rows, events, now = new Date()) {
    const open = rows.filter((row) => row.active && (!row.ends_at || row.ends_at >= now.toISOString()));
    const isOpen = new Set(open.map((row) => row.id));
    const paying = open.filter((row) => row.plan !== 'pilot');
    const priced = paying.filter((row) => row.monthly_cents);
    const mrr = priced.reduce((sum, row) => sum + row.monthly_cents, 0);
    const who = (kind, plan) => new Set(events.filter((row) => row.kind === kind && (!plan || row.plan === plan)).map((row) => row.organization_id));
    const [pilots, moved, renewed] = [who('started', 'pilot'), who('converted'), who('renewed').size];
    const converted = [...moved].filter((id) => pilots.has(id)).length;
    const lost = rows.filter((row) => row.plan !== 'pilot' && !isOpen.has(row.id)).length;
    const plans = [...new Set(paying.map((row) => row.plan))].map((plan) => paying.filter((row) => row.plan === plan));
    return {
        totals: { active: open.length, paying: paying.length, pilots: open.length - paying.length, unpriced: paying.length - priced.length, mrr, arr: mrr * 12, average: priced.length ? Math.round(mrr / priced.length) : null,
            pilotsDone: pilots.size, converted, conversion: share(converted, pilots.size), renewed, lost, renewal: share(renewed, renewed + lost) },
        plans: plans.map((list) => ({ plan: list[0].plan, organizations: list.length, cents: list.reduce((sum, row) => sum + (row.monthly_cents ?? 0), 0), minutes: list.reduce((sum, row) => sum + row.minutes, 0) })),
        organizations: rows.map((row) => ({ id: row.id, name: row.name, plan: row.plan, open: isOpen.has(row.id), people: row.people, invited: row.invited, assigned: row.assigned, minutes: row.minutes, cents: row.monthly_cents, ...usageOf(row), quiet: lowUse(row, now) }))
    };
}

// En qué se sube un manual del campamento: lo revisan el campus y el servidor.
export const MANUAL_TYPES = ['pdf', 'doc', 'docx'];
