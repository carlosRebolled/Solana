// Chat, Notificaciones, Mensajes y Correos con el panel en inglés, que es el idioma principal (sin es.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audienceText, noticeForm, noticePage, noticePreview, noticesPage } from '../../site/admin/views/notifications.js';
import { chatReplyForm, messagesPage, replySubject } from '../../site/admin/views/messages.js';
import { mailForm, mailsPage } from '../../site/admin/views/mails.js';
import * as chat from '../../site/admin/views/chat.js';

const plain = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const SPANISH = /[áéíóúñ¿¡«»]|\b(el|los|las|una|del|que|para|con|por|sin|curso|clase|persona|mensaje|correo)\b/i;
const blank = { audience: 'all', course: '', email: '', kind: 'notice', title_es: '', body_es: '', title_en: '', body_en: '', event_on: '', event_time: '', link: 'none' };
const notice = (extra = {}) => ({ id: 'n1', kind: 'notice', audience: 'course', course_title: 'Aves', course_title_en: 'Birds', title_es: 'Sesión en vivo', title_en: 'Live session', body_es: 'Únete', body_en: 'Join us', link: null, event_on: null, created_at: '2026-12-01T15:00:00.000Z', withdrawn_at: null, author: 'Ana', people: 23, reads: 4, mine: false, ...extra });
const now = new Date(2026, 11, 23, 15);
const at = (day, hour) => new Date(2026, 11, day, hour).toISOString();

test('nueva notificación: el inglés va primero y es obligatorio; el español es opcional', () => {
    const html = noticeForm({ data: blank, courses: [{ id: 'aves', title_es: 'Aves', title_en: 'Birds' }] });
    const order = ['title_en', 'body_en', 'title_es', 'body_es'].map((name) => html.indexOf(`name="${name}"`));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    const tag = (name) => html.match(new RegExp(`<[^>]*name="${name}"[^>]*>`))[0];
    assert.deepEqual(['title_en', 'body_en', 'title_es', 'body_es'].map((name) => /required/.test(tag(name))), [true, true, false, false]);
    assert.match(html, /data-lang="en" aria-pressed="true"[\s\S]*data-lang="es" aria-pressed="false"/);
    assert.match(html, /<details class="adm-optional wide"><summary>Also in Spanish/);
    assert.match(noticeForm({ data: { ...blank, title_es: 'Hola' }, courses: [] }), /wide" open><summary>Also in Spanish/);
    assert.match(html, />Birds</);
    assert.doesNotMatch(plain(html), SPANISH);
});

test('vista previa: empieza en inglés y lo que falta en un idioma se lee en el otro', () => {
    assert.match(noticePage({ notification: notice() }), /<div class="adm-notice" lang="en">[\s\S]*Live session/);
    assert.match(noticePreview({ ...blank, title_en: 'Hello', body_en: 'Text' }, 'es'), /lang="en"[\s\S]*Hello[\s\S]*Text[\s\S]*Equipo Solara/);
    assert.match(noticePreview({ ...blank, title_es: 'Hola', body_es: 'Texto' }, 'en'), /lang="es"[\s\S]*Hola[\s\S]*Solara team/);
    assert.match(noticePreview(notice(), 'es', '2026-12-01T15:00:00.000Z'), /1 dic 2026/);
});

test('notificaciones y su lista en inglés, con el título del curso en inglés', () => {
    assert.equal(audienceText(notice()), 'Students in “Birds”');
    assert.equal(audienceText(notice({ course_title_en: undefined })), 'Students in “Aves”');
    const html = noticesPage({ data: { notifications: [notice(), notice({ id: 'n2', audience: 'user', person: 'Bea', reads: 0, people: 1 })], total: 2, page: 1, pageSize: 50 }, filters: { ver: '', q: '', para: '', estado: '' }, isAdmin: true });
    assert.match(plain(html), /Live session Join us .*4 of 23 .*Not read yet/);
    assert.doesNotMatch(plain(html), SPANISH);
    assert.match(plain(noticePage({ notification: notice({ people: 1, reads: 0 }) })), /0 of 1 person /);
});

test('chat: horas y días en inglés, sin plurales mal hechos', () => {
    assert.deepEqual([chat.shortTime(at(23, 9), now).replace(/\s/g, ' '), chat.shortTime(at(22, 9), now), chat.shortTime(at(20, 9), now), chat.shortTime(at(3, 9), now)], ['9:00 AM', 'Yesterday', 'Sunday', 'Dec 3']);
    assert.deepEqual([chat.dayTitle(at(23, 9), now), chat.dayTitle(at(22, 9), now), chat.dayTitle(at(3, 9), now)], ['Today', 'Yesterday', 'Thursday, December 3, 2026']);
    assert.deepEqual([1990, 1999, 2001].map(chat.counterText), ['10 characters left', '1 character left', '1 character over the limit']);
    const lesson = { type: 'lesson', id: 'aves', title: 'Aves', title_en: 'Birds', lesson: 2, lessonTitle: 'Medir', lessonTitleEn: 'Measuring' };
    assert.match(plain(chat.chatMessages({ messages: [{ id: 1, fromTeam: false, body: 'Hi', at: at(23, 9), author: 'Ana', context: lesson }], name: 'Ana', now })), /About the lesson: Birds · Lesson 2: Measuring/);
});

test('respuestas guardadas: el inglés va primero, y {name} vale igual que {nombre}', () => {
    assert.match(chat.templateForm(), /<option value="en" selected>English<\/option><option value="es" >Spanish/);
    assert.match(chat.templateForm({ id: 'a', title: 't', body: 'b', language: 'es' }), /<option value="es" selected>/);
    assert.equal(chat.fillTemplate('Hi {name}. {nombre}', 'Ana Mora'), 'Hi Ana. Ana');
    const menu = plain(chat.savedMenu([{ id: 'a', title: 'Greeting', body: 'x', language: 'en' }, { id: 'b', title: 'Saludo', body: 'y', language: 'es' }]));
    assert.match(menu, /Greeting x Saludo Spanish y/, 'solo dice el idioma la que no está en el del panel');
});

test('mensajes y correos en inglés; el idioma de quien escribió decide el asunto', () => {
    const item = { id: 'f1', kind: 'pregunta', topic: 'datos personales', message: 'Hello', name: 'Laura', email: 'l@x.cr', status: 'new', created_at: '2026-12-01T15:00:00.000Z', reach: 'guest', language: 'es' };
    const page = (extra) => messagesPage({ data: { feedback: [{ ...item, ...extra }], total: 1, page: 1, pageSize: 50, counts: {} }, filters: { estado: '' }, exportUrl: '/x', canChat: true });
    assert.match(plain(page()), /about their personal data .*uses the site in Spanish/);
    assert.doesNotMatch(plain(page({ language: 'en' })), /uses the site in/);
    assert.doesNotMatch(plain(page()), SPANISH);
    assert.deepEqual([replySubject({ language: 'en' }), replySubject(item)], ['Re: your message to Solara Field School', 'Re: tu mensaje a Solara Field School']);
    const status = { configured: true, from: 'info@x.y' };
    const others = [chatReplyForm({ ...item, name: '' }), mailForm({ quote: 'Hi', from: 'info@x.y' }), mailsPage({ data: { mails: [], total: 0, page: 1, pageSize: 50, status } })].map(plain).join(' ');
    assert.doesNotMatch(others, SPANISH);
});
