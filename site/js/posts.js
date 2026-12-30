// Artículos del blog. Sin servidor (demostración) se muestran estos; con servidor, los que se
// escriben en el panel (sección «Blog»), que se guardan en la tabla posts. Estos mismos se cargan
// como artículos de ejemplo en la base de datos (server/scripts/seed.mjs).
//
// El texto de un artículo usa el mismo formato que el panel (parseBody):
//   - párrafos separados por una línea en blanco;
//   - «## » al inicio de una línea: subtítulo;
//   - «- » al inicio de cada línea: lista con viñetas;
//   - «- [ ] » al inicio de cada línea: lista que se marca (las marcas viven en el navegador de quien lee, ver checklist.js);
//   - «1. », «2. »… al inicio de cada línea: pasos numerados;
//   - «> » al inicio de la línea: nota destacada (un consejo o un aviso);
//   - «[imagen: nombre | pie de foto]» sola en su línea: una imagen de «Imágenes y videos» (el pie es
//     opcional; también vale «[image: …]»).
// Las fuentes van aparte, una por línea (parseSources).

import { environment } from './environment.js';

export const topics = {
    campo: ['Trabajo de campo', 'Fieldwork'],
    biodiversidad: ['Biodiversidad', 'Biodiversity'],
    educacion: ['Educación', 'Education'],
    habilidades: ['Habilidades al aire libre', 'Outdoor skills'],
    liderazgo: ['Liderazgo juvenil', 'Youth leadership'],
    campamentos: ['Gestión de campamentos', 'Camp management']
};

// Dirección corta en inglés de los artículos de ejemplo (/articles/<nombre>). Los que se escriben en el panel usan la suya.
const ADDRESSES = {
    'cuaderno-de-campo': 'field-notebook', 'observar-sin-dejar-huella': 'leave-no-trace', 'observar-biodiversidad': 'observing-biodiversity',
    'leer-el-paisaje': 'reading-the-landscape', 'preparar-gira-educativa': 'planning-a-field-trip', 'salida-de-campo-segura': 'safe-field-trips'
};
export const addressOfPost = (id) => ADDRESSES[id] ?? id;
// Con servidor, /articles/<nombre>; la demostración no tiene quien la atienda y usa la página de siempre.
export const postLink = (id) => (environment.backend ? `./articles/${encodeURIComponent(addressOfPost(id))}` : `./article.html?post=${encodeURIComponent(id)}`);
export const postAtAddress = (name) => Object.keys(ADDRESSES).find((id) => ADDRESSES[id] === name) ?? name;

// Del más reciente al más antiguo: el primero es el destacado del blog.
export const staticPosts = [
    {
        id: 'cuaderno-de-campo', topic: 'campo', image: 'gente-apuntes', alt: ['Persona tomando apuntes al aire libre', 'Person taking notes outdoors'], course: 'campo', date: '2026-12-15',
        es: ['Cómo empezar un cuaderno de campo', 'Qué anotar, en qué orden y cómo usar tus notas después. Una guía para llenar tu primera página.', `Un cuaderno de campo no es un diario bonito ni un álbum de recuerdos. Es una herramienta de trabajo: te permite volver a un lugar semanas después y saber exactamente qué viste, dónde y en qué condiciones. No necesitas experiencia ni saber dibujar; necesitas constancia y un orden sencillo.

## Qué necesitas

- Un cuaderno pequeño de tapa dura, que puedas sostener con una mano.
- Lápiz de grafito: no se corre si se moja, a diferencia de muchas tintas.
- Una bolsa plástica con cierre para proteger el cuaderno de la lluvia.
- Opcional: una regla corta o una cinta métrica para dar escala a tus dibujos.

## Empieza por el contexto

Antes de anotar cualquier hallazgo, escribe en la parte de arriba de la página:

1. La fecha y la hora de inicio.
2. El lugar, lo más preciso que puedas: nombre del sendero, un punto de referencia o coordenadas si las tienes.
3. El clima: soleado, nublado, lluvia, viento.
4. Con quién fuiste y cuál era el objetivo de la salida.

Parece mucho, pero toma menos de dos minutos. Sin ese encabezado, en un mes no podrás comparar una visita con otra.

## Separa lo que ves de lo que supones

Esta es la regla más importante. «El suelo estaba húmedo y había charcos en la parte baja» es una observación: cualquiera que estuviera ahí podría confirmarla. «Llovió durante la noche» es una interpretación: puede ser cierta, pero la estás deduciendo.

Una forma práctica es dividir la página en dos columnas: a la izquierda, lo observado; a la derecha, tus ideas y preguntas. Así, cuando releas, sabrás qué es un dato y qué es una idea que todavía hay que comprobar.

> Consejo: si dudas en qué columna va algo, pregúntate si otra persona en el mismo lugar lo vería igual. Si la respuesta es sí, es una observación.

## Dibuja aunque no sepas dibujar

Un croquis rápido vale más que un párrafo largo. No busques que sea bonito: busca que sea útil. Marca el norte con una flecha, señala desde dónde observaste y anota medidas aproximadas. Si dibujas una hoja o una huella, escribe al lado su tamaño.

[imagen: trail | Un sendero como este se puede resumir en un croquis de pocas líneas: el camino, el norte y dónde estabas.]

## Cierra cada página con una pregunta

Antes de guardar el cuaderno, escribe una pregunta que podrías responder en la próxima visita. Por ejemplo: «¿Siguen los charcos en la parte baja si no llueve en tres días?». Esa pregunta convierte una salida suelta en una serie de observaciones que puedes comparar.

## Después de la salida

El mismo día, dedica cinco minutos a releer tus notas. Completa las abreviaturas que no vas a entender después, numera las páginas y, si tomaste fotos, anota el número de cada foto junto a la observación que le corresponde. Con el tiempo, tu cuaderno se convierte en un registro del lugar que nadie más tiene.`],
        en: ['How to start a field notebook', 'What to write down, in what order, and how to use your notes afterwards. A guide to filling your first page.', `A field notebook is not a pretty diary or a scrapbook. It is a working tool: it lets you return to a place weeks later and know exactly what you saw, where, and under what conditions. You don't need experience or drawing skills; you need consistency and a simple routine.

## What you need

- A small hardcover notebook you can hold in one hand.
- A graphite pencil: unlike many inks, it doesn't run when it gets wet.
- A zip-lock bag to protect the notebook from rain.
- Optional: a short ruler or tape measure to give your sketches a scale.

## Start with the context

Before writing down any finding, note at the top of the page:

1. The date and start time.
2. The place, as precisely as you can: trail name, a landmark or coordinates if you have them.
3. The weather: sunny, cloudy, rain, wind.
4. Who you went with and the goal of the outing.

It sounds like a lot, but it takes less than two minutes. Without that header, a month from now you won't be able to compare one visit with another.

## Separate what you see from what you assume

This is the most important rule. "The ground was damp and there were puddles in the low part" is an observation: anyone who was there could confirm it. "It rained overnight" is an interpretation: it may be true, but you are inferring it.

A practical approach is to split the page into two columns: on the left, what you observed; on the right, your ideas and questions. When you read it again, you'll know which is data and which is an idea you still need to check.

> Tip: if you're unsure which column something belongs in, ask yourself whether someone else in the same spot would see it the same way. If the answer is yes, it's an observation.

## Sketch even if you can't draw

A quick sketch is worth more than a long paragraph. Don't aim for pretty; aim for useful. Mark north with an arrow, show where you observed from and note rough measurements. If you draw a leaf or a track, write its size next to it.

[image: trail | A trail like this one can be summed up in a sketch of a few lines: the path, north and where you stood.]

## End each page with a question

Before putting the notebook away, write a question you could answer on your next visit. For example: "Are the puddles in the low part still there after three days without rain?" That question turns a one-off outing into a series of observations you can compare.

## After the outing

On the same day, spend five minutes rereading your notes. Spell out abbreviations you won't understand later, number the pages and, if you took photos, write each photo's number next to the matching observation. Over time, your notebook becomes a record of the place that nobody else has.`]
    },
    {
        id: 'observar-sin-dejar-huella', topic: 'biodiversidad', image: 'gente-voluntarios', alt: ['Dos personas voluntarias después de limpiar un campo', 'Two volunteers after cleaning up a field'], course: 'biodiversidad', date: '2026-12-09',
        es: ['Observar sin dejar huella', 'Hábitos sencillos para que tus salidas al campo no dañen el lugar que quieres conocer.', `Cada vez más personas salen a observar la naturaleza, y eso es una buena noticia. Pero muchas visitas pequeñas pueden sumar un impacto grande: senderos que se ensanchan, basura y animales que se acostumbran a la comida de las personas. Observar bien también significa cuidar lo que se observa.

## Planifica para no improvisar

Muchos daños ocurren por falta de preparación: alguien se sale del sendero porque se perdió, o deja basura porque no llevó una bolsa. Revisa el lugar antes de ir, lleva lo necesario y conoce las reglas del área.

## Camina por donde ya se camina

Usa los senderos existentes, aunque estén embarrados. Rodear un charco ensancha el camino y daña la vegetación de los bordes. Si tienes que salir del sendero para observar algo, pisa sobre roca o suelo firme y vuelve por el mismo lugar.

## Llévate todo lo que traes

- Toda la basura, incluidas las cáscaras de fruta y los restos de comida: no son parte de ese lugar y atraen animales.
- Los envoltorios pequeños, como los de dulces, que suelen caerse sin que te des cuenta.
- Si encuentras basura de otras personas y puedes recogerla de forma segura, hazlo.

## Deja las cosas donde están

Flores, semillas, piedras, conchas y plumas son parte del lugar. En lugar de llevártelas, dibújalas en tu cuaderno de campo o tómales una foto. Si levantas una piedra o un tronco para ver qué hay debajo, vuelve a ponerlo exactamente como estaba, con cuidado de no aplastar a quien vive ahí.

> Consejo: una buena regla para grupos es «solo fotos y dibujos». Es fácil de recordar y evita discusiones en el campo.

## Respeta a los animales

Mantén distancia, sobre todo con nidos, crías y animales que comen o descansan. Si un animal cambia su comportamiento por tu presencia, estás demasiado cerca. Nunca les des comida: aunque parezca un gesto amable, cambia su dieta y su comportamiento.

## Piensa en las demás personas

Habla en voz baja, cede el paso en los senderos angostos y deja libres los miradores después de un rato. Así todos pueden disfrutar del lugar, y los animales también.`],
        en: ['Observe without leaving a trace', 'Simple habits so your field outings don’t harm the place you want to get to know.', `More and more people go out to observe nature, and that's good news. But many small visits can add up to a big impact: widening trails, litter, and animals that get used to human food. Observing well also means caring for what you observe.

## Plan so you don't improvise

A lot of damage comes from poor preparation: someone leaves the trail because they got lost, or leaves litter because they didn't bring a bag. Check the place before you go, bring what you need and learn the rules of the area.

## Walk where people already walk

Stay on existing trails, even when they're muddy. Walking around a puddle widens the path and damages the plants along its edges. If you need to leave the trail to observe something, step on rock or firm ground and come back the same way.

## Take out everything you bring in

- All your trash, including fruit peels and food scraps: they don't belong there and they attract animals.
- Small wrappers, like candy wrappers, which often fall out without you noticing.
- If you find other people's trash and can pick it up safely, do it.

## Leave things where they are

Flowers, seeds, rocks, shells and feathers are part of the place. Instead of taking them, draw them in your field notebook or take a photo. If you lift a rock or a log to see what's underneath, put it back exactly as it was, taking care not to crush whoever lives there.

> Tip: a good rule for groups is "only photos and drawings". It's easy to remember and avoids arguments in the field.

## Respect wildlife

Keep your distance, especially from nests, young animals and animals that are eating or resting. If an animal changes its behavior because of you, you're too close. Never feed them: even if it feels kind, it changes their diet and behavior.

## Think of other people

Keep your voice down, give way on narrow trails and leave viewpoints free after a while. That way everyone can enjoy the place, and so can the animals.`]
    },
    {
        id: 'observar-biodiversidad', topic: 'biodiversidad', image: 'gente-binoculares', alt: ['Persona observando aves con binoculares en el bosque', 'Person birdwatching with binoculars in the forest'], course: 'biodiversidad', date: '2026-12-03',
        es: ['Cómo observar biodiversidad en un recorrido corto', 'No hace falta una expedición: con 20 minutos y un método sencillo puedes describir la diversidad de un lugar y comparar dos visitas.', `Cuando se habla de biodiversidad solemos pensar en selvas enormes y especies raras. Pero la diversidad también está en un parque, en la orilla de un río o en el jardín de una escuela. Lo que hace falta es un método para mirar con atención y anotar de forma que después puedas comparar.

## Elige un tramo y un tiempo fijos

Escoge un recorrido corto, de unos 100 a 200 metros, que puedas repetir. Decide cuánto tiempo vas a observar, por ejemplo 20 minutos, y respétalo. Si en la próxima visita usas el mismo tramo y el mismo tiempo, tus notas serán comparables: cualquier diferencia que encuentres se deberá al lugar y no a que miraste más o menos rato.

## Observa por capas

Un error común es mirar solo a la altura de los ojos. Reparte tu atención en capas:

- Suelo: hojarasca, hongos, insectos, huellas y semillas.
- Sotobosque: plantas bajas, arbustos y telarañas.
- Troncos: musgos, líquenes, hormigas y agujeros.
- Dosel: las copas de los árboles, con sus aves, flores y frutos.

Dedica unos minutos a cada capa y anota al menos una cosa en cada una.

## No necesitas saber el nombre de todo

Si no sabes qué especie es, descríbela: «escarabajo negro brillante, del tamaño de una uña, sobre un tronco caído». Para comparar la diversidad entre dos visitas importa más contar cuántos tipos distintos encontraste que saber sus nombres. Puedes ponerles etiquetas propias, como «hongo naranja 1», y usarlas siempre igual.

> Consejo: una foto con algo que dé escala, como tu mano o una moneda, ayuda mucho cuando después quieras identificar algo con una guía o con ayuda de otra persona.

## Compara dos visitas

Con tus notas de dos días distintos, responde:

1. ¿Cuántos tipos distintos encontraste en cada visita?
2. ¿Qué apareció en una visita y no en la otra?
3. ¿Qué cambió en las condiciones: la hora, el clima, la humedad?

Con pocos datos no se pueden sacar conclusiones grandes, y está bien. El objetivo es entrenar la mirada y hacer mejores preguntas para la siguiente salida.

## Observa sin molestar

No levantes piedras ni troncos sin dejarlos después como estaban, no persigas animales y no arranques plantas para verlas mejor. Una buena observación deja el lugar igual que como lo encontraste.`],
        en: ['How to observe biodiversity on a short walk', 'You don’t need an expedition: with 20 minutes and a simple method you can describe the diversity of a place and compare two visits.', `When people talk about biodiversity, we tend to picture huge rainforests and rare species. But diversity is also found in a park, on a riverbank or in a school garden. What you need is a method to look carefully and take notes you can compare later.

## Choose a fixed stretch and time

Pick a short route, about 100 to 200 meters, that you can repeat. Decide how long you'll observe, for example 20 minutes, and stick to it. If you use the same stretch and the same time on your next visit, your notes will be comparable: any difference you find will be due to the place, not to how long you looked.

## Observe in layers

A common mistake is looking only at eye level. Split your attention into layers:

- Ground: leaf litter, fungi, insects, tracks and seeds.
- Understory: low plants, shrubs and spider webs.
- Trunks: mosses, lichens, ants and holes.
- Canopy: the treetops, with their birds, flowers and fruit.

Spend a few minutes on each layer and write down at least one thing for each.

## You don't need to know the name of everything

If you don't know the species, describe it: "shiny black beetle, the size of a fingernail, on a fallen log". To compare diversity between two visits, counting how many different kinds you found matters more than knowing their names. You can give them your own labels, like "orange fungus 1", and use them consistently.

> Tip: a photo with something for scale, like your hand or a coin, helps a lot when you later try to identify something with a field guide or with someone's help.

## Compare two visits

With your notes from two different days, answer:

1. How many different kinds did you find on each visit?
2. What showed up on one visit and not the other?
3. What changed in the conditions: time of day, weather, moisture?

With little data you can't draw big conclusions, and that's fine. The goal is to train your eye and ask better questions for the next outing.

## Observe without disturbing

Don't lift rocks or logs without putting them back as they were, don't chase animals and don't pull up plants to see them better. A good observation leaves the place just as you found it.`]
    },
    {
        id: 'leer-el-paisaje', topic: 'campo', image: 'gente-mirador', alt: ['Persona mirando un bosque desde un mirador', 'Person looking over a forest from a viewpoint'], course: 'sendero', date: '2026-11-26',
        es: ['Pistas para leer el paisaje', 'La pendiente, el agua, la luz y la vegetación cuentan la historia de un lugar. Aprende a reconocer esas señales desde el sendero.', `Un paisaje no es solo un fondo bonito: es el resultado de procesos que siguen ocurriendo. El agua corre hacia abajo, la luz llega de forma distinta a cada rincón y las plantas crecen donde las condiciones les favorecen. Con un poco de práctica, puedes leer esas señales mientras caminas.

## Empieza por la forma del terreno

Antes de fijarte en los detalles, mira el conjunto. ¿Dónde están las partes altas y las bajas? ¿Hay laderas empinadas o el terreno es plano? Haz un croquis rápido con flechas que indiquen hacia dónde baja el terreno. Ese dibujo será la base para entender todo lo demás.

## Sigue el recorrido del agua

El agua siempre busca el camino más bajo. Aunque no esté lloviendo, deja pistas:

- Surcos o canales pequeños en el suelo.
- Hojarasca acumulada en un mismo punto, como una pequeña presa.
- Zonas donde la tierra está desnuda o se ven raíces expuestas.
- Musgo abundante o suelo más oscuro en las partes bajas.

Marca en tu croquis por dónde crees que corre el agua y anota qué pista te hizo pensarlo.

## Compara la luz y la sombra

Elige dos puntos cercanos: uno abierto, con sol directo, y otro bajo los árboles. Compara en tu cuaderno:

1. Qué plantas hay en cada uno y qué tan altas son.
2. Si el suelo se ve seco o húmedo.
3. Si hay más o menos hojarasca.

Lo más probable es que encuentres diferencias claras a pocos metros de distancia. Esas diferencias explican por qué un mismo sendero puede tener ambientes tan distintos.

> Consejo: la misma comparación hecha en la mañana y en la tarde puede darte resultados diferentes. Anota siempre la hora.

## Busca señales de cambio

El paisaje también guarda historia. Un árbol caído abre un claro donde crecen plantas nuevas; un borde recto en la vegetación puede indicar un antiguo potrero o un camino; una cerca vieja puede marcar un uso del suelo que ya no existe. Pregúntate qué pasó ahí antes y qué evidencias apoyan tu idea.

## Junta las piezas

Al final del recorrido, mira tu croquis y escribe dos o tres frases que expliquen el lugar: dónde se acumula el agua, dónde hay más sombra y cómo cambia la vegetación. No tiene que ser perfecto. Lo importante es que cada frase esté respaldada por algo que observaste.`],
        en: ['Clues for reading a landscape', 'Slope, water, light and vegetation tell the story of a place. Learn to recognize those clues from the trail.', `A landscape is not just a pretty backdrop: it's the result of processes that are still happening. Water runs downhill, light reaches each corner differently and plants grow where conditions favor them. With a little practice, you can read those signs as you walk.

## Start with the shape of the land

Before looking at the details, look at the whole. Where are the high and low parts? Are there steep slopes, or is the ground flat? Make a quick sketch with arrows showing which way the land goes down. That drawing will be the basis for understanding everything else.

## Follow the water

Water always looks for the lowest path. Even when it isn't raining, it leaves clues:

- Small grooves or channels in the ground.
- Leaf litter piled up in one spot, like a tiny dam.
- Patches of bare soil or exposed roots.
- Plenty of moss, or darker soil, in low areas.

Mark on your sketch where you think the water runs and note which clue made you think so.

## Compare light and shade

Choose two nearby spots: one open, in direct sun, and one under the trees. Compare in your notebook:

1. Which plants grow in each and how tall they are.
2. Whether the ground looks dry or damp.
3. Whether there is more or less leaf litter.

You'll most likely find clear differences just a few meters apart. Those differences explain why a single trail can have such different environments.

> Tip: the same comparison made in the morning and in the afternoon can give you different results. Always write down the time.

## Look for signs of change

The landscape also keeps a record of its past. A fallen tree opens a gap where new plants grow; a straight edge in the vegetation may point to an old pasture or road; an old fence may mark a land use that no longer exists. Ask yourself what happened there before and what evidence supports your idea.

## Put the pieces together

At the end of the walk, look at your sketch and write two or three sentences explaining the place: where water collects, where there is more shade and how the vegetation changes. It doesn't have to be perfect. What matters is that each sentence is backed by something you observed.`]
    },
    {
        id: 'preparar-gira-educativa', topic: 'educacion', image: 'gente-docentes', alt: ['Grupo leyendo un mapa antes de una gira', 'Group reading a map before a field trip'], date: '2026-11-19',
        es: ['Cómo preparar una gira educativa alrededor de una pregunta', 'Una buena gira no es un paseo con actividades sueltas. Si la diseñas alrededor de una pregunta, el grupo observa, compara y saca sus propias conclusiones.', `Muchas giras educativas se parecen a un paseo: el grupo camina, escucha explicaciones y vuelve. Se pasa bien, pero al día siguiente queda poco. Cuando la salida gira alrededor de una pregunta que los estudiantes pueden investigar por sí mismos, todo cambia: observan con un propósito y regresan con algo que decir.

## Escoge una pregunta que se pueda observar

Una buena pregunta para una gira cumple tres condiciones: se puede responder con lo que se ve en el lugar, se puede trabajar en el tiempo disponible y no tiene una respuesta obvia. Por ejemplo:

- ¿En qué parte del recorrido hay más cobertura vegetal, y por qué?
- ¿Dónde encontramos más tipos de insectos: en la sombra o al sol?
- ¿Qué señales muestran por dónde pasa el agua cuando llueve?

Evita las preguntas que se responden con una búsqueda en internet, como «¿cuál es el árbol más alto del país?».

## Prepara antes de salir

1. Visita el lugar con anticipación, si puedes, y confirma que la pregunta tiene sentido ahí.
2. Divide al grupo en equipos pequeños, de tres o cuatro personas, con una tarea para cada quien: quien anota, quien mide, quien toma fotos y quien controla el tiempo.
3. Prepara una hoja de registro sencilla, igual para todos los equipos, para que después se puedan comparar los datos.
4. Revisa la seguridad: permisos, transporte, botiquín, contactos de emergencia y el pronóstico del tiempo.

## Durante la gira

Presenta la pregunta al llegar, no antes, para que el lugar despierte la curiosidad. Da tiempos claros y avisa cuando falten cinco minutos. Tu papel es acompañar y preguntar, no dar respuestas: «¿Qué te hace pensar eso?» o «¿Cómo lo podrías comprobar?» funcionan mejor que una explicación.

> Consejo: guarda al menos 15 minutos al final, todavía en el lugar, para que los equipos comparen lo que encontraron. Las mejores conversaciones suelen pasar ahí.

## Al volver al aula

Pide a cada equipo que presente su respuesta y la evidencia que la respalda. Anota en la pizarra en qué coinciden y en qué no. Las diferencias son valiosas: muestran que la pregunta tenía más de una respuesta, o que hace falta otra salida para resolverla. Termina con una pregunta nueva que haya surgido en la gira; así la próxima salida ya tiene un punto de partida.`],
        en: ['How to plan a school field trip around one question', 'A good field trip isn’t a walk with scattered activities. Build it around a question and the group will observe, compare and reach their own conclusions.', `Many school field trips feel like an outing: the group walks, listens to explanations and goes home. It's fun, but little sticks the next day. When the trip revolves around a question students can investigate themselves, everything changes: they observe with a purpose and come back with something to say.

## Choose a question that can be observed

A good field-trip question meets three conditions: it can be answered with what's visible on site, it can be worked on in the time available and it doesn't have an obvious answer. For example:

- Where along the route is there more plant cover, and why?
- Where do we find more kinds of insects: in the shade or in the sun?
- What signs show where water flows when it rains?

Avoid questions that can be answered with an internet search, like "what is the tallest tree in the country?".

## Prepare before you go

1. Visit the place beforehand if you can, and check that the question makes sense there.
2. Split the group into small teams of three or four, with a job for each person: note-taker, measurer, photographer and timekeeper.
3. Prepare a simple recording sheet, the same for every team, so the data can be compared afterwards.
4. Check safety: permits, transport, first-aid kit, emergency contacts and the weather forecast.

## During the trip

Present the question when you arrive, not before, so the place sparks curiosity. Give clear time limits and announce when five minutes are left. Your role is to accompany and ask, not to give answers: "What makes you think that?" or "How could you check it?" work better than an explanation.

> Tip: save at least 15 minutes at the end, still on site, for teams to compare what they found. The best conversations often happen there.

## Back in the classroom

Ask each team to present their answer and the evidence behind it. Write on the board where they agree and where they don't. Differences are valuable: they show the question had more than one answer, or that another trip is needed to settle it. Finish with a new question that came up during the trip, so the next outing already has a starting point.`]
    },
    {
        id: 'salida-de-campo-segura', topic: 'habilidades', image: 'gente-sendero', alt: ['Grupo caminando por un sendero con mochilas', 'Group walking along a trail with backpacks'], course: 'campo', date: '2026-11-12',
        es: ['Lista para una salida de campo segura', 'Qué revisar antes, durante y después de salir al campo, ya sea sin compañía o con un grupo. Una lista práctica para que la única sorpresa sea lo que observes.', `Una salida de campo bien preparada se disfruta más y se aprende más. La mayoría de los problemas, como perderse, quedarse sin agua o mojarse sin abrigo, se evitan con unos minutos de preparación. Esta lista te sirve tanto si sales sin compañía como si llevas un grupo.

## Antes de salir

- [ ] Revisa el pronóstico del tiempo y la hora a la que oscurece.
- [ ] Infórmate sobre el lugar: si necesitas permiso, los horarios, si se cobra la entrada y si hay zonas cerradas.
- [ ] Cuéntale a alguien a dónde vas, por dónde vas a ir y a qué hora piensas volver.
- [ ] Carga el teléfono y, si puedes, lleva una batería extra. No cuentes con tener señal.
- [ ] Si vas con un grupo, ten a mano la lista de participantes, sus contactos de emergencia y cualquier condición de salud que debas conocer.

## Qué llevar

- [ ] Agua suficiente para todo el recorrido, y un poco más.
- [ ] Algo de comer que no se dañe con el calor.
- [ ] Ropa para la lluvia y una capa de abrigo, aunque el día empiece soleado.
- [ ] Calzado cerrado con buen agarre.
- [ ] Protector solar, gorra y repelente.
- [ ] Un botiquín básico y tus medicamentos personales.
- [ ] Tu cuaderno de campo, un lápiz y una bolsa para protegerlo.

## Durante el recorrido

Quédate en los senderos marcados y, si vas con un grupo, define puntos de reunión. Cuenta a las personas al salir, en cada parada y al volver. Mantén un ritmo que pueda seguir la persona más lenta y haz pausas para tomar agua.

> Importante: si el tiempo cambia de golpe, por ejemplo con una tormenta eléctrica o si un río empieza a crecer, lo correcto es regresar. La observación puede esperar a otro día.

## Cuidado con dónde pones las manos

Observa a los animales desde lejos, no les des comida y no intentes tocarlos. Revisa dónde pones las manos y los pies, sobre todo al apartar hojarasca, al pasar sobre troncos o al sentarte a descansar.

## Al volver

- [ ] Confirma que todas las personas regresaron.
- [ ] Avisa a quien sabía de tu salida.
- [ ] Revisa si alguien tiene picaduras, raspones o garrapatas.
- [ ] Anota en tu cuaderno qué funcionó y qué cambiarías: esa nota hará mejor tu próxima salida.`],
        en: ['Checklist for a safe field outing', 'What to check before, during and after heading out, whether you go on your own or with a group. A practical list so the only surprise is what you observe.', `A well-prepared field outing is more enjoyable and you learn more. Most problems, like getting lost, running out of water or getting soaked without a jacket, can be avoided with a few minutes of preparation. This list works whether you go on your own or lead a group.

## Before you go

- [ ] Check the weather forecast and what time it gets dark.
- [ ] Find out about the place: whether you need a permit, opening hours, entrance fees and closed areas.
- [ ] Tell someone where you're going, which route you'll take and when you plan to be back.
- [ ] Charge your phone and bring a spare battery if you can. Don't count on having signal.
- [ ] If you're with a group, keep the list of participants, their emergency contacts and any health conditions you should know about at hand.

## What to bring

- [ ] Enough water for the whole route, plus a little extra.
- [ ] Snacks that won't spoil in the heat.
- [ ] Rain gear and a warm layer, even if the day starts sunny.
- [ ] Closed shoes with good grip.
- [ ] Sunscreen, a cap and insect repellent.
- [ ] A basic first-aid kit and your personal medication.
- [ ] Your field notebook, a pencil and a bag to protect it.

## On the trail

Stay on marked trails and, if you're with a group, agree on meeting points. Count people when you set out, at every stop and when you return. Keep a pace the slowest person can follow and take water breaks.

> Important: if the weather changes suddenly, for example with a thunderstorm or a river starting to rise, the right call is to turn back. The observation can wait for another day.

## Watch where you put your hands

Observe animals from a distance, don't feed them and don't try to touch them. Check where you put your hands and feet, especially when moving leaf litter, stepping over logs or sitting down to rest.

## When you get back

- [ ] Make sure everyone is back.
- [ ] Let the person who knew about your outing know.
- [ ] Check for bites, scrapes or ticks.
- [ ] Write in your notebook what worked and what you'd change: that note will make your next outing better.`]
    }
];

// Una línea de lista: «- texto» (viñeta) o «1. texto» (paso numerado).
const BULLET = /^[-•]\s+/;
// «- [ ] texto»: un punto para marcar. Una «x» entre los corchetes también vale, pero no lo deja marcado: eso lo decide quien lee.
const CHECK = /^[-•]\s+\[[ xX]?\]\s+/;
const NUMBER = /^\d{1,2}[.)]\s+/;
const NOTE = /^>\s?/;
// Una imagen: «[imagen: nombre]» o «[imagen: nombre | pie de foto]». El nombre es el de la imagen en el
// panel (minúsculas, números y guiones), así que solo puede apuntar a ./media/<nombre>.jpg.
const IMAGE = /^\[(?:imagen|image):\s*([a-z0-9]+(?:-[a-z0-9]+)*)\s*(?:\|\s*(.*?)\s*)?\]$/i;
const kindOf = (line) => (IMAGE.test(line) ? 'image' : CHECK.test(line) ? 'check' : BULLET.test(line) ? 'ul' : NUMBER.test(line) ? 'ol' : NOTE.test(line) ? 'note' : 'p');

// Texto del panel → secciones [subtítulo, bloques[]] del artículo. Un bloque es un párrafo (texto) o
// { list: 'ul' | 'ol' | 'check', items }, { note: texto } o { image: nombre, caption }. Nunca devuelve HTML: quien lo muestra escapa el texto.
export function parseBody(text) {
    const sections = [];
    let current = null;
    const add = (block) => {
        if (!current) { current = ['', []]; sections.push(current); }
        current[1].push(block);
    };
    for (const chunk of String(text ?? '').replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
        const lines = chunk.split('\n').map((line) => line.trim()).filter(Boolean);
        if (lines[0]?.startsWith('## ')) {
            current = [lines.shift().slice(3).trim(), []];
            sections.push(current);
        }
        // Líneas seguidas del mismo tipo forman un bloque: varias «- » son una lista, varias de texto un párrafo.
        let group = null;
        for (const line of lines) {
            const kind = kindOf(line);
            // Cada imagen es un bloque aparte, aunque haya dos seguidas.
            if (group?.kind === kind && kind !== 'image') group.lines.push(line);
            else {
                if (group) add(toBlock(group));
                group = { kind, lines: [line] };
            }
        }
        if (group) add(toBlock(group));
    }
    return sections;
}

function toBlock({ kind, lines }) {
    if (kind === 'image') {
        const [, name, caption] = lines[0].match(IMAGE);
        return { image: name.toLowerCase(), caption: caption ?? '' };
    }
    if (kind === 'check') return { list: 'check', items: lines.map((line) => line.replace(CHECK, '')) };
    if (kind === 'ul') return { list: 'ul', items: lines.map((line) => line.replace(BULLET, '')) };
    if (kind === 'ol') return { list: 'ol', items: lines.map((line) => line.replace(NUMBER, '')) };
    if (kind === 'note') return { note: lines.map((line) => line.replace(NOTE, '')).join(' ') };
    return lines.join(' ');
}

// Todo el texto de un bloque (para contar palabras y buscar).
export const blockText = (block) => (typeof block === 'string' ? block : block.note ?? (block.image !== undefined ? block.caption : block.items.join(' ')));

// «Fuentes» del artículo: una por línea. Cada fuente es una lista de partes en el orden en que se
// escribieron: textos y { url }. Solo http y https son enlaces; lo demás queda como texto normal.
// Tampoco devuelve HTML: quien lo muestra escapa cada parte.
const LINK = /https?:\/\/[\p{L}\p{N}][^\s<>"«»“”]*/giu;
export const parseSources = (text) => String(text ?? '').split(/\r\n?|\n/)
    .map((line) => line.trim().replace(BULLET, '').replace(NUMBER, ''))
    .filter(Boolean)
    .map(sourceParts);

function sourceParts(line) {
    const parts = [];
    let from = 0;
    for (const { 0: match, index } of line.matchAll(LINK)) {
        const url = withoutEnding(match);
        if (index > from) parts.push(line.slice(from, index));
        parts.push({ url });
        from = index + url.length;
    }
    if (from < line.length) parts.push(line.slice(from));
    return parts;
}

// El punto, la coma o el paréntesis que cierran la frase no son parte de la dirección; el paréntesis de
// «…/Tangara_(ave)» sí, porque la dirección también lo abre.
function withoutEnding(match) {
    const url = match.replace(/[.,;:!?'’]+$/, '');
    const extra = [['(', ')'], ['[', ']']].some(([open, close]) => url.endsWith(close) && url.split(close).length > url.split(open).length);
    return extra ? withoutEnding(url.slice(0, -1)) : url;
}
