# Estilo de los dibujos

Los dibujos del sitio son **papel recortado, por capas**. Los tres salen de las mismas piezas, en [`site/js/arte-solara.js`](../../site/js/arte-solara.js):

| Dibujo | Dónde sale | Archivo |
|---|---|---|
| El volcán y los potreros | Pie de todas las páginas | `site/js/pie-vivo.js` |
| El sendero en el bosque | Portada | `site/js/hero-bosque.js` |
| El campamento | Organizaciones | `site/js/hero-campamento.js` |

El pie es la referencia: si un dibujo nuevo no parece de la misma mano que el pie, se corrige el dibujo nuevo.

## Reglas

1. **Colores.** Solo los de `PALETTE`. No se escriben verdes ni cafés sueltos en cada dibujo; si falta uno, se agrega ahí para los cuatro modos.
2. **Papel.** Cada capa lleva su color, un borde iluminado arriba y una sombra suave sobre lo de atrás (`cut`). Sin grano, sin contornos negros y sin degradados dentro de una forma: los degradados son solo para la luz.
3. **Suelo.** Lomas de borde ondulado, una sobre otra. Vistas desde arriba las hace `terraces`.
4. **Árboles.** Copa con nueve picos, centro más claro y un triángulo de brillo (`crown`). La luz viene siempre de arriba a la izquierda.
5. **Cielo.** En el pie, nubes de cuadros con esquinas cortadas, sol de cuadros girados y luna de lados rectos: sin círculos. Las lapas rojas (`bird`) salen solo de día.
6. **Personas y animales.** En cuadritos: bloques de color, sin curvas ni rostro. Las personas son el mismo grupo de seis (`PEOPLE`) con chaqueta en dos tonos, mochila y cabeza cuadrada; vistas de lado (pie) quien guía lleva sombrero. Las vacas siguen la misma regla.
7. **Sendero.** Tierra con borde más oscuro y huella más clara (`path`).

## Los cuatro modos

| Modo | Momento | Qué hay en el aire | El cursor |
|---|---|---|---|
| Claro | De día | Nubes, sol y lapas | Mueve los árboles |
| Café | De día, temporada seca | Polvo | Mueve los árboles y aparta el polvo |
| Verde | De noche | Linternas y luciérnagas | Alumbra |
| Negro | Noche cerrada | Linternas y luciérnagas | Alumbra |

## Para hacer un dibujo nuevo

1. Toma `PALETTE[modeName()]` y pinta por capas, de atrás hacia delante, con `cut`.
2. Dibuja una sola vez lo que no se mueve y repite solo lo que sí.
3. Respeta «Detener animaciones» (`calm`, en `motion.js`): un solo cuadro quieto.
4. Si va detrás de un texto, termina con `textVeil` para que se lea.
5. Es decoración: lleva `aria-hidden="true"`, y con contraste alto y en el celular queda una foto o un fondo liso.
6. Agrega su prueba en `tests/e2e/publico.spec.mjs`.
