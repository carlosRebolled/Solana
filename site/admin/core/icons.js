// Iconos de línea del panel. Son decorativos: siempre van junto a un texto.
const svg = (body) => `<svg class="adm-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

const ICONS = {
    panel: svg('<path d="M4 11.5 12 5l8 6.5V20h-5.5v-5h-5v5H4z"/>'),
    cursos: svg('<rect x="3.5" y="5" width="17" height="14" rx="2"/><path d="m10.5 9 4.5 3-4.5 3z"/>'),
    escuelas: svg('<path d="m3 9.5 9-4.5 9 4.5-9 4.5z"/><path d="M7 11.8V16c1.5 1.3 3 2 5 2s3.5-.7 5-2v-4.2"/>'),
    archivos: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 3.5 2.5L16 12l4.5 4"/>'),
    blog: svg('<path d="M6 3.5h8l4 4V20.5H6z"/><path d="M14 3.5v4h4M9 12h6M9 16h6"/>'),
    personas: svg('<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.5-3.5 2.8-5.5 6-5.5s5.5 2 6 5.5M15.5 5.7a3 3 0 0 1 0 5.6M17.5 14.5c2 .7 3.2 2.4 3.5 5"/>'),
    interesados: svg('<path d="M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10z"/>'),
    notificaciones: svg('<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5h4"/>'),
    megafono: svg('<path d="M3.5 10v4h3l7.5 4V6l-7.5 4zM17.5 9a4 4 0 0 1 0 6"/>'),
    calendario: svg('<rect x="4" y="5.5" width="16" height="14.5" rx="2"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>'),
    chat: svg('<path d="M3.5 5h12v9H9l-3.5 3v-3h-2z"/><path d="M18.5 9h2v8.5H19v2.8l-3-2.8h-5"/>'),
    mensajes: svg('<path d="M4 5.5h16v11H11l-4.5 3.5v-3.5H4z"/>'),
    pedidos: svg('<path d="M6 3.5h12v17l-3-2-3 2-3-2-3 2zM9 8.5h6M9 12.5h6"/>'),
    cupones: svg('<path d="M3.5 11V4.5H10l10 10-6.5 6.5z"/><circle cx="7.7" cy="8.7" r="1.2"/>'),
    convenios: svg('<circle cx="12" cy="9" r="5.5"/><path d="m8.5 13.5-1.5 7 5-2.5 5 2.5-1.5-7"/>'),
    textos: svg('<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'),
    ajustes: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
    registro: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>'),
    correos: svg('<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/>'),
    aviso: svg('<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2v.1"/>'),
    candado: svg('<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.5v2.5"/>'),
    buscar: svg('<circle cx="11" cy="11" r="6"/><path d="m20 20-4.7-4.7"/>'),
    nuevo: svg('<path d="M12 5v14M5 12h14"/>')
};

export const icon = (name) => ICONS[name] ?? '';
