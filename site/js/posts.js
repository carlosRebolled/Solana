// Artículos del blog. Sin servidor (demostración) se muestran estos; con servidor, los que se
// escriben en el panel (sección «Blog»), que se guardan en la tabla posts.
// El texto de un artículo se escribe en párrafos separados por una línea en blanco; una línea que
// empieza con «## » es un subtítulo. Así lo guarda el panel y así lo lee el sitio (parseBody).

export const topics = {
    campo: ['Trabajo de campo', 'Fieldwork'],
    biodiversidad: ['Biodiversidad', 'Biodiversity'],
    educacion: ['Educación', 'Education']
};

export const staticPosts = [
    {
        id: 'cuaderno-de-campo', topic: 'campo', image: 'field', course: 'campo',
        es: ['Cómo empezar un cuaderno de campo', 'Una página bien organizada te ayuda a recordar qué observaste y a comparar tus salidas.', [
            ['Anota el contexto', 'Escribe la fecha, el lugar y las condiciones antes de describir el hallazgo. Un croquis sencillo puede ayudarte a recordar desde dónde observaste.'],
            ['Distingue lo que ves de lo que supones', '“El suelo estaba húmedo” es una observación. “Llovió durante la noche” es una hipótesis. Anótalas por separado y busca evidencia adicional.'],
            ['Cierra con una pregunta', '¿Qué podrías observar en la próxima visita para poner a prueba tu hipótesis? Deja esa pregunta al final de la página.']
        ]],
        en: ['How to start a field notebook', 'A well-organized page helps you recall what you saw and compare your outings.', [
            ['Record the context', 'Write the date, place and conditions before describing what you found. A quick sketch can help you remember your viewpoint.'],
            ['Separate observation from inference', '“The ground was damp” is an observation. “It rained overnight” is a hypothesis. Write them separately and look for more evidence.'],
            ['End with a question', 'What could you observe on your next visit to test your hypothesis? Leave that question at the end of the page.']
        ]]
    },
    {
        id: 'observar-biodiversidad', topic: 'biodiversidad', image: 'biodiversity', course: 'biodiversidad',
        es: ['Cómo observar biodiversidad en un recorrido corto', 'Prueba una observación por capas y aprende a comparar dos visitas al mismo lugar.', [
            ['Elige dónde y cuándo observar', 'Usa un tramo accesible y decide cuánto tiempo dedicarás a observar. Si vuelves, repite el recorrido y la duración para que tus notas sean más comparables.'],
            ['Mira a distintas alturas', 'Comienza cerca del suelo y sigue con el sotobosque y el dosel. Escribe una diferencia que puedas describir entre esas capas.']
        ]],
        en: ['How to observe biodiversity on a short walk', 'Observe different layers and compare two visits to the same place.', [
            ['Choose where and when to observe', 'Use an accessible section and decide how long to observe. Repeat the route and duration on your next visit so your notes are easier to compare.'],
            ['Look at different heights', 'Start near the ground, then look at the understory and canopy. Write down one difference you can describe between those layers.']
        ]]
    },
    {
        id: 'preparar-gira-educativa', topic: 'educacion', image: 'forest',
        es: ['Una pregunta para preparar tu próxima gira educativa', 'Diseña una salida alrededor de un objetivo que los estudiantes puedan explorar por sí mismos.', [
            ['Escoge un objetivo observable', 'Plantea una pregunta que el grupo pueda investigar. Por ejemplo, ¿en qué parte del recorrido se ve más cobertura vegetal?'],
            ['Reserva tiempo para conversar', 'Después de la observación, reúne al grupo y compara los registros. Pregunta qué evidencia respalda cada respuesta y qué quedó pendiente.']
        ]],
        en: ['One question to plan your next school field trip', 'Build an outing around a goal students can explore themselves.', [
            ['Choose an observable goal', 'Ask a question the group can investigate. For example, where along the route can we see more vegetation cover?'],
            ['Leave time for discussion', 'Bring the group together afterward to compare notes. Ask what evidence supports each answer and what remains open.']
        ]]
    },
    {
        id: 'leer-el-paisaje', topic: 'campo', image: 'trail', course: 'sendero',
        es: ['Pistas para leer el paisaje', 'Fíjate en la pendiente, la humedad y la sombra para entender cómo cambia un lugar.', [
            ['Compara dos puntos', 'Desde el sendero, elige un punto abierto y otro bajo sombra. Registra cómo cambia la vegetación y qué señales de humedad puedes ver.'],
            ['Dibuja el recorrido del agua', 'Busca zonas bajas y cambios de pendiente. Traza en tu cuaderno por dónde crees que pasa el agua y marca qué señales apoyan esa idea.']
        ]],
        en: ['Clues for reading a landscape', 'Look for slopes, moisture and shade to understand how a place changes.', [
            ['Compare two spots', 'From the trail, choose an open spot and a shaded one. Record how the vegetation changes and what signs of moisture you can see.'],
            ['Sketch where water flows', 'Look for low areas and changes in slope. Sketch where you think water moves and mark the clues that support your idea.']
        ]]
    }
];

// Texto del panel → secciones [subtítulo, párrafos[]] del artículo.
export function parseBody(text) {
    const sections = [];
    let current = null;
    for (const block of String(text ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
        const lines = block.trim().split('\n');
        if (!lines[0]) continue;
        if (lines[0].startsWith('## ')) {
            current = [lines[0].slice(3).trim(), []];
            sections.push(current);
            lines.shift();
        }
        const paragraph = lines.join(' ').trim();
        if (!paragraph) continue;
        if (!current) { current = ['', []]; sections.push(current); }
        current[1].push(paragraph);
    }
    return sections;
}

// Secciones [subtítulo, texto] → texto del panel (para cargar los artículos de ejemplo).
export const sectionsToBody = (sections) => sections.map(([heading, body]) => (heading ? `## ${heading}\n\n${body}` : body)).join('\n\n');
