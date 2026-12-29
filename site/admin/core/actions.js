import { tr } from './language.js';

// Accesos para crear algo desde el inicio o desde «Buscar o ir a…». Con «?new=1» la sección abre su
// formulario al entrar (ver route en app.js). Cada uno lleva el ícono de su sección; los que crean algo dicen `create`.
export const CREATE = [
    { label: tr('Abrir el chat', 'Open the chat'), permission: 'chat', href: '#/chat', icon: 'chat' },
    { label: tr('Enviar notificación', 'Send a notification'), permission: 'notify', href: '#/notifications?new=1', icon: 'notificaciones' },
    { label: tr('Nuevo pendiente', 'New to-do'), permission: 'team', href: '#/tasks?new=1', icon: 'tareas', create: true },
    { label: tr('Nuevo curso', 'New course'), permission: 'catalog', href: '#/courses?new=1', icon: 'cursos', create: true },
    { label: tr('Nuevo artículo', 'New post'), permission: 'blog', href: '#/blog?new=1', icon: 'blog', create: true },
    { label: tr('Nuevo cupón', 'New coupon'), permission: 'sales', href: '#/coupons?new=1', icon: 'cupones', create: true },
    { label: tr('Nuevo convenio', 'New agreement'), permission: 'sales', href: '#/agreements?new=1', icon: 'convenios', create: true },
    { label: tr('Escribir correo', 'Write an email'), permission: 'mail', href: '#/emails?new=1', icon: 'correos', create: true },
    { label: tr('Nueva cuenta', 'New account'), permission: 'users', href: '#/people?new=1', icon: 'cuenta', create: true },
    { label: tr('Nuevo colaborador', 'New collaborator'), permission: 'users', href: '#/people?new=1&role=editor', icon: 'colaborador', create: true },
    { label: tr('Cambiar el horario de llamadas', 'Change call hours'), permission: 'calls', href: '#/calls?view=hours', icon: 'llamadas' }
];
