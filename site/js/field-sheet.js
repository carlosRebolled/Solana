// Hoja de campo para imprimir y llevar a una salida. Sigue el artículo de la escuela «Cómo empezar un cuaderno de campo»
// (posts.js): primero el contexto, luego lo observado aparte de lo que se supone, un croquis y una pregunta para volver.
// Fondo blanco y líneas finas, para gastar poca tinta.
import { sheet, paperParts, papersPdf, COLORS, TITLE } from './papers.js';

const [WIDTH, HEIGHT, LEFT, RIGHT] = [850, 1100, 60, 790];
const { ink: INK, soft: SOFT, forest: FOREST, lime: LIME, sage: SAGE } = COLORS;
const RULE = 'rgba(38, 51, 47, .28)';

export const TEXTS = {
    es: {
        title: 'Hoja de campo', lead: 'Llena la parte de arriba antes de anotar: así podrás comparar esta visita con la próxima.',
        date: 'Fecha', start: 'Hora de inicio', end: 'Hora de cierre', place: 'Lugar', placeHint: 'sendero, punto de referencia o coordenadas', weather: 'Clima', skies: ['Soleado', 'Nublado', 'Lluvia', 'Viento'],
        people: 'Con quién fui', goal: 'Objetivo de la salida', seen: 'Lo que observé', seenHint: 'Lo que cualquiera vería en el mismo lugar', ideas: 'Mis ideas y preguntas', ideasHint: 'Lo que supongo y falta comprobar',
        sketch: 'Croquis', sketchHint: 'Marca el norte, desde dónde observaste y medidas aproximadas', north: 'N', next: 'Una pregunta para la próxima visita'
    },
    en: {
        title: 'Field sheet', lead: 'Fill in the top before you take notes, so you can compare this visit with the next one.',
        date: 'Date', start: 'Start time', end: 'End time', place: 'Place', placeHint: 'trail, landmark or coordinates', weather: 'Weather', skies: ['Sunny', 'Cloudy', 'Rain', 'Wind'],
        people: 'Who came with me', goal: 'Goal of the outing', seen: 'What I observed', seenHint: 'What anyone would see in the same place', ideas: 'My ideas and questions', ideasHint: 'What I assume and still need to check',
        sketch: 'Sketch', sketchHint: 'Mark north, where you stood and rough measurements', north: 'N', next: 'A question for the next visit'
    }
};

export async function drawFieldSheet({ language = 'es', pixels, canvas }) {
    const say = TEXTS[language] ?? TEXTS.es;
    const image = await paperParts(JSON.stringify(say));
    const paper = sheet({ width: WIDTH, height: HEIGHT, pixels, canvas });
    const { ctx, write, line } = paper;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    if (image) ctx.drawImage(image, LEFT, 38, 44, 44);
    write(say.title, LEFT + 58, 70, { size: 32, font: TITLE, color: FOREST });
    write('Solara Field School', RIGHT, 66, { size: 13, weight: 600, color: FOREST, align: 'right' });
    ctx.fillStyle = LIME;
    ctx.fillRect(LEFT, 94, RIGHT - LEFT, 4);
    write(say.lead, LEFT, 120, { size: 11.5, color: SOFT, max: RIGHT - LEFT, min: 8 });

    // Contexto: un dato por renglón, con su línea para escribir.
    const blank = (label, x, y, wide, hint = '') => {
        const { width } = write(label, x, y, { size: 11.5, weight: 600, color: FOREST });
        if (hint) write(hint, x + width + 6, y, { size: 9.5, color: SOFT, max: wide - width - 8, min: 7 });
        line(x, y + 27, x + wide, y + 27, RULE);
    };
    const third = (RIGHT - LEFT - 40) / 3;
    const half = (RIGHT - LEFT - 20) / 2;
    [say.date, say.start, say.end].forEach((label, index) => blank(label, LEFT + index * (third + 20), 152, third));
    blank(say.place, LEFT, 204, half, say.placeHint);
    write(say.weather, LEFT + half + 20, 204, { size: 11.5, weight: 600, color: FOREST });
    say.skies.forEach((sky, index) => {
        const x = LEFT + half + 20 + index * (half / 4);
        ctx.strokeStyle = SOFT;
        ctx.lineWidth = 1.2;
        ctx.strokeRect(x, 216, 13, 13);
        write(sky, x + 19, 227, { size: 11, max: half / 4 - 22, min: 7 });
    });
    blank(say.people, LEFT, 256, half);
    blank(say.goal, LEFT + half + 20, 256, half);

    // Lo observado y lo que se supone, en columnas aparte.
    const top = 312;
    const rows = 13;
    [[say.seen, say.seenHint], [say.ideas, say.ideasHint]].forEach(([title, hint], index) => {
        const x = LEFT + index * (half + 20);
        ctx.fillStyle = index ? '#F4F6EE' : '#EAF1E4';
        ctx.fillRect(x, top, half, 44);
        write(title, x + 12, top + 20, { size: 14, font: TITLE, weight: 500, color: FOREST });
        write(hint, x + 12, top + 35, { size: 9.5, color: SOFT, max: half - 24, min: 7 });
        for (let row = 1; row <= rows; row += 1) line(x, top + 44 + row * 27, x + half, top + 44 + row * 27, RULE);
        ctx.strokeStyle = SAGE;
        ctx.lineWidth = 1;
        ctx.strokeRect(x, top, half, 44 + rows * 27);
    });

    // Croquis con la flecha del norte por orientar.
    const box = { y: 742, tall: 218 };
    write(say.sketch, LEFT, box.y - 8, { size: 14, font: TITLE, weight: 500, color: FOREST });
    write(say.sketchHint, RIGHT, box.y - 8, { size: 9.5, color: SOFT, align: 'right' });
    ctx.fillStyle = SAGE;
    for (let x = LEFT + 18; x < RIGHT - 6; x += 18) for (let y = box.y + 18; y < box.y + box.tall - 6; y += 18) ctx.fillRect(x, y, 1.3, 1.3);
    ctx.strokeStyle = SAGE;
    ctx.strokeRect(LEFT, box.y, RIGHT - LEFT, box.tall);
    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = SOFT;
    ctx.beginPath();
    ctx.arc(RIGHT - 34, box.y + 34, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    write(say.north, RIGHT - 34, box.y + 38, { size: 12, weight: 600, color: SOFT, align: 'center' });

    write(say.next, LEFT, 988, { size: 14, font: TITLE, weight: 500, color: FOREST });
    for (const y of [1016, 1042]) line(LEFT, y, RIGHT, y, RULE);
    write('solarafieldschool.com', RIGHT, 1068, { size: 9.5, color: SOFT, align: 'right' });
    return paper;
}

export const fieldSheetPdf = (language) => papersPdf([({ pixelsPerInch }) => drawFieldSheet({ language, pixels: pixelsPerInch * WIDTH / 100 })], { title: TEXTS[language].title, subject: 'Solara Field School', keywords: '', language });
