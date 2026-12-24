// Imágenes y logos que vienen con el sitio (site/media/) y se pueden reemplazar en el panel.

// Formas de las escuelas → logo que las reemplaza (site/media/iconos/, hechos con scripts/school-icons.mjs).
export const SHAPE_LOGOS = { compass: 'icono-brujula', leaf: 'icono-hoja', mountain: 'icono-montana', sun: 'icono-sol', people: 'icono-personas', tent: 'icono-carpa' };

// [archivo en site/media/, clave en R2, carpeta]
export const SITE_MEDIA = [
    ['field.jpg', 'images/field.jpg', 'Portada del sitio'],
    ['cartago-grabado.jpg', 'images/cartago-grabado.jpg', 'Portada del sitio'],
    ['forest.jpg', 'images/forest.jpg', 'Portadas de cursos'],
    ['trail.jpg', 'images/trail.jpg', 'Portadas de cursos'],
    ['biodiversity.jpg', 'images/biodiversity.jpg', 'Portadas de cursos'],
    ['pie-paisaje.jpg', 'images/pie-paisaje.jpg', 'Pie de página'],
    // Fotos que se alternan en «Aprende. Vive. Crece.» de la portada (sales.js → XP_SLIDES).
    ['paisaje-manuel-antonio.jpg', 'images/paisaje-manuel-antonio.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-arenal.jpg', 'images/paisaje-arenal.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-playa-el-jobo.jpg', 'images/paisaje-playa-el-jobo.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-monteverde.jpg', 'images/paisaje-monteverde.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-corcovado.jpg', 'images/paisaje-corcovado.jpg', 'Paisajes de Costa Rica'],
    ['paisaje-irazu.jpg', 'images/paisaje-irazu.jpg', 'Paisajes de Costa Rica'],
    // Grabados que se alternan en el sello del inicio de sesión (login-stamp.js), además de cartago-grabado.jpg.
    ['grabado-manuel-antonio.jpg', 'images/grabado-manuel-antonio.jpg', 'Grabados del inicio de sesión'],
    ['grabado-arenal.jpg', 'images/grabado-arenal.jpg', 'Grabados del inicio de sesión'],
    ['grabado-playa-el-jobo.jpg', 'images/grabado-playa-el-jobo.jpg', 'Grabados del inicio de sesión'],
    ['grabado-monteverde.jpg', 'images/grabado-monteverde.jpg', 'Grabados del inicio de sesión'],
    ['grabado-corcovado.jpg', 'images/grabado-corcovado.jpg', 'Grabados del inicio de sesión'],
    ['grabado-irazu.jpg', 'images/grabado-irazu.jpg', 'Grabados del inicio de sesión'],
    // La flor de Solara grabada (scripts/engrave-flower.mjs): el sello «Todo tu campus» del pasaporte de campo (campus-passport.js).
    ['grabado-flor.jpg', 'images/grabado-flor.jpg', 'Grabados del inicio de sesión'],
    ['solara-flor.png', 'logos/solara-flor.png', 'Marca'],
    ['oportunidad-carrera.png', 'logos/oportunidad-carrera.png', 'Íconos de la portada'],
    ['oportunidad-equipo.png', 'logos/oportunidad-equipo.png', 'Íconos de la portada'],
    ['oportunidad-juego.png', 'logos/oportunidad-juego.png', 'Íconos de la portada'],
    ...Object.entries(SHAPE_LOGOS).map(([shape, logo]) => [`iconos/${shape}.png`, `logos/${logo}.png`, 'Íconos de escuelas'])
];
