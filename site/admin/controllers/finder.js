// Controlador de «Buscar o ir a…» (Ctrl+K): secciones, cursos, «Nuevo…» y búsqueda de personas y pedidos.
import { adminAddress } from '../../js/addresses.js';
import { can } from '../core/state.js';
import { dialog, matchesText } from '../core/ui.js';
import { Courses } from '../models/catalog.js';
import { Posts } from '../models/blog.js';
import { CREATE } from '../core/actions.js';
import { finderBox, finderResults } from '../views/finder.js';
import { tr, inLang } from '../core/language.js';

// `sections`: las del menú que esta cuenta puede abrir.
export function openFinder(sections) {
    if (document.getElementById('adm-dialog').open) return;
    const places = [
        ...sections.map(({ id, label }) => ({ icon: id, label, kind: tr('Sección', 'Section'), href: adminAddress(`#/${id}`) })),
        ...CREATE.filter((item) => can(item.permission)).map((item) => ({ icon: item.create ? 'nuevo' : item.icon, label: item.label, kind: item.create ? tr('Crear', 'Create') : tr('Acción', 'Action'), href: item.href }))
    ];
    const box = dialog(finderBox(), { guard: false });
    const input = box.querySelector('input');
    const list = box.querySelector('#finder-results');
    const draw = () => {
        const text = input.value.trim();
        const found = places.filter((item) => matchesText(`${item.label} ${item.kind} ${item.extra ?? ''}`, text)).slice(0, text ? 8 : places.length);
        if (text && can('users')) found.push({ icon: 'personas', label: tr(`Buscar «${text}» en Personas`, `Search “${text}” in People`), kind: tr('Buscar', 'Search'), href: `#/people?q=${encodeURIComponent(text)}` });
        if (text && can('sales')) found.push({ icon: 'pedidos', label: tr(`Buscar «${text}» en Pedidos`, `Search “${text}” in Orders`), kind: tr('Buscar', 'Search'), href: `#/orders?q=${encodeURIComponent(text)}` });
        list.innerHTML = finderResults(found);
    };
    const links = () => [...list.querySelectorAll('a')];
    input.addEventListener('input', draw);
    // Enter en el campo abre el primer resultado.
    box.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); links()[0]?.click(); });
    // Flechas: del campo a los resultados y entre ellos.
    box.querySelector('form').addEventListener('keydown', (event) => {
        if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        const stops = [input, ...links()];
        stops[(stops.indexOf(document.activeElement) + (event.key === 'ArrowDown' ? 1 : -1) + stops.length) % stops.length].focus();
    });
    // La ventana se cierra también cuando el resultado es la sección que ya está abierta.
    list.addEventListener('click', (event) => { if (event.target.closest('a')) box.close(); });
    draw();
    // Los cursos y los artículos llegan después; si fallan, el buscador sirve igual para lo demás.
    const add = (permission, load, place) => {
        if (can(permission)) load().then((rows) => { places.push(...rows.map(place)); if (input.isConnected) draw(); }).catch(() => {});
    };
    add('catalog', Courses.all, (course) => ({ icon: 'cursos', label: inLang(course), extra: `${course.title_es} ${course.title_en ?? ''} ${course.id}`, kind: tr('Curso', 'Course'), href: `#/courses/${encodeURIComponent(course.id)}` }));
    add('blog', Posts.all, (post) => ({ icon: 'blog', label: inLang(post), extra: `${post.title_es} ${post.title_en ?? ''} ${post.id}`, kind: tr('Artículo', 'Post'), href: `#/blog?edit=${encodeURIComponent(post.id)}` }));
}
