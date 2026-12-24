// Ejercicio con el que termina cada clase, para el cuaderno de campo: el que escribió el equipo o, si no hay, uno que sirve para cualquiera.
export const lessonExercise = (own, tr) => String(own ?? '').trim() || tr(
    'Sal diez minutos con tu cuaderno, aunque sea al patio. Anota la fecha, el lugar y el tiempo que hace, escribe tres cosas que observes relacionadas con esta clase y termina con una pregunta que quieras averiguar.',
    'Go outside with your notebook for ten minutes, even if it’s just your backyard. Write down the date, the place and the weather, record three things you observe that relate to this lesson, and finish with one question you want to look into.');

// Pasos «Para practicar» de una clase: los que escribió el equipo en el panel (uno por línea) o, si no hay, los de siempre. Los usan
// el aula y la vista previa de la clase en el panel. `tr`: el del sitio o el del panel.
export function lessonSteps(own, tr) {
    const steps = String(own ?? '').split('\n').map((line) => line.trim()).filter(Boolean);
    return steps.length ? steps : [
        tr('Mira el video y pausa cuando veas algo que quieras recordar.', 'Watch the video and pause when you see something worth remembering.'),
        tr('Guárdalo en «Notas» para volver a ese minuto.', 'Save it in “Notes” to come back to that minute.'),
        tr('Al terminar, escribe en una frase qué harías distinto en tu próxima salida.', 'When you finish, write one sentence on what you would do differently on your next outing.')
    ];
}
