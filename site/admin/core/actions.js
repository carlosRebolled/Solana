import { tr } from './language.js';

// Accesos para crear algo desde el inicio o desde «Buscar o ir a…». Con «?nuevo=1» la sección abre su
// formulario al entrar (ver route en app.js).
export const CREATE = [
    { label: tr('Abrir el chat', 'Open the chat'), permission: 'chat', href: '#/chat', icon: 'chat' },
    { label: tr('Enviar notificación', 'Send a notification'), permission: 'notify', href: '#/notificaciones?nuevo=1', icon: 'notificaciones' },
    { label: tr('Nuevo curso', 'New course'), permission: 'catalog', href: '#/cursos?nuevo=1' },
    { label: tr('Nuevo artículo', 'New post'), permission: 'blog', href: '#/blog?nuevo=1' },
    { label: tr('Nuevo cupón', 'New coupon'), permission: 'sales', href: '#/cupones?nuevo=1' },
    { label: tr('Nuevo convenio', 'New agreement'), permission: 'sales', href: '#/convenios?nuevo=1' },
    { label: tr('Escribir correo', 'Write an email'), permission: 'mail', href: '#/correos?nuevo=1' },
    { label: tr('Nueva cuenta', 'New account'), permission: 'users', href: '#/personas?nuevo=1' },
    { label: tr('Nuevo colaborador', 'New collaborator'), permission: 'users', href: '#/personas?nuevo=1&rol=editor' }
];
