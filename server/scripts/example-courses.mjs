// Cursos de ejemplo para ver el sitio lleno en esta computadora: abiertos, con precio, clases y video de muestra.
//   node server/scripts/example-courses.mjs            → solo escribe el SQL en pantalla
//   node server/scripts/example-courses.mjs --local    → los carga en la base local de wrangler dev
// Solo existe para la base local, a propósito: estos cursos no tienen contenido propio (repiten los videos de muestra) y no se pueden vender.
// Se puede correr otra vez sin duplicar nada. Los que ya se anunciaban como «Próximamente» pasan a abiertos; los que ya tienen precio no se tocan.
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { runWrangler } from './wrangler.mjs';

const VIDEOS = ['campo-1', 'campo-2', 'biodiversidad-1', 'biodiversidad-2', 'sendero-1', 'sendero-2'];
const NOTE = [' Curso de ejemplo: sus videos son de muestra.', ' Sample course: its videos are placeholders.'];
// id, área, nivel, foto, [título, descripción] en español y en inglés, clases [español, inglés]. Del catálogo del equipo (Documento Maestro, sección 06).
const COURSES = [
    ['leave-no-trace', 'outdoor-skills', 'Inicial', 'gente-limpieza', ['Leave No Trace y ética outdoor', 'Impacto ambiental, gestión responsable de residuos y campamentos de bajo impacto.'], ['Leave No Trace & Outdoor Ethics', 'Environmental impact, responsible waste management and low-impact camping.'],
        [['Impacto ambiental de una salida', 'The environmental impact of an outing'], ['Gestión de residuos', 'Waste management'], ['Campamentos de bajo impacto', 'Low-impact camping']]],
    ['forest-school', 'experiential-education', 'Inicial', 'gente-aprendizaje', ['Introducción a Forest School y al aprendizaje basado en la naturaleza', 'Aprendizaje dirigido por el estudiante, juego en la naturaleza, exploración y observación. Es un curso introductorio, no una cualificación oficial Level 3.'], ['Introduction to Forest School & Nature-Based Learning', 'Learner-led learning, nature play, exploration and observation. An introductory course, not an official Level 3 qualification.'],
        [['Principios de Forest School', 'Forest School principles'], ['Juego en la naturaleza', 'Nature play'], ['Exploración y observación', 'Exploration and observation']]],
    ['liderazgo-outdoor', 'youth-leadership', 'Intermedio', 'gente-liderazgo', ['Liderazgo al aire libre y facilitación de team building', 'Dinámicas grupales, comunicación, confianza y resolución colaborativa de problemas.'], ['Outdoor Leadership & Team Building Facilitation', 'Group dynamics, communication, trust building and collaborative problem solving.'],
        [['Dinámicas grupales', 'Group dynamics'], ['Construcción de confianza', 'Trust building'], ['Resolver problemas en equipo', 'Solving problems as a team']]],
    ['gestion-riesgos', 'camp-management', 'Intermedio', 'gente-rescate', ['Gestión de riesgos outdoor para escuelas, campamentos y programas juveniles', 'Evaluación de riesgos, protocolos, gestión de incidentes y documentación.'], ['Outdoor Risk Management for Schools, Camps & Youth Programs', 'Risk assessment, protocols, incident management and documentation.'],
        [['Evaluación de riesgos', 'Risk assessment'], ['Diseño de protocolos', 'Protocol design'], ['Gestión de incidentes', 'Incident management']]],
    ['camp-counselor', 'camp-management', 'Inicial', 'gente-campamento', ['Formación de camp counselors y personal de programas juveniles', 'Comunicación, manejo de grupos, conducción de actividades y responsabilidades del counselor.'], ['Camp Counselor & Youth Program Staff Training', 'Communication, group management, leading activities and counselor responsibilities.'],
        [['Tus responsabilidades', 'Your responsibilities'], ['Manejo de grupos', 'Group management'], ['Conducir una actividad', 'Leading an activity'], ['Resolver conflictos', 'Resolving conflicts']]],
    ['giras-educativas', 'field-studies', 'Intermedio', 'gente-estudiantes', ['Planificación y gestión de giras educativas', 'Presupuestos, autorizaciones, itinerarios y comunicación con las familias.'], ['Educational Field Trip Planning & Management', 'Budgets, permissions, itineraries and communication with families.'],
        [['Objetivo e itinerario', 'Goal and itinerary'], ['Presupuesto y permisos', 'Budget and permissions'], ['Comunicación con las familias', 'Communication with families']]],
    ['interpretacion', 'field-studies', 'Intermedio', 'gente-guias', ['Interpretación de la naturaleza y guiado ambiental', 'Interpretar ecosistemas, contar historias y explicar la ciencia de forma clara a visitantes y estudiantes.'], ['Nature Interpretation & Environmental Guiding', 'Interpreting ecosystems, storytelling and clear science communication for visitors and students.'],
        [['Interpretar un ecosistema', 'Interpreting an ecosystem'], ['Contar una historia en el sendero', 'Telling a story on the trail'], ['Explicar la ciencia con claridad', 'Explaining science clearly']]],
    ['fauna-silvestre', 'biodiversity', 'Inicial', 'gente-binoculares', ['Educación en biodiversidad y fauna silvestre', 'Identificación de especies, funcionamiento de ecosistemas y observación respetuosa.'], ['Biodiversity & Wildlife Education', 'Species identification, how ecosystems work and respectful observation.'],
        [['Identificar especies', 'Identifying species'], ['Cómo funciona un ecosistema', 'How an ecosystem works'], ['Observar con respeto', 'Observing with respect']]],
    ['actividades-ninos', 'youth-leadership', 'Inicial', 'gente-jovenes', ['Diseño de actividades al aire libre para niños y adolescentes', 'Actividades por edad, retos progresivos, juegos educativos y espacios de reflexión.'], ['Outdoor Activity Design for Children & Teenagers', 'Age-appropriate activities, progressive challenges, educational games and reflection time.'],
        [['Actividades por edad', 'Age-appropriate activities'], ['Retos progresivos', 'Progressive challenges'], ['Juegos educativos', 'Educational games']]]
];

const q = (value) => (value === null ? 'NULL' : typeof value === 'number' ? String(value) : `'${String(value).replace(/'/g, "''")}'`);
const video = (n) => VIDEOS[n % VIDEOS.length];
const PRICE = 3900; // el precio de los primeros cursos

export const exampleRows = (now = new Date().toISOString()) => COURSES.flatMap(([id, topic, level, image, es, en, lessons], at) => [
    `INSERT INTO courses (id, topic, status, image, title_es, title_en, position) VALUES (${[id, topic, 'coming_soon', image, es[0], en[0], 20 + at].map(q).join(', ')}) ON CONFLICT DO NOTHING;`,
    ...lessons.map(([titleEs, titleEn], index) => `INSERT INTO lessons (id, course_id, position, title_es, title_en, summary_es, summary_en, video_key, duration_s, announced_at)
        SELECT ${[`${id}-${index + 1}`, id, index + 1, titleEs, titleEn, 'Clase de ejemplo con un video de muestra.', 'Sample lesson with a placeholder video.', `static:${video(at + index)}.mp4`].map(q).join(', ')}, (SELECT duration_s FROM lessons WHERE id = ${q(video(at + index))}), ${q(now)}
        WHERE EXISTS (SELECT 1 FROM courses WHERE id = ${q(id)} AND price_cents IS NULL) ON CONFLICT DO NOTHING;`),
    `UPDATE courses SET status = 'published', price_cents = ${PRICE}, level = ${q(level)}, description_es = ${q(es[1] + NOTE[0])}, description_en = ${q(en[1] + NOTE[1])}, open_notice_at = ${q(now)}, updated_at = ${q(now)} WHERE id = ${q(id)} AND price_cents IS NULL;`
]);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    if (process.argv.includes('--remote')) { console.error('Estos cursos son solo para la base local.'); process.exit(1); }
    const sql = exampleRows().join('\n');
    if (!process.argv.includes('--local')) console.log(sql);
    else {
        const file = join(dirname(fileURLToPath(import.meta.url)), '..', '.wrangler', 'example-courses.sql');
        writeFileSync(file, sql);
        try { runWrangler(['d1', 'execute', 'solara', '--local', '--file', file]); } finally { rmSync(file, { force: true }); }
        console.log('Cursos de ejemplo listos en la base local.');
    }
}
