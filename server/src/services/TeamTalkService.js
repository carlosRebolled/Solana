// Lo que un equipo se dice: el chat de cada persona con quienes dirigen y la lluvia de ideas, donde quien dirige publica y todo el equipo comenta.
import { conflict, notFound } from '../lib/http.js';
import { newId } from '../lib/crypto.js';
import { takeAttempt } from '../lib/auth.js';
import { Organization } from '../models/Organization.js';
import { OrganizationIdea } from '../models/OrganizationIdea.js';
import { OrganizationMessage } from '../models/OrganizationMessage.js';
import { notice } from './NotificationService.js';
import { send } from './TeamLifeService.js';
import * as say from '../views/notifications.js';

const PAGE = 60; // mensajes por tanda
const IDEAS = 60; // por organización
const COMMENTS = 300; // por idea
const PACE = 120; // mensajes y comentarios de una persona en 15 minutos
const IDEAS_PLACE = 'ideas';
const now = () => new Date().toISOString();
const pace = (env, user) => takeAttempt(env, { [`team_talk:${user}`]: PACE });
const isDirector = (member) => member.role === 'director';

/** Lo que no ha leído, para el número del menú. */
export async function unreadOf(env, id, member) {
    const [messages, since] = await Promise.all([OrganizationMessage.unread(env.DB, id, member.user_id, isDirector(member)), OrganizationMessage.readAt(env.DB, id, member.user_id, IDEAS_PLACE)]);
    return { messages, ideas: await OrganizationIdea.unread(env.DB, id, member.user_id, since || member.joined_at) };
}

// ---------- Chat ----------

// De quién es la conversación. Una persona del equipo solo abre la suya; quien dirige, la de cualquiera de su equipo de hoy.
async function threadOf(env, id, member, asked) {
    if (!isDirector(member)) {
        if (asked !== 'me' && asked !== member.user_id) throw notFound('Esa conversación no está disponible.');
        return member.user_id;
    }
    const person = await Organization.member(env.DB, id, asked);
    if (!person || person.left_at || person.waiting || person.role !== 'staff') throw notFound('Esa conversación no está disponible.');
    return person.user_id;
}
export async function threads(env, id, member) {
    return (await OrganizationMessage.threads(env.DB, id, member.user_id)).map((row) => ({
        id: row.user_id, name: row.full_name, group: row.team_group, unread: row.unread, last: row.created_at ? { body: row.body, mine: Boolean(row.from_director), at: row.created_at } : null
    }));
}
export async function messages(env, id, member, asked, before) {
    const rows = await OrganizationMessage.list(env.DB, id, await threadOf(env, id, member, asked), { before, limit: PAGE + 1 });
    return { more: rows.length > PAGE, messages: rows.slice(0, PAGE).reverse().map((row) => ({ id: row.id, body: row.body, at: row.created_at, director: Boolean(row.from_director), mine: row.author_id === member.user_id, author: row.author })) };
}
export async function write(env, { organization, member, by, asked, body }) {
    const person = await threadOf(env, organization.id, member, asked);
    await pace(env, by.id);
    const [id, at, fromDirector] = [newId(), now(), isDirector(member)];
    // A quien dirige le contesta otra persona que dirige: la conversación sigue siendo una sola.
    const readers = fromDirector ? [person] : (await Organization.members(env.DB, organization.id)).filter(isDirector).map((row) => row.user_id);
    const seen = await Promise.all(readers.map((reader) => OrganizationMessage.readAt(env.DB, organization.id, reader, person)));
    await env.DB.batch([
        OrganizationMessage.createStatement(env.DB, { id, organizationId: organization.id, person, author: by.id, fromDirector, body, at }),
        OrganizationMessage.readStatement(env.DB, { organizationId: organization.id, reader: by.id, place: person, at })
    ]);
    // Un solo aviso hasta que la otra persona entre a leer, aunque se escriban varios mensajes seguidos.
    await send(env, readers.map((reader, index) => ({ reader, since: seen[index] })), ({ reader, since }) => notice(env, {
        key: `team_message:${organization.id}:${person}:${reader}:${since}`, user: reader, at, ...say.teamMessage({ id: organization.id, name: by.full_name, person: fromDirector ? null : person, body })
    }));
    return { id };
}
export async function read(env, id, member, asked) {
    await OrganizationMessage.readStatement(env.DB, { organizationId: id, reader: member.user_id, place: await threadOf(env, id, member, asked), at: now() }).run();
}

// ---------- Lluvia de ideas ----------

const GONE = 'Esa idea ya no está.';
const ideaView = (row) => ({ id: row.id, title: row.title, body: row.body, author: row.author, at: row.created_at, edited: Boolean(row.updated_at), closed: Boolean(row.closed), comments: row.comments });
async function ideaOf(env, id, idea) {
    const row = await OrganizationIdea.find(env.DB, id, idea);
    if (!row) throw notFound(GONE);
    return row;
}
// Al abrir la lista quedan vistas todas.
export async function ideas(env, id, member) {
    const rows = await OrganizationIdea.all(env.DB, id);
    await OrganizationMessage.readStatement(env.DB, { organizationId: id, reader: member.user_id, place: IDEAS_PLACE, at: now() }).run();
    return rows.map(ideaView);
}
export async function idea(env, id, member, ideaId) {
    const row = await ideaOf(env, id, ideaId);
    return { ...ideaView(row), comments: (await OrganizationIdea.comments(env.DB, ideaId)).map((entry) => ({ id: entry.id, body: entry.body, author: entry.author, director: entry.role === 'director', mine: entry.author_id === member.user_id, at: entry.created_at, edited: Boolean(entry.updated_at) })) };
}
export async function createIdea(env, { organization, by, title, body }) {
    const [id, at] = [newId(), now()];
    if (!(await OrganizationIdea.create(env.DB, { id, organizationId: organization.id, title, body, by: by.id, at }, IDEAS))) throw conflict(`Ya hay ${IDEAS} ideas publicadas. Borra las que ya no sirvan.`);
    const people = (await Organization.members(env.DB, organization.id)).filter((row) => row.user_id !== by.id && !row.waiting).map((row) => row.user_id);
    await send(env, people, (user) => notice(env, { key: `team_idea:${id}:${user}`, user, at, ...say.teamIdea({ id: organization.id, name: by.full_name, idea: id, title }) }));
    return { id };
}
export async function updateIdea(env, id, ideaId, values) {
    if (!(await OrganizationIdea.update(env.DB, id, ideaId, values, now()))) throw notFound(GONE);
}
export async function deleteIdea(env, id, ideaId) {
    if (!(await OrganizationIdea.delete(env.DB, id, ideaId))) throw notFound(GONE);
}
export async function comment(env, { organization, by, idea: ideaId, body }) {
    const row = await ideaOf(env, organization.id, ideaId);
    if (row.closed) throw conflict('Esta idea ya está cerrada: no recibe más comentarios.');
    await pace(env, by.id);
    const [id, at] = [newId(), now()];
    if (!(await OrganizationIdea.comment(env.DB, { id, idea: ideaId, author: by.id, body, at }, COMMENTS))) throw conflict('Esta idea ya no recibe más comentarios.');
    // A quien la publicó, un aviso al día por idea, no uno por comentario.
    if (row.created_by && row.created_by !== by.id) {
        const author = await Organization.member(env.DB, organization.id, row.created_by);
        if (author && !author.left_at) await env.DB.batch(notice(env, { key: `team_comment:${ideaId}:${row.created_by}:${at.slice(0, 10)}`, user: row.created_by, at, ...say.teamComment({ id: organization.id, name: by.full_name, idea: ideaId, title: row.title, body }) }));
    }
    return { id };
}
const NOT_YOURS = 'Ese comentario ya no se puede cambiar.';
export async function editComment(env, id, member, ideaId, commentId, body) {
    await ideaOf(env, id, ideaId);
    if (!(await OrganizationIdea.editComment(env.DB, ideaId, commentId, member.user_id, body, now()))) throw notFound(NOT_YOURS);
}
export async function deleteComment(env, id, member, ideaId, commentId) {
    await ideaOf(env, id, ideaId);
    if (!(await OrganizationIdea.deleteComment(env.DB, ideaId, commentId, isDirector(member) ? null : member.user_id))) throw notFound(NOT_YOURS);
}
