// Chat del campus: qué puede preguntar cada persona, cómo llega cada mensaje y cuándo queda un aviso en su bandeja.
import { badRequest, conflict, forbidden, notFound } from '../lib/http.js';
import { takeAttempt, undoAttempt } from '../lib/auth.js';
import { abilities, isStaff } from '../policies/StaffPolicy.js';
import { newId } from '../lib/crypto.js';
import { ChatFile } from '../models/ChatFile.js';
import { SubmissionFile } from '../models/SubmissionFile.js';
import { Chat, ONLINE_MS, TYPING_MS, isRecent } from '../models/Chat.js';
import { Course, VISIBLE_STATUSES } from '../models/Course.js';
import { Enrollment } from '../models/Enrollment.js';
import { Feedback } from '../models/Feedback.js';
import { Lesson } from '../models/Lesson.js';
import { Notification } from '../models/Notification.js';
import { Order } from '../models/Order.js';
import { User } from '../models/User.js';
import { feedbackPerson, notice } from './NotificationService.js';
import { deskOf, setsAside } from './TeamService.js';
import { TeamHandoff } from '../models/TeamHandoff.js';
import { HISTORY_SIZE, SYNC_SIZE, parseContext } from '../requests/chat.js';
import * as say from '../views/notifications.js';
import { ADVISORS, advisorFor } from '../../../site/js/chat-host.js';

const MESSAGES_PER_WINDOW = 60; // cada 15 minutos (ver takeAttempt)
const noticeKey = (chatId) => `chat:${chatId}`;

// Qué asesor le toca a quien dirige una organización; null para los estudiantes, que siempre ven el mismo nombre.
async function advisorOf(env, userId) {
    const visits = await Chat.visits(env.DB, userId);
    return visits && advisorFor(visits);
}

// ---------- Lo que se muestra ----------

// Convierte los mensajes guardados en lo que ve cada lado. El tema se resuelve aquí: si ya no existe, no se muestra.
// `side`: 'student' no recibe quién del equipo respondió. `language`: en qué idioma van los nombres de cursos y clases.
async function present(env, rows, side, language = 'en') {
    const parsed = new Map([...new Set(rows.map((row) => row.context).filter(Boolean))].map((code) => [code, parseContext(code)]));
    const themes = [...parsed.values()].filter(Boolean);
    const of = (...types) => themes.filter((item) => types.includes(item.type));
    const names = themes.length ? await Chat.names(env.DB, {
        courses: of('course', 'lesson').map((item) => item.id), lessons: of('lesson').map((item) => [item.id, item.lesson]), feedback: of('feedback').map((item) => item.id)
    }) : null;
    const title = (row) => (language === 'en' ? row?.title_en || row?.title_es : row?.title_es) ?? null;
    const theme = (code) => {
        const item = parsed.get(code);
        if (!item) return null;
        if (item.type === 'order') return { ...item, title: item.id };
        if (item.type === 'feedback') { const found = names.feedback.find((row) => row.id === item.id); return found ? { ...item, title: found.message } : null; }
        const course = names.courses.find((row) => row.id === item.id);
        if (!course) return null;
        return { ...item, title: title(course), ...(item.lesson ? { lessonTitle: title(names.lessons.find((row) => row.course_id === item.id && row.position === item.lesson)) } : {}) };
    };
    return rows.map((row) => ({
        id: row.id, fromTeam: Boolean(row.from_team), body: row.body, context: theme(row.context), at: row.created_at, ...(row.advisor ? { advisor: row.advisor } : {}), ...(row.file_id ? { file: { id: row.file_id, name: row.file_name, size: row.file_size } } : {}),
        // El propio lado reconoce sus envíos: así no dibuja dos veces uno que llega antes que su respuesta.
        ...(Boolean(row.from_team) === (side === 'team') ? { clientId: row.client_id } : {}),
        ...(side === 'team' ? { author: row.author ?? null } : {})
    }));
}

// Fila del panel. El correo y la cuenta, solo con el permiso de personas.
export const chatRow = (staff, row) => ({
    id: row.id, name: row.name, status: row.status, assignedTo: row.assigned_to ? { id: row.assigned_to, name: row.assigned_name } : null,
    lastBody: row.last_body ?? '', lastFromTeam: Boolean(row.last_from_team), lastAt: row.last_at, unread: row.unread, waiting: Boolean(row.waiting) && !(row.escalated_at && setsAside(staff)),
    escalatedAt: row.escalated_at, notes: row.notes,
    online: isRecent(row.student_seen_at, ONLINE_MS), active: row.account_status === 'active',
    ...(abilities.users(staff) ? { userId: row.user_id, email: row.email } : {})
});

export async function findChat(env, id) {
    const row = await Chat.find(env.DB, id);
    if (!row) throw notFound('Conversación no encontrada.');
    return row;
}

// ---------- Estudiante ----------

// Solo se pregunta por lo propio: un curso que se ve en el campus o que ya tiene, una clase de ese curso, un pedido suyo o
// un mensaje que envió con su cuenta.
async function ensureOwnContext(env, user, code) {
    const item = parseContext(code);
    if (!item) return;
    const own = {
        course: async () => VISIBLE_STATUSES.includes((await Course.find(env.DB, item.id))?.status) || Enrollment.exists(env.DB, user.id, item.id),
        lesson: async () => (await Lesson.findByPosition(env.DB, item.id, item.lesson))?.status === 'published' && own.course(),
        order: async () => (await Order.find(env.DB, item.id))?.user_id === user.id,
        feedback: async () => (await Feedback.find(env.DB, item.id))?.user_id === user.id
    };
    if (!(await own[item.type]())) throw badRequest('No encontramos en tu campus lo que elegiste para preguntar. Quítalo e inténtalo de nuevo.', { field: 'context' });
}

export async function studentChat(env, user, { before, language }) {
    if (isStaff(user)) return { staff: true };
    if (!before) await Chat.visit(env.DB, user.id);
    const [chat, online, advisor] = await Promise.all([Chat.forUser(env.DB, user.id), Chat.teamOnline(env.DB), advisorOf(env, user.id)]);
    const turn = advisor ? { advisor } : {};
    if (!chat) return { chat: null, messages: [], more: false, online, teamReadId: 0, unread: 0, ...turn };
    const [history, unread] = await Promise.all([page(env, chat.id, before, 'student', language), Chat.unread(env.DB, chat, 'student')]);
    return { chat: { status: chat.status }, ...history, online, teamReadId: chat.team_read_id, unread, ...turn };
}

// Una página de la conversación, de vieja a nueva, y si hay más atrás.
async function page(env, chatId, before, side, language) {
    const rows = await Chat.messagesBefore(env.DB, chatId, { before, limit: HISTORY_SIZE + 1 });
    return { messages: await present(env, rows.slice(-HISTORY_SIZE), side, language), more: rows.length > HISTORY_SIZE };
}

// Sube el archivo y devuelve las sentencias que lo unen a su mensaje. La clave queda anotada antes de subir: si algo se corta, la tarea
// diaria borra lo que haya quedado (ver sweepFiles).
async function keepChatFile(env, chat, file, clientId, fromTeam) {
    const key = `chat/${chat.id}/${newId()}.${file.ext}`;
    await SubmissionFile.hold(env.DB, key, new Date(Date.now() + 36e5).toISOString());
    await env.FILES.put(key, file.bytes, { httpMetadata: { contentType: file.type } });
    return [ChatFile.createStatement(env.DB, { id: newId(), chatId: chat.id, clientId, fromTeam, name: file.name, type: file.type, size: file.size, key, at: new Date().toISOString() }), ChatFile.keepStatement(env.DB, key)];
}

// Lo descargan la persona de esa conversación y el equipo. Para los demás no existe.
export async function findChatFile(env, user, id) {
    const file = await ChatFile.find(env.DB, id);
    if (file && (file.user_id === user.id || abilities.chat(user))) return file;
    throw notFound('Archivo no encontrado.');
}

// Devuelve { message, online, repeated }.
// `file`: el archivo que se manda (el mensaje es su nombre); viene de workFileRequest.
export async function sendAsStudent(env, user, { body, context, clientId, file = null }, language) {
    if (isStaff(user)) throw forbidden('Tu cuenta es del equipo: responde desde el panel.');
    const result = async (row, repeated) => ({ message: (await present(env, [row], 'student', language))[0], online: await Chat.teamOnline(env.DB), repeated });
    const find = () => Chat.findByClientId(env.DB, user.id, clientId, false);
    const before = await find();
    if (before) return result(before, true);
    const attempt = { [`chat:${user.id}`]: MESSAGES_PER_WINDOW };
    await takeAttempt(env, attempt);
    await ensureOwnContext(env, user, context);
    await Chat.openStatement(env.DB, user.id).run();
    const stored = file && await keepChatFile(env, await Chat.forUser(env.DB, user.id), file, clientId, false);
    const [saved] = await env.DB.batch([...Chat.messageStatements(env.DB, { userId: user.id, fromTeam: false, authorId: user.id, body, context, clientId }), ...(stored ?? [])]);
    // Dos envíos iguales a la vez: el segundo no guardó nada.
    if (!saved.meta.changes) await undoAttempt(env, attempt);
    const row = await find();
    if (!row) throw badRequest('Vuelve a cargar la página e inténtalo de nuevo.', { field: 'clientId' });
    return result(row, !saved.meta.changes);
}

// Hasta dónde vio este lado: lo último que lleva esta misma respuesta, no lo último que exista.
const seenUpTo = (after, messages) => messages.at(-1)?.id ?? after;

export async function syncStudent(env, user, { after, read, typing }, language) {
    if (isStaff(user)) return { staff: true };
    const [found, online] = await Promise.all([Chat.forUser(env.DB, user.id), Chat.teamOnline(env.DB)]);
    if (!found) return { messages: [], teamReadId: 0, teamTyping: false, online, status: null, unread: 0 };
    const rows = await Chat.messagesAfter(env.DB, found.id, { after, limit: SYNC_SIZE });
    const upTo = Math.min(seenUpTo(after, rows), Math.max(found.last_message_id, rows.at(-1)?.id ?? 0));
    const advances = read && upTo > found.student_read_id;
    const statements = [
        Chat.seenStatement(env.DB, found.id), Chat.stillHereStatement(env.DB, user.id),
        ...(typing ? [Chat.typingStatement(env.DB, found.id, 'student')] : []),
        // Ya vio el chat: el aviso de la bandeja que se lo decía queda leído.
        ...(advances ? [Chat.readStatement(env.DB, found.id, 'student', upTo), Notification.readByKeyStatement(env.DB, user.id, noticeKey(found.id))] : [])
    ];
    await env.DB.batch(statements);
    const [messages, unread, inbox] = await Promise.all([
        present(env, rows, 'student', language), Chat.unread(env.DB, { ...found, student_read_id: advances ? upTo : found.student_read_id }, 'student'), advances ? Notification.unread(env.DB, user.id) : null
    ]);
    return {
        messages, teamReadId: found.team_read_id, teamTyping: isRecent(found.team_typing_at, TYPING_MS), online, status: found.status, unread,
        ...(advances ? { notifications: { unread: inbox } } : {})
    };
}

// ---------- Equipo ----------

export async function teamChat(env, staff, id, { before, language }) {
    const row = await findChat(env, id);
    const [history, courses, desk, advisor] = await Promise.all([page(env, id, before, 'team', language), Chat.coursesOf(env.DB, row.user_id), deskOf(env, staff, 'chat', id), advisorOf(env, row.user_id)]);
    return {
        chat: chatRow(staff, row), ...history, studentReadId: row.student_read_id, desk,
        student: { name: row.name, since: row.since, active: row.account_status === 'active', courses, ...(advisor ? { advisor: ADVISORS[advisor].name } : {}), ...(abilities.users(staff) ? { id: row.user_id, email: row.email } : {}) }
    };
}

// Guarda un mensaje del equipo. Siempre queda un aviso en la bandeja de la persona: uno por conversación, que se renueva con
// cada respuesta; si tiene el chat a la vista, su siguiente sync lo marca leído. `after`: otras sentencias para el mismo lote.
async function sendAsTeam(env, staff, { userId, chat = null, body, context = '', clientId, file = null }, after = []) {
    const find = () => Chat.findByClientId(env.DB, userId, clientId, true);
    const before = await find();
    if (before) return { row: before, repeated: true };
    if (!chat) await Chat.openStatement(env.DB, userId).run();
    const current = chat ?? await Chat.forUser(env.DB, userId);
    const advisor = await advisorOf(env, userId);
    const key = noticeKey(current.id);
    const stored = file ? await keepChatFile(env, current, file, clientId, true) : [];
    const [saved] = await env.DB.batch([
        ...Chat.messageStatements(env.DB, { userId, fromTeam: true, authorId: staff.id, body, context, clientId, advisor }), ...stored,
        Notification.forgetStatement(env.DB, key), ...notice(env, { key, user: userId, ...say.chat(body, ADVISORS[advisor]) }),
        ...after
    ]);
    const row = await find();
    if (!row) throw conflict('Vuelve a cargar la página e inténtalo de nuevo.');
    return { row, repeated: !saved.meta.changes };
}

export async function replyInChat(env, staff, id, data, language) {
    const chat = await findChat(env, id);
    if (chat.account_status !== 'active') throw conflict('Esta cuenta está desactivada: la persona no vería tu respuesta.');
    if (isStaff({ role: chat.account_role })) throw conflict('Esta persona es del equipo: no tiene chat en el campus.');
    const { row, repeated } = await sendAsTeam(env, staff, { ...data, userId: chat.user_id, chat, context: '' });
    return { message: (await present(env, [row], 'team', language))[0], repeated };
}

// Responde un mensaje del formulario dentro del chat de quien lo escribió (ver feedbackPerson).
export async function replyToFeedback(env, staff, id, { body, clientId, done }, language) {
    const person = await feedbackPerson(env, id);
    if (isStaff(person)) throw conflict('Quien escribió es del equipo: no tiene chat en el campus.');
    const { row, repeated } = await sendAsTeam(env, staff, { userId: person.id, body, clientId, context: `feedback:${id}` }, done ? Feedback.resolveStatements(env.DB, id, staff.id) : []);
    return { chat: row.chat_id, message: (await present(env, [row], 'team', language))[0], repeated };
}

export async function syncTeam(env, staff, id, { after, read, typing }, language) {
    const found = await findChat(env, id);
    const rows = await Chat.messagesAfter(env.DB, id, { after, limit: SYNC_SIZE });
    const upTo = seenUpTo(after, rows);
    const statements = [
        ...(read && upTo > found.team_read_id ? [Chat.readStatement(env.DB, id, 'team', upTo)] : []),
        ...(typing ? [Chat.typingStatement(env.DB, id, 'team')] : [])
    ];
    if (statements.length) await env.DB.batch(statements);
    const [messages, row] = await Promise.all([present(env, rows, 'team', language), statements.length ? findChat(env, id) : found]);
    return { messages, studentReadId: row.student_read_id, studentTyping: isRecent(row.student_typing_at, TYPING_MS), studentOnline: isRecent(row.student_seen_at, ONLINE_MS), chat: chatRow(staff, row) };
}

// Abre (o encuentra) la conversación con una persona, desde su ficha.
export async function openChatWith(env, userId) {
    const person = await User.find(env.DB, userId);
    if (!person) throw notFound('Persona no encontrada.');
    if (isStaff(person)) throw conflict('Esta persona es del equipo: no tiene chat en el campus.');
    if (person.status !== 'active') throw conflict('Esta cuenta está desactivada: la persona no vería tu mensaje.');
    const created = await Chat.openStatement(env.DB, userId).run();
    return { id: (await Chat.forUser(env.DB, userId)).id, created: created.meta.changes > 0 };
}

// Cierra o reabre, y atiende o suelta. Devuelve lo que de verdad cambió, con el nombre que usa el registro.
export async function changeChat(env, staff, id, { status, assigned }) {
    const chat = await findChat(env, id);
    const done = [];
    if (status !== undefined && await Chat.setStatus(env.DB, id, status)) done.push(status === 'closed' ? 'closed' : 'reopened');
    // Cerrada ya no espera a la administración: quien la pasó lo ve en su inicio.
    if (done.includes('closed') && chat.escalated_at) await env.DB.batch(TeamHandoff.settleStatements(env.DB, 'chat', id, { userId: staff.id }));
    if (assigned !== undefined && await Chat.assign(env.DB, id, assigned ? staff.id : null)) done.push(assigned ? 'assigned' : 'released');
    return { done, name: chat.name, chat: chatRow(staff, await findChat(env, id)) };
}
