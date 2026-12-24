// Contraseñas fáciles de dictar por teléfono: cuatro palabras cortas y cuatro cifras («cedar-lake-otter-moon-4827»), en el
// idioma del panel. El azar es el criptográfico del navegador. Con estas listas hay unas 2^46 combinaciones, y el acceso
// admite 8 intentos cada 15 minutos.
import { tr } from './language.js';

// Palabras comunes, sin acentos ni letras dudosas, de 3 a 8 letras.
const WORDS = tr(
    'abeja abril aceite aguja aldea alfombra almendra ancla anillo antena arena armario arpa arroz artista atlas avena avispa azul bahia balsa bambu banco barco barro bastón bicicleta blusa boca bolsa bondad bosque bota botella brisa broma brote bufanda buque caballo cabra cacao cactus cadena calma calle camello camino campana campo canasta canela canoa canto carbono carpa carta casa cascada castor catedral cedro cereal cereza cinco cinta ciudad clima cobre coco cofre cometa concha conejo copa coral corcho corona correo corteza cosecha costa cráter cuaderno cuarzo cuento cuerda danza dedo delfin desierto diamante dibujo domingo dulce duna durazno eco elefante enero escuela espejo espiga espuma estrella faro febrero fiesta flauta flor foca fresa fruta fuego fuente gato girasol globo golfo gorra gota grillo gris grulla guante guitarra helado hoja hormiga iguana isla jardin jirafa junio ladera ladrillo lago lampara lana lancha laurel lava leche leopardo libro lima limón linterna lince llama lluvia lobo loro lunes luna lupa madera maleta mango manta manzana mapa mar marea marfil mariposa marmol marzo mayo melon menta mercado mesa metal miel mono montaña monte mosaico motor mundo museo musgo naranja nido nieve noche norte nube nuez número oasis oliva onda ópera orilla oro oso otoño oveja paleta palma paloma pan panda pantera papel parque pasto patio pato pelicano pera perla perro piano piedra pila pimienta pino pinza pintura pirata pista planeta plata playa plaza pluma polen pomelo pradera primo prisma puente puerta puerto puma queso quinta radio rama ramo rana raqueta rayo regla reloj remo resina retrato roble roca rojo rombo rosa rueda sábado sal salsa salto sandia sapo selva semilla sendero sierra sofá sol sombra sopa sur tabla tambor tango tapete tarde taza techo tejado templo tierra tigre tinta tomate torre tortuga trigo trompeta tronco trueno tucan tulipan tunel turquesa uva valle vaso vela velero venado ventana verano verde viento violeta violín volcan yate yogur zafiro zorro',
    'acorn album amber anchor apple april arrow aspen atlas attic autumn badge baker bamboo banjo barn basil basket beach beaver bench berry birch blanket bonus book bottle branch bread breeze brick bridge bronze brook brush bucket button cabin cable cactus camel camera camp candle canoe canyon carbon carpet carrot castle cedar chalk cherry circle citrus clay cliff clock cloud clover coast cobalt coffee comet compass copper coral corner cotton cousin crane crater creek cricket crystal cup daisy dance dawn desert diary dinner dolphin donkey drum dune eagle earth east echo elbow ember engine evening fabric falcon family farmer feather fern ferry field finch fire flag flute forest fossil fox friday frog frost galaxy garden garlic gecko ginger glass globe gold grape grass green guitar hammer harbor harvest hazel helmet hill honey horse house iguana ink island ivory jacket jaguar jazz jelly jungle kayak kettle kitchen kite ladder lake lamp lantern laptop laurel lava lemon letter lily lime lion lizard llama lunar magnet mango maple marble march market meadow melon metal meteor milk mint mirror monday monkey moon moss motor mountain museum music napkin nature nest night north number oak oasis ocean olive onion opera orange orchid otter owl paddle panda panther paper parrot path peach pebble pelican pencil pepper piano picnic pilot pine planet plaza plum pocket pond poppy potato puma pumpkin puzzle quartz rabbit radio rain raven ribbon river robin rocket rope rose saddle salad salmon sand saturn scarf school shell silver sky sloth snow socks soup south spider spoon spring squid star stone storm summer sunday sunset swan table tango tiger timber toast tomato torch toucan tower trail train travel tree tulip tunnel turtle valley velvet violet violin volcano wagon walnut water west whale wheat willow window winter wolf wood yellow yogurt zebra'
);

const plain = (word) => word.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Solo las que se escriben igual que suenan en cualquier teclado (sin «ñ») y de largo cómodo.
export const wordList = [...new Set(WORDS.split(/\s+/).filter((word) => !/ñ/.test(word)).map(plain))].filter((word) => /^[a-z]{3,8}$/.test(word));

// Entero al azar entre 0 y `limit` - 1, todos con la misma probabilidad (se descartan los que sobran al repartir).
export function randomBelow(limit) {
    const top = Math.floor(2 ** 32 / limit) * limit;
    const [value] = crypto.getRandomValues(new Uint32Array(1));
    return value < top ? value % limit : randomBelow(limit);
}

export function newPassphrase() {
    const chosen = new Set();
    while (chosen.size < 4) chosen.add(wordList[randomBelow(wordList.length)]);
    return [...chosen, String(randomBelow(10000)).padStart(4, '0')].join('-');
}
