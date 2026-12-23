// ¿Otra persona cambió esto mientras el formulario estaba abierto? Lo usan el servidor y la demostración del panel para lo que
// no lleva la fecha de su último cambio: cupones, convenios, escuelas, rutas y ajustes.
//   before    lo que mostraba el formulario al abrirse (sin esto no se revisa)
//   current   lo guardado ahora
//   next      lo que se va a guardar: si ya es lo guardado no es un choque, la conexión se cortó justo después de guardar
//   keys      qué datos se comparan (todo, si no se dice)
const sorted = (value) => {
    if (Array.isArray(value)) return value.map(sorted);
    if (!value || typeof value !== 'object') return value ?? null;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
};

// Lo que se le dice a quien guarda de segundo.
export const STALE_TEXT = 'Alguien cambió esto mientras lo editabas. Vuelve a abrirlo para ver la versión nueva; lo que escribiste sigue aquí para que lo copies.';

export function changedMeanwhile(before, current, next, keys = null) {
    if (before === undefined) return false;
    const text = (value) => JSON.stringify(sorted(keys ? Object.fromEntries(keys.map((key) => [key, value?.[key]])) : value));
    return text(before) !== text(current) && text(next) !== text(current);
}

// Un mensaje de «Escríbenos»: `item` es lo guardado, `data` lo que se manda (solo lo que cambió) y `before` lo que mostraba la página.
// Devuelve cómo queda, o `clash` si otra persona escribió otra nota: se muestra para juntar las dos.
export function feedbackChange(item, { status = item.status, admin_note = item.admin_note }, before) {
    const [note, next] = [item.admin_note || null, admin_note || null];
    if (before && changedMeanwhile(before.admin_note || null, note, next)) {
        return { clash: note ? `Otra persona guardó esta nota mientras escribías: «${note}». Junta las dos y guarda otra vez.` : 'Otra persona borró esta nota mientras la editabas. Para dejar la tuya, guarda otra vez.' };
    }
    // Guardar una nota no vuelve a abrir un mensaje que otra persona ya resolvió.
    const resolved = before && item.status === 'resolved' && before.status !== 'resolved';
    return { status: resolved ? 'resolved' : status, admin_note: next };
}
