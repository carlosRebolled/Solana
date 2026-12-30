// Instituciones interesadas: sus etapas y lo que se saca de un mensaje de «Organizaciones». Lo usan el servidor y el panel.
export const STAGES = [
    ['new', 'Nueva', 'New'], ['contacted', 'Contactada', 'Contacted'], ['call', 'En llamada', 'On a call'], ['proposal', 'Con propuesta', 'Proposal sent'], ['won', 'Aceptó', 'Won'], ['lost', 'No siguió', 'Lost']
];
export const isOpen = (row) => !['won', 'lost'].includes(row.stage);
/** Tiene el próximo paso vencido, o no tiene ninguno. */
export const needsStep = (row, today) => isOpen(row) && (!row.next_step || !row.next_on || row.next_on < today);

/** Los datos para empezar el seguimiento con un mensaje. */
export function fromMessage({ id, name, email, message }) {
    const line = (label) => (message.match(new RegExp(`^(?:${label}): (.+)$`, 'm'))?.[1] ?? '').trim();
    return { feedback_id: id, name: line('Organización|Organization') || name || email || '', contact: name ?? '', email: email ?? '', people: Number(line('Personas|People').match(/\d+/g)?.at(-1)) || null, note: message.slice(0, 2000) };
}
