// Demostración: el chat del equipo. Quien dirige y el estudiante de ejemplo comparten los mismos datos: lo que se escribe
// en un campus se ve en el otro. Vive en la memoria de la página. Responde lo mismo que /api/me/organizations/:id/messages.
import { tr } from './ui.js';

const ago = (hours) => new Date(Date.now() - hours * 36e5).toISOString();
const DIRECTOR = 'James Mitchell';
const YOU = 'demo-you';
let made = 0;
const newId = () => `demo-talk-${made += 1}`;
const said = (text) => (Array.isArray(text) ? tr(...text) : text);

const people = [[YOU, ['Estudiante de demostración', 'Demo student'], 'Trail guides'], ['demo-emily', 'Emily Foster', 'Trail guides'], ['demo-ryan', 'Ryan Anderson', 'North cabin'], ['demo-hannah', 'Hannah Reed', 'North cabin'], ['demo-daniel', 'Daniel Parker', 'Trail guides'], ['demo-olivia', 'Olivia Carter', 'Kitchen']];
const line = (director, body, hours) => ({ id: newId(), director, body, at: ago(hours) });
const chats = {
    [YOU]: [line(true, ['¡Hola! Si tienes una duda sobre tus cursos o el campamento, escríbeme por aquí.', 'Hi! If you have a question about your courses or the camp, write to me here.'], 26)],
    'demo-emily': [line(false, ['¿Llevamos botas de hule para la primera caminata?', 'Should we bring rubber boots for the first hike?'], 5)],
    'demo-ryan': [line(false, ['Me falta una clase, la termino mañana.', 'I have one lesson left, I’ll finish it tomorrow.'], 30), line(true, ['Perfecto, gracias por avisar.', 'Perfect, thanks for letting me know.'], 29)]
};
const seen = { director: { 'demo-ryan': ago(28), [YOU]: ago(25) }, you: '' };

const unreadIn = (id, student) => (chats[id] ?? []).filter((row) => row.director === student && row.at > ((student ? seen.you : seen.director[id]) ?? '')).length;
export const demoUnread = (student) => ({
    messages: student ? unreadIn(YOU, true) : people.reduce((sum, [id]) => sum + unreadIn(id, false), 0)
});
const need = (value) => { if (!value?.trim()) throw new Error(tr('Escribe algo antes de enviar.', 'Write something before sending.')); return value.trim(); };

export function demoTalk(method, [, id, what], body, student) {
    if (!id) return { threads: people.map(([key, name, group]) => { const last = chats[key]?.at(-1); return { id: key, name: said(name), group, unread: unreadIn(key, false), last: last ? { body: said(last.body), mine: last.director, at: last.at } : null }; }).sort((a, b) => (b.last?.at ?? '').localeCompare(a.last?.at ?? '')) };
    const key = student ? YOU : id;
    if (what === 'read') { if (student) seen.you = ago(0); else seen.director[key] = ago(0); return {}; }
    if (method === 'POST') { (chats[key] ??= []).push({ id: newId(), director: !student, body: need(body.body), at: ago(0) }); return {}; }
    const name = said(people.find(([one]) => one === key)?.[1] ?? '');
    return { more: false, messages: (chats[key] ?? []).map((row) => ({ ...row, body: said(row.body), mine: row.director !== student, author: row.director ? DIRECTOR : name })) };
}
