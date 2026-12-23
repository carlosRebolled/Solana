// Accesos para crear algo desde el inicio o desde «Buscar o ir a…». Con «?nuevo=1» la sección abre su
// formulario al entrar (ver route en app.js).
export const CREATE = [
    { label: 'Nuevo curso', permission: 'catalog', href: '#/cursos?nuevo=1' },
    { label: 'Nuevo artículo', permission: 'blog', href: '#/blog?nuevo=1' },
    { label: 'Nuevo cupón', permission: 'sales', href: '#/cupones?nuevo=1' },
    { label: 'Nuevo convenio', permission: 'sales', href: '#/convenios?nuevo=1' },
    { label: 'Escribir correo', permission: 'mail', href: '#/correos?nuevo=1' },
    { label: 'Nueva cuenta', permission: 'users', href: '#/personas?nuevo=1' }
];
