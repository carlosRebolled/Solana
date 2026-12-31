// Demostración: el chat del equipo y la lluvia de ideas. Quien dirige y el estudiante de ejemplo comparten los mismos datos: lo que se escribe
// en un campus se ve en el otro. Vive en la memoria de la página. Responde lo mismo que /api/me/organizations/:id/messages e /ideas.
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
const ideas = [{
    id: 'demo-idea', title: ['¿Qué hacemos los días de lluvia?', 'What do we do on rainy days?'], body: ['Busquemos actividades bajo techo para grupos de 10. ¿Qué les ha funcionado?', 'Let’s find indoor activities for groups of 10. What has worked for you?'], at: ago(48), edited: false, closed: false,
    comments: [{ id: 'demo-c1', who: 'demo-hannah', author: 'Hannah Reed', body: ['Hacer un mapa sonoro desde el corredor: cada quien dibuja lo que oye.', 'A sound map from the porch: everyone draws what they hear.'], at: ago(40), edited: false }, { id: 'demo-c2', who: 'demo-daniel', author: 'Daniel Parker', body: ['Identificar hojas con una caja de muestras secas.', 'Identifying leaves with a box of dried samples.'], at: ago(20), edited: false }]
}];
const seenIdeas = { director: ago(0), you: '' };

const unreadIn = (id, student) => (chats[id] ?? []).filter((row) => row.director === student && row.at > ((student ? seen.you : seen.director[id]) ?? '')).length;
export const demoUnread = (student) => ({
    messages: student ? unreadIn(YOU, true) : people.reduce((sum, [id]) => sum + unreadIn(id, false), 0), ideas: student ? ideas.filter((row) => row.at > seenIdeas.you).length : 0
});
const ideaView = (row) => ({ ...row, title: said(row.title), body: said(row.body), author: DIRECTOR, comments: row.comments.length });
const need = (value) => { if (!value?.trim()) throw new Error(tr('Escribe algo antes de enviar.', 'Write something before sending.')); return value.trim(); };

export function demoTalk(method, [part, id, what, who], body, student) {
    const me = student ? YOU : 'demo-direccion';
    if (part === 'messages') {
        if (!id) return { threads: people.map(([key, name, group]) => { const last = chats[key]?.at(-1); return { id: key, name: said(name), group, unread: unreadIn(key, false), last: last ? { body: said(last.body), mine: last.director, at: last.at } : null }; }).sort((a, b) => (b.last?.at ?? '').localeCompare(a.last?.at ?? '')) };
        const key = student ? YOU : id;
        if (what === 'read') { if (student) seen.you = ago(0); else seen.director[key] = ago(0); return {}; }
        if (method === 'POST') { (chats[key] ??= []).push({ id: newId(), director: !student, body: need(body.body), at: ago(0) }); return {}; }
        const name = said(people.find(([one]) => one === key)?.[1] ?? '');
        return { more: false, messages: (chats[key] ?? []).map((row) => ({ ...row, body: said(row.body), mine: row.director !== student, author: row.director ? DIRECTOR : name })) };
    }
    const idea = ideas.find((row) => row.id === id);
    if (id && !idea) throw new Error(tr('Esa idea ya no está.', 'That idea is no longer there.'));
    if (what === 'comments') {
        const at = idea.comments.findIndex((row) => row.id === who);
        if (method === 'POST') idea.comments.push({ id: newId(), who: me, author: student ? people[0][1] : DIRECTOR, director: !student, body: need(body.body), at: ago(0), edited: false });
        else if (method === 'PUT') Object.assign(idea.comments[at], { body: need(body.body), edited: true });
        else idea.comments.splice(at, 1);
        return {};
    }
    if (method === 'POST') { const row = { id: newId(), title: need(body.title), body: body.body.trim(), at: ago(0), edited: false, closed: false, comments: [] }; ideas.unshift(row); return { id: row.id }; }
    if (method === 'DELETE') { ideas.splice(ideas.indexOf(idea), 1); return {}; }
    if (method === 'PUT') { const changed = need(body.title) !== said(idea.title) || body.body.trim() !== said(idea.body); Object.assign(idea, { closed: body.closed }, changed ? { title: body.title.trim(), body: body.body.trim(), edited: true } : {}); return {}; }
    if (idea) return { idea: { ...ideaView(idea), comments: idea.comments.map((row) => ({ ...row, body: said(row.body), author: said(row.author), director: row.who === 'demo-direccion', mine: row.who === me })) } };
    seenIdeas[student ? 'you' : 'director'] = ago(0);
    return { ideas: ideas.map(ideaView).sort((a, b) => a.closed - b.closed || b.at.localeCompare(a.at)) };
}
