// Lo que firma la madre, el padre o el tutor de una persona de 16 o 17 años que toma cursos con su organización. Lo muestran la página
// del permiso y el panel, y el servidor guarda una copia de lo firmado. Al cambiar el texto hay que cambiar también la versión.
export const CONSENT_VERSION = '1.0';
export const RELATIONS = { mother: ['Madre', 'Mother'], father: ['Padre', 'Father'], guardian: ['Tutor o representante legal', 'Legal guardian'] };

/** [{ title, items }] en un idioma, sin escapar. */
export function consentText({ person, organization, language }) {
    const say = (es, en) => (language === 'es' ? es : en);
    return [
        { title: say('Qué autorizas', 'What you are allowing'), items: [
            say(`Que ${person} tenga una cuenta en Solara Field School y tome los cursos en línea que le asigne ${organization}.`, `${person} to have an account at Solara Field School and take the online courses assigned by ${organization}.`),
            say('Los cursos tienen videos, lecturas, tareas y exámenes. Este permiso es solo para la formación en línea: no autoriza viajes, trabajo ni actividades en persona.', 'The courses have videos, readings, assignments and exams. This permission covers online training only: it does not authorize travel, work or in-person activities.'),
            say('Con esta cuenta no se puede comprar hasta cumplir 18 años.', 'This account can’t be used to buy anything until they turn 18.')
        ] },
        { title: say('Qué datos guardamos', 'What data we keep'), items: [
            say('De esa persona: nombre, correo, país, el día en que cumple 18 años, lo que escriba en la plataforma y su avance, tareas y notas.', 'About them: name, email address, country, the day they turn 18, what they write on the platform, and their progress, assignments and grades.'),
            say('De ti: nombre, correo, tu relación con esa persona y la fecha de tu firma.', 'About you: name, email address, your relationship to them and the date you signed.')
        ] },
        { title: say('Quién puede verlos', 'Who can see it'), items: [
            say(`Quien dirige ${organization} ve su nombre, su correo y, de los cursos asignados, su avance, sus notas, los temas por repasar y su certificado. No ve cada respuesta ni sus conversaciones con Solara.`, `The directors of ${organization} see their name, email address and, for assigned courses, their progress, grades, topics to review and certificate. They don’t see each answer or their conversations with Solara.`),
            say('El equipo de Solara ve lo necesario para dar los cursos y responder dudas.', 'The Solara team sees what it needs to run the courses and answer questions.')
        ] },
        { title: say('Tus derechos', 'Your rights'), items: [
            say('Puedes retirar este permiso cuando quieras con el mismo enlace. La cuenta y los cursos quedan en pausa ese mismo momento.', 'You can withdraw this permission at any time using the same link. The account and courses are paused right away.'),
            say('Puedes pedir ver, corregir o borrar los datos escribiendo a privacy@solarafieldschool.com.', 'You can ask to see, correct or delete the data by writing to privacy@solarafieldschool.com.')
        ] }
    ];
}
/** El mismo texto, para guardarlo o mandarlo por correo. */
export const consentPlain = (details) => consentText(details).map(({ title, items }) => [title, ...items.map((item) => `- ${item}`)].join('\n')).join('\n\n');
