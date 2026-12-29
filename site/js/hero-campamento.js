// El campamento de la portada, visto desde arriba: la fogata, las 14 personas, la camper, las tiendas y el bosque alrededor. Es el dibujo que eligió
// el equipo (solara_field_school_basecamp_interactive_landing_page.html), con sus mismas formas, medidas, colores y velocidades: no se rediseña.
// Aquí solo se conecta con el sitio: sus cuatro ambientes son los modos de color, y respeta el idioma y «Reducir animaciones».
// Es decoración: el texto y los botones son HTML normal. En el celular y con contraste alto queda la foto (hero-campamento.css).
import { calm } from './motion.js';

function drawCamp(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });
    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = 1;
    let smoothScroll = window.scrollY || 0;
    const lerp = (a, b, k) => a + (b - a) * k;
    const pointer = { active: false, lastMove: 0, tx: width * 0.62, ty: height * 0.48, x: width * 0.62, y: height * 0.48 };

    // dark: de noche. black: noche cerrada, manda la fogata. brown: temporada seca, con polvo. light: de día.
    // veil, side y ends: la sombra detrás del texto, de izquierda a derecha y de arriba a abajo. De día tapa un poco más que en el original, para que el texto se lea.
    const MODES = {
        dark: {
            veil: '16, 24, 21', side: [[0, 0.9], [0.36, 0.68], [0.62, 0.16], [0.84, 0]], ends: [[0, 0.48], [0.24, 0], [0.76, 0], [1, 0.72]],
            bg: [20, 31, 27],
            clearing: [36, 56, 48],
            darkVeil: 0.08,
            hazeAlpha: 0.0,
            haze: [20, 31, 27],
            skyAlpha: 0.0,
            fireBoost: 1.0,
            bulbBoost: 1.0,
            spotAlpha: 0.28,
            spotScale: 0.34,
            shadowAlpha: 0.28,
            streamCol: '#244A54',
            streamHl: 'rgba(168, 203, 185, 0.26)',
        },
        black: {
            veil: '4, 6, 5', side: [[0, 0.94], [0.36, 0.78], [0.62, 0.28], [0.84, 0.12]], ends: [[0, 0.68], [0.24, 0], [0.76, 0], [1, 0.86]],
            bg: [7, 10, 9],
            clearing: [15, 22, 19],
            darkVeil: 0.50,
            hazeAlpha: 0.0,
            haze: [7, 10, 9],
            skyAlpha: 0.0,
            fireBoost: 1.68,
            bulbBoost: 1.6,
            spotAlpha: 0.54,
            spotScale: 0.30,
            shadowAlpha: 0.36,
            streamCol: '#12262C',
            streamHl: 'rgba(217, 238, 146, 0.14)',
        },
        brown: {
            dust: true, veil: '38, 28, 19', side: [[0, 0.88], [0.36, 0.66], [0.62, 0.18], [0.84, 0]], ends: [[0, 0.45], [0.24, 0], [0.76, 0], [1, 0.74]],
            bg: [42, 32, 22],
            clearing: [92, 71, 49],
            darkVeil: 0.04,
            hazeAlpha: 0.24,
            haze: [156, 120, 82],
            skyAlpha: 0.0,
            fireBoost: 1.22,
            bulbBoost: 1.2,
            spotAlpha: 0.36,
            spotScale: 0.36,
            shadowAlpha: 0.26,
            streamCol: '#4B4737',
            streamHl: 'rgba(243, 223, 159, 0.22)',
        },
        light: {
            day: true, veil: '235, 243, 246', side: [[0, 0.92], [0.38, 0.88], [0.5, 0.5], [0.64, 0.12], [0.84, 0]], ends: [[0, 0.56], [0.26, 0], [0.76, 0], [1, 0.84]],
            bg: [122, 162, 132],
            clearing: [152, 186, 134],
            darkVeil: 0.0,
            hazeAlpha: 0.05,
            haze: [224, 240, 248],
            skyAlpha: 0.82,
            fireBoost: 0.38,
            bulbBoost: 0.22,
            spotAlpha: 0.22,
            spotScale: 0.38,
            shadowAlpha: 0.22,
            streamCol: '#69A8C6',
            streamHl: 'rgba(243, 245, 237, 0.52)',
        },
    };
    const mode = () => (MODES[document.documentElement.dataset.theme] ? document.documentElement.dataset.theme : 'dark');
    let look = MODES[mode()];

    // Copa de árbol geométrica, dibujada una sola vez.
    function createTreeSprite(outerHex, innerHex, highlightHex) {
        const s = 128;
        const c = document.createElement('canvas');
        c.width = s;
        c.height = s;
        const g = c.getContext('2d');
        const cx = s / 2;
        const cy = s / 2;
        const spikes = 8;

        g.fillStyle = outerHex;
        g.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
            const r = i % 2 === 0 ? 54 : 38;
            const a = (i * Math.PI) / spikes;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            i === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
        }
        g.closePath();
        g.fill();

        g.fillStyle = innerHex;
        g.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
            const r = i % 2 === 0 ? 36 : 25;
            const a = (i * Math.PI) / spikes + 0.2;
            const px = cx + Math.cos(a) * r;
            const py = cy + Math.sin(a) * r;
            i === 0 ? g.moveTo(px, py) : g.lineTo(px, py);
        }
        g.closePath();
        g.fill();

        g.fillStyle = highlightHex;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + 22, cy - 12);
        g.lineTo(cx + 8, cy - 26);
        g.closePath();
        g.fill();

        return c;
    }

    const treeSprites = [
        createTreeSprite('#0E443B', '#186154', 'rgba(168,203,185,0.28)'),
        createTreeSprite('#1F3631', '#2B4E46', 'rgba(217,238,146,0.18)'),
        createTreeSprite('#0B3831', '#145246', 'rgba(168,203,185,0.24)'),
    ];

    // Lo que se reparte por la escena
    let trees = [];
    let particles = [];
    let embers = [];

    // Centro del campamento: a la derecha, para dejar libre el texto
    function getCampCenter() {
        return {
            x: width < 768 ? width * 0.52 : width * 0.63,
            y: height * 0.50,
            scale: Math.min(1.08, Math.max(0.62, Math.min(width / 1180, height / 760))),
        };
    }

    function populateScene() {
        trees = [];
        const camp = getCampCenter();
        const count = width < 768 ? 22 : 34;
        for (let i = 0; i < count; i++) {
            const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
            const rx = (width < 768 ? 220 : 355) + Math.random() * 190;
            const ry = (width < 768 ? 215 : 290) + Math.random() * 150;
            trees.push({
                x: camp.x + Math.cos(angle) * rx,
                y: camp.y + Math.sin(angle) * ry,
                scale: 0.72 + Math.random() * 0.82,
                rot: Math.random() * Math.PI * 2,
                depth: 0.16 + Math.random() * 0.24,
                sprite: treeSprites[i % treeSprites.length],
            });
        }

        // Luciérnagas, polvo o polen, según el modo
        particles = [];
        const pCount = width < 768 ? 36 : 68;
        for (let i = 0; i < pCount; i++) {
            particles.push({
                x: Math.random() * width,
                y: Math.random() * height,
                vx: 0.18 + Math.random() * 0.45,
                vy: -0.2 + Math.random() * 0.4,
                size: 1.2 + Math.random() * 2.1,
                phase: Math.random() * Math.PI * 2,
            });
        }

        // Chispas de la fogata
        embers = [];
        for (let i = 0; i < 24; i++) {
            embers.push({
                life: Math.random(),
                speed: 0.28 + Math.random() * 0.35,
                angle: Math.random() * Math.PI * 2,
                spread: 14 + Math.random() * 34,
                size: 1.2 + Math.random() * 2.0,
            });
        }
    }

    // Arroyo en la esquina de arriba a la derecha
    function drawStream(t) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(width * 0.72, -20);
        ctx.lineTo(width * 0.82, height * 0.10);
        ctx.lineTo(width * 0.90, height * 0.22);
        ctx.lineTo(width + 30, height * 0.28);
        ctx.lineTo(width + 30, height * 0.14);
        ctx.lineTo(width * 0.92, height * 0.08);
        ctx.lineTo(width * 0.85, -20);
        ctx.closePath();
        ctx.fillStyle = look.streamCol;
        ctx.fill();

        // Brillos del agua
        ctx.strokeStyle = look.streamHl;
        ctx.lineWidth = 2;
        const shift = (t * 18) % 36;
        ctx.beginPath();
        ctx.moveTo(width * 0.78 + shift * 0.3, 18 + shift * 0.4);
        ctx.lineTo(width * 0.82 + shift * 0.3, 46 + shift * 0.4);
        ctx.moveTo(width * 0.88 + shift * 0.25, height * 0.12 + shift * 0.2);
        ctx.lineTo(width * 0.93 + shift * 0.25, height * 0.15 + shift * 0.2);
        ctx.stroke();
        ctx.restore();
    }

    // Sendero de piedras planas
    function drawSteppingStones() {
        const stones = [
            { x: -245, y: 120, w: 22, h: 14, r: -0.3 },
            { x: -214, y: 108, w: 18, h: 12, r: 0.2 },
            { x: -184, y: 96,  w: 20, h: 13, r: -0.15 },
            { x: -158, y: 86,  w: 16, h: 11, r: 0.35 },
            { x: 16,   y: 128, w: 21, h: 13, r: 0.12 },
            { x: 24,   y: 158, w: 19, h: 12, r: -0.22 },
            { x: 34,   y: 188, w: 22, h: 14, r: 0.08 },
            { x: 46,   y: 220, w: 18, h: 12, r: -0.18 },
        ];
        ctx.save();
        for (let i = 0; i < stones.length; i++) {
            const s = stones[i];
            ctx.save();
            ctx.translate(s.x, s.y);
            ctx.rotate(s.r);
            ctx.fillStyle = 'rgba(0,0,0,0.18)';
            ctx.fillRect(-s.w / 2 + 2, -s.h / 2 + 2, s.w, s.h);
            ctx.fillStyle = look.day ? '#B9B5A5' : '#6A6E68';
            ctx.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
            ctx.fillStyle = 'rgba(243,245,237,0.16)';
            ctx.fillRect(-s.w / 2, -s.h / 2, s.w * 0.6, s.h * 0.45);
            ctx.restore();
        }
        ctx.restore();
    }

    // Troncos caídos
    function drawFallenLog(x, y, rot, len) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(0,0,0,0.22)';
        ctx.fillRect(-len / 2 + 3, -7 + 3, len, 14);
        ctx.fillStyle = '#5C4430';
        ctx.fillRect(-len / 2, -7, len, 14);
        ctx.fillStyle = '#7A5E43';
        ctx.fillRect(-len / 2, -7, len, 5);
        // Musgo
        ctx.fillStyle = look.dust ? '#7D7B4A' : '#3C7A57';
        ctx.fillRect(-len * 0.25, -8, len * 0.22, 8);
        ctx.fillRect(len * 0.14, -6, len * 0.16, 7);
        ctx.restore();
    }

    // Letrero de madera del sendero
    function drawTrailSign(x, y, rot) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        // Sombra
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.fillRect(-20, -6, 46, 16);
        // Tabla en forma de flecha
        ctx.fillStyle = '#896A4B';
        ctx.beginPath();
        ctx.moveTo(-22, -8);
        ctx.lineTo(18, -8);
        ctx.lineTo(26, 0);
        ctx.lineTo(18, 8);
        ctx.lineTo(-22, 8);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(243,245,237,0.35)';
        ctx.lineWidth = 1;
        ctx.stroke();
        // Texto
        ctx.fillStyle = '#F3F5ED';
        const spanish = document.documentElement.lang === 'es';
        ctx.font = `700 ${spanish ? 7 : 8}px Inter, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(spanish ? 'SENDERO' : 'TRAIL', -1, 0.5);
        ctx.restore();
    }

    // Leña, tocón y hacha
    function drawFirewoodStation(x, y, rot) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);

        // Pila de leña
        const logs = [
            { lx: -18, ly: -8, w: 26 },
            { lx: -16, ly: 0,  w: 24 },
            { lx: -19, ly: 8,  w: 26 },
        ];
        for (let i = 0; i < logs.length; i++) {
            const l = logs[i];
            ctx.fillStyle = 'rgba(0,0,0,0.22)';
            ctx.fillRect(l.lx + 2, l.ly - 2, l.w, 6);
            ctx.fillStyle = i % 2 === 0 ? '#6E5238' : '#896A4B';
            ctx.fillRect(l.lx, l.ly - 3.5, l.w, 6);
        }

        // Tocón
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.arc(20, 4, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#6B4F37';
        ctx.beginPath();
        ctx.arc(18, 2, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#C9A87D';
        ctx.beginPath();
        ctx.arc(18, 2, 7.5, 0, Math.PI * 2);
        ctx.fill();

        // Hacha
        ctx.strokeStyle = '#896A4B';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(15, 2);
        ctx.lineTo(29, -12);
        ctx.stroke();
        ctx.fillStyle = '#B8C1BE';
        ctx.fillRect(12, -2, 7, 5);
        ctx.restore();
    }

    // Mochila y botas junto a la tienda
    function drawGearPair(x, y, rot, packCol) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        // Mochila
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(-6, -5, 14, 12);
        ctx.fillStyle = packCol;
        ctx.fillRect(-7, -6, 13, 10);
        ctx.fillStyle = '#D9EE92';
        ctx.fillRect(-7, -6, 13, 2.5);
        // Botas
        ctx.fillStyle = '#5C4430';
        ctx.fillRect(9, -5, 4, 7);
        ctx.fillRect(14, -4, 4, 7);
        ctx.restore();
    }

    // Perro descansando cerca del calor
    function drawRestingDog(x, y, rot, furCol, earCol, breath) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.scale(1 + breath * 0.03, 1 - breath * 0.02);
        // Sombra
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        ctx.beginPath();
        ctx.ellipse(2, 2, 13, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        // Cuerpo
        ctx.fillStyle = furCol;
        ctx.fillRect(-12, -6, 20, 12);
        // Cabeza
        ctx.fillStyle = furCol;
        ctx.fillRect(6, -5, 8, 8);
        // Orejas
        ctx.fillStyle = earCol;
        ctx.fillRect(6, -7, 4, 4);
        ctx.fillRect(11, -6, 3, 4);
        // Cola
        ctx.fillStyle = earCol;
        ctx.fillRect(-15, -2, 5, 4);
        ctx.restore();
    }

    // Bicicleta apoyada en un árbol
    function drawBicycle(x, y, rot) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        // Ruedas
        ctx.strokeStyle = '#1E2422';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-16, 0); ctx.lineTo(-6, 0);
        ctx.moveTo(6, 0); ctx.lineTo(16, 0);
        ctx.stroke();
        // Marco
        ctx.strokeStyle = '#D9EE92';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-11, 0); ctx.lineTo(0, -4); ctx.lineTo(11, 0);
        ctx.stroke();
        // Manubrio
        ctx.strokeStyle = '#F3F5ED';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(9, -6); ctx.lineTo(11, 6);
        ctx.stroke();
        ctx.restore();
    }

    // Guirnalda de luces, de la camper a un árbol
    function drawStringLights(x1, y1, x2, y2, t, bulbBoost) {
        const sag = 20 + Math.sin(t * 1.1) * 3;
        const cx = (x1 + x2) / 2;
        const cy = (y1 + y2) / 2 + sag;

        ctx.save();
        ctx.strokeStyle = 'rgba(243, 245, 237, 0.25)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.quadraticCurveTo(cx, cy, x2, y2);
        ctx.stroke();

        const count = 8;
        for (let i = 1; i < count; i++) {
            const u = i / count;
            const inv = 1 - u;
            const bx = inv * inv * x1 + 2 * inv * u * cx + u * u * x2;
            const by = inv * inv * y1 + 2 * inv * u * cy + u * u * y2;
            const twinkle = 0.85 + Math.sin(t * 3.5 + i * 1.7) * 0.15;

            if (bulbBoost > 0.08) {
                const halo = ctx.createRadialGradient(bx, by, 1, bx, by, 15 * bulbBoost);
                halo.addColorStop(0, `rgba(255, 230, 150, ${(0.58 * twinkle * Math.min(1, bulbBoost)).toFixed(2)})`);
                halo.addColorStop(1, 'rgba(255, 230, 150, 0)');
                ctx.fillStyle = halo;
                ctx.beginPath();
                ctx.arc(bx, by, 15 * bulbBoost, 0, Math.PI * 2);
                ctx.fill();
            }

            ctx.fillStyle = look.day ? '#F3E3A8' : '#FFF4C8';
            ctx.beginPath();
            ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.restore();
    }

    // Camper con toldo
    function drawCamperVan(x, y, rot, shadowAlpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);

        // Toldo
        ctx.fillStyle = `rgba(0, 0, 0, ${(shadowAlpha * 0.85).toFixed(3)})`;
        ctx.fillRect(-44, 34, 96, 48);

        ctx.fillStyle = look.dust ? '#A4825D' : '#6A9480';
        ctx.beginPath();
        ctx.moveTo(-48, 30);
        ctx.lineTo(48, 30);
        ctx.lineTo(52, 74);
        ctx.lineTo(-52, 74);
        ctx.closePath();
        ctx.fill();

        // Costuras del toldo
        ctx.strokeStyle = 'rgba(243, 245, 237, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-48, 30); ctx.lineTo(52, 74);
        ctx.moveTo(48, 30); ctx.lineTo(-52, 74);
        ctx.stroke();

        // Postes
        ctx.fillStyle = '#F3F5ED';
        ctx.beginPath();
        ctx.arc(-50, 72, 2.8, 0, Math.PI * 2);
        ctx.arc(50, 72, 2.8, 0, Math.PI * 2);
        ctx.fill();

        // Sombra de la camper
        ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
        ctx.fillRect(-66, -24, 152, 66);

        // Enganche y parrilla delantera
        ctx.fillStyle = '#26332F';
        ctx.fillRect(-84, -8, 16, 16);
        ctx.fillStyle = '#896A4B';
        ctx.fillRect(-78, -22, 10, 44);

        // Carrocería
        ctx.fillStyle = '#A8CBB9';
        ctx.beginPath();
        ctx.moveTo(-66, -32);
        ctx.lineTo(66, -32);
        ctx.lineTo(74, -22);
        ctx.lineTo(74, 22);
        ctx.lineTo(66, 32);
        ctx.lineTo(-66, 32);
        ctx.closePath();
        ctx.fill();

        // Costado, que da el volumen
        ctx.fillStyle = '#87AE9B';
        ctx.fillRect(-66, 12, 132, 20);

        // Panel solar del techo
        ctx.fillStyle = '#26332F';
        ctx.fillRect(-44, -20, 78, 32);
        ctx.fillStyle = '#005044';
        ctx.fillRect(-36, -14, 62, 20);

        // Celdas del panel
        ctx.strokeStyle = 'rgba(217, 238, 146, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-16, -14); ctx.lineTo(-16, 6);
        ctx.moveTo(6, -14); ctx.lineTo(6, 6);
        ctx.stroke();

        // Ventilación del techo
        ctx.fillStyle = '#F3F5ED';
        ctx.fillRect(42, -12, 18, 20);

        ctx.restore();
    }

    // Tienda de campaña
    function drawTent(x, y, rot, bodyCol, flyCol, shadowAlpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);

        // Sombra
        ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(-26, -24);
        ctx.lineTo(42, -24);
        ctx.lineTo(48, 34);
        ctx.lineTo(-24, 34);
        ctx.closePath();
        ctx.fill();

        // Paños de la tienda
        ctx.fillStyle = bodyCol;
        ctx.beginPath();
        ctx.moveTo(-34, -28);
        ctx.lineTo(34, -28);
        ctx.lineTo(38, 28);
        ctx.lineTo(-38, 28);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = flyCol;
        ctx.beginPath();
        ctx.moveTo(-34, -28);
        ctx.lineTo(34, -28);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
        ctx.beginPath();
        ctx.moveTo(34, -28);
        ctx.lineTo(38, 28);
        ctx.lineTo(0, 0);
        ctx.closePath();
        ctx.fill();

        // Costuras
        ctx.strokeStyle = 'rgba(243, 245, 237, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(-34, -28); ctx.lineTo(38, 28);
        ctx.moveTo(34, -28); ctx.lineTo(-38, 28);
        ctx.stroke();

        ctx.restore();
    }

    // Silla plegable
    function drawChair(x, y, rot) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        ctx.fillRect(-10, -8, 22, 20);
        ctx.fillStyle = '#D6C6AF';
        ctx.fillRect(-11, -10, 22, 16);
        ctx.fillStyle = '#896A4B';
        ctx.fillRect(-11, 5, 22, 5);
        ctx.restore();
    }

    // Persona en bloques: hombros anchos y sin rostro
    function drawGeometricPerson(x, y, rot, coat, patch, skin, hair, sway) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot);

        // Sombra
        ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
        ctx.fillRect(-12, -5, 24, 15);

        // Hombros
        ctx.fillStyle = coat;
        ctx.beginPath();
        ctx.moveTo(-13, -4 + sway * 0.15);
        ctx.lineTo(13, -4 - sway * 0.15);
        ctx.lineTo(10, 9);
        ctx.lineTo(-10, 9);
        ctx.closePath();
        ctx.fill();

        // Bloque de color de la chaqueta
        ctx.fillStyle = patch;
        ctx.beginPath();
        ctx.moveTo(0, -4);
        ctx.lineTo(13, -4 - sway * 0.15);
        ctx.lineTo(10, 9);
        ctx.lineTo(-2, 9);
        ctx.closePath();
        ctx.fill();

        // Cabeza
        ctx.fillStyle = skin;
        ctx.fillRect(-5.5, -11, 11, 9);

        // Pelo
        ctx.fillStyle = hair;
        ctx.beginPath();
        ctx.moveTo(-6.5, -12);
        ctx.lineTo(6.5, -12);
        ctx.lineTo(5.5, -4);
        ctx.lineTo(-5.5, -4);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
    }

    // Las 14 personas
    const campers = [
        // Alrededor de la fogata
        { dx: -52, dy: -20, rot:  1.18, chair: true,  coat: '#005044', patch: '#0E6B5C', skin: '#C79B73', hair: '#2D221C' },
        { dx: -44, dy:  36, rot:  0.65, chair: true,  coat: '#896A4B', patch: '#6B5137', skin: '#D4AA84', hair: '#1E1A18' },
        { dx:  -6, dy:  56, rot:  0.04, chair: true,  coat: '#A8CBB9', patch: '#86AD98', skin: '#9E7351', hair: '#231D1A' },
        { dx:  46, dy:  44, rot: -0.68, chair: true,  coat: '#26332F', patch: '#394B45', skin: '#C49A76', hair: '#191513' },
        { dx:  58, dy:  -6, rot: -1.42, chair: true,  coat: '#D9EE92', patch: '#B8D06B', skin: '#B58964', hair: '#2A211C' },
        { dx:  30, dy: -52, rot: -2.55, chair: true,  coat: '#F3F5ED', patch: '#DCE2CE', skin: '#C79B73', hair: '#3B2C22' },
        { dx: -22, dy: -54, rot:  2.75, chair: true,  coat: '#6F553B', patch: '#896A4B', skin: '#D4AA84', hair: '#1F1B18' },
        // En la mesa
        { dx: 112, dy:  34, rot:  0.40, chair: false, coat: '#005044', patch: '#26332F', skin: '#9E7351', hair: '#1E1A18' },
        { dx: 148, dy:  44, rot: -0.25, chair: false, coat: '#A8CBB9', patch: '#005044', skin: '#C79B73', hair: '#2D221C' },
        { dx: 164, dy:  -2, rot: -1.60, chair: false, coat: '#896A4B', patch: '#A8CBB9', skin: '#B58964', hair: '#231D1A' },
        { dx: 132, dy: -32, rot: -2.90, chair: false, coat: '#26332F', patch: '#005044', skin: '#D4AA84', hair: '#191513' },
        // Junto a la parrilla y la nevera portátil
        { dx: -124, dy: 42, rot:  0.85, chair: false, coat: '#F3F5ED', patch: '#A8CBB9', skin: '#C49A76', hair: '#2A211C' },
        { dx: -96,  dy: 78, rot: -0.45, chair: false, coat: '#005044', patch: '#D9EE92', skin: '#9E7351', hair: '#1E1A18' },
        // Junto al toldo
        { dx: -112, dy: -46, rot: 1.95, chair: false, coat: '#896A4B', patch: '#26332F', skin: '#D4AA84', hair: '#2D221C' },
    ];

    // Grano de impresión y sombra detrás del texto: en el diseño original son capas de la página; aquí van en el mismo dibujo.
    function grainPattern() {
        const tile = document.createElement('canvas');
        tile.width = tile.height = 160;
        const tileCtx = tile.getContext('2d');
        const img = tileCtx.createImageData(160, 160);
        for (let i = 0; i < img.data.length; i += 4) {
            const v = 100 + Math.floor(Math.random() * 140);
            img.data.set([v, v, v - 6, 255], i);
        }
        tileCtx.putImageData(img, 0, 0);
        return ctx.createPattern(tile, 'repeat');
    }
    const grain = grainPattern();
    function finish() {
        ctx.save();
        ctx.globalAlpha = 0.085;
        ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = grain;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
        const [dx, dy] = [0.99, 0.139]; // 98 grados
        const half = (width * dx + height * dy) / 2;
        const side = ctx.createLinearGradient(width / 2 - dx * half, height / 2 - dy * half, width / 2 + dx * half, height / 2 + dy * half);
        for (const [stop, alpha] of look.side) side.addColorStop(stop, `rgba(${look.veil}, ${alpha})`);
        const down = ctx.createLinearGradient(0, 0, 0, height);
        for (const [stop, alpha] of look.ends) down.addColorStop(stop, `rgba(${look.veil}, ${alpha})`);
        for (const fill of [down, side]) {
            ctx.fillStyle = fill;
            ctx.fillRect(0, 0, width, height);
        }
    }

    function render(now) {
        ticking = false;
        const still = calm();
        const t = still ? 2 : now * 0.001;
        const camp = getCampCenter();
        // Sin cursor, la luz pasea sola por el campamento.
        if (!pointer.active || (!still && now - pointer.lastMove > 3600)) {
            pointer.tx = camp.x + Math.sin(t * 0.42) * 140;
            pointer.ty = camp.y + Math.cos(t * 0.34) * 95;
        }
        smoothScroll = still ? 0 : lerp(smoothScroll, window.scrollY || 0, 0.08);
        pointer.x = lerp(pointer.x, pointer.tx, still ? 1 : 0.09);
        pointer.y = lerp(pointer.y, pointer.ty, still ? 1 : 0.09);

        // 1. Suelo
        ctx.fillStyle = `rgb(${look.bg})`;
        ctx.fillRect(0, 0, width, height);

        drawStream(t);

        // De día, reflejos del cielo
        if (look.skyAlpha > 0.02) {
            ctx.save();
            ctx.globalAlpha = look.skyAlpha * 0.55;
            ctx.fillStyle = '#9DC7DF';
            ctx.beginPath();
            ctx.arc(width * 0.78, height * 0.14, 130, 0, Math.PI * 2);
            ctx.arc(width * 0.45, height * 0.16, 95, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        }

        // 2. Claro del campamento
        const campShift = -smoothScroll * 0.16;
        ctx.save();
        ctx.translate(camp.x, camp.y + campShift);
        ctx.scale(camp.scale, camp.scale);

        const clearGrad = ctx.createRadialGradient(0, 0, 20, 0, 0, 310);
        clearGrad.addColorStop(0, `rgb(${look.clearing})`);
        clearGrad.addColorStop(1, `rgba(${look.bg}, 0)`);
        ctx.fillStyle = clearGrad;
        ctx.beginPath();
        ctx.ellipse(0, 0, 325, 250, -0.08, 0, Math.PI * 2);
        ctx.fill();

        drawSteppingStones();
        drawFallenLog(-218, 22, -0.52, 66);
        drawFallenLog(214, -44, 0.72, 58);
        drawTrailSign(-188, 132, -0.22);

        // Luz de la fogata en el suelo
        const flicker = 0.92 + Math.sin(t * 9.2) * 0.05 + Math.cos(t * 14.5) * 0.03;
        const glowR = 235 * flicker * Math.min(1.3, look.fireBoost);
        const fireGround = ctx.createRadialGradient(0, 0, 12, 0, 0, glowR);
        fireGround.addColorStop(0, `rgba(255, 198, 98, ${(0.42 * look.fireBoost).toFixed(3)})`);
        fireGround.addColorStop(0.42, `rgba(217, 130, 56, ${(0.18 * look.fireBoost).toFixed(3)})`);
        fireGround.addColorStop(1, 'rgba(217, 130, 56, 0)');
        ctx.fillStyle = fireGround;
        ctx.beginPath();
        ctx.arc(0, 0, glowR, 0, Math.PI * 2);
        ctx.fill();

        drawCamperVan(-165, -108, -0.18, look.shadowAlpha);

        drawTent(160, -118, 0.28, '#26332F', '#896A4B', look.shadowAlpha);
        drawGearPair(128, -76, 0.32, '#005044');

        drawTent(218, 72, -0.35, '#005044', '#A8CBB9', look.shadowAlpha);
        drawGearPair(178, 96, -0.45, '#896A4B');

        drawBicycle(-252, -72, 0.58);
        drawBicycle(252, -118, -0.64);

        drawFirewoodStation(-42, 112, 0.14);

        // Mesa de madera
        ctx.save();
        ctx.translate(136, 8);
        ctx.rotate(-0.14);
        ctx.fillStyle = `rgba(0, 0, 0, ${look.shadowAlpha.toFixed(3)})`;
        ctx.fillRect(-32, -16, 70, 38);
        ctx.fillStyle = '#896A4B';
        ctx.fillRect(-34, -18, 68, 36);
        ctx.strokeStyle = 'rgba(243, 245, 237, 0.25)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(-34, -6); ctx.lineTo(34, -6);
        ctx.moveTo(-34, 6); ctx.lineTo(34, 6);
        ctx.stroke();
        // Mapa y tazas
        ctx.fillStyle = '#F3F5ED';
        ctx.fillRect(-16, -10, 14, 18);
        ctx.fillStyle = '#D9EE92';
        ctx.beginPath();
        ctx.arc(14, -6, 3.5, 0, Math.PI * 2);
        ctx.arc(10, 8, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Parrilla
        ctx.save();
        ctx.translate(-128, 72);
        ctx.rotate(0.22);
        ctx.fillStyle = `rgba(0, 0, 0, ${look.shadowAlpha.toFixed(3)})`;
        ctx.fillRect(-18, -14, 42, 32);
        ctx.fillStyle = '#26332F';
        ctx.fillRect(-18, -14, 24, 24);
        ctx.fillStyle = '#D9EE92';
        ctx.fillRect(-14, -10, 16, 16);
        // Nevera portátil
        ctx.fillStyle = '#F3F5ED';
        ctx.fillRect(14, -8, 22, 16);
        ctx.fillStyle = '#005044';
        ctx.fillRect(14, -8, 22, 5);
        ctx.restore();

        // Fogata
        ctx.fillStyle = `rgba(0, 0, 0, ${(look.shadowAlpha + 0.1).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(2, 2, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3F4744';
        ctx.beginPath();
        ctx.arc(0, 0, 22, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#1E1A18';
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();

        // Llamas
        const fScale = 0.9 + Math.sin(t * 11) * 0.15;
        ctx.fillStyle = '#E06D2A';
        ctx.beginPath();
        ctx.arc(Math.sin(t * 7) * 2, Math.cos(t * 8) * 2, 12 * fScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#F7C259';
        ctx.beginPath();
        ctx.arc(Math.cos(t * 9) * 1.5, Math.sin(t * 10) * 1.5, 7.5 * fScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFF7D6';
        ctx.beginPath();
        ctx.arc(0, 0, 4 * fScale, 0, Math.PI * 2);
        ctx.fill();

        drawRestingDog(-24, 24, 0.55, '#E4D8BE', '#B8A482', Math.sin(t * 2.1));
        drawRestingDog(28, 22, -2.15, '#594230', '#332419', Math.cos(t * 1.8));

        // Sillas y personas
        for (let i = 0; i < campers.length; i++) {
            const p = campers[i];
            if (p.chair) drawChair(p.dx, p.dy, p.rot);
            const sway = Math.sin(t * 2.4 + i * 1.1) * 1.6;
            drawGeometricPerson(p.dx, p.dy, p.rot, p.coat, p.patch, p.skin, p.hair, sway);
        }

        drawStringLights(-102, -118, 86, -158, t, look.bulbBoost);

        // Chispas
        for (let i = 0; i < embers.length; i++) {
            const e = embers[i];
            if (!still) e.life += e.speed * 0.016;
            if (e.life >= 1) e.life = 0;
            const r = e.life * e.spread;
            const ex = Math.cos(e.angle + e.life * 1.8) * r;
            const ey = Math.sin(e.angle + e.life * 1.8) * r - e.life * 28;
            const alpha = (1 - e.life) * Math.min(1, look.fireBoost);
            ctx.fillStyle = `rgba(255, 224, 130, ${alpha.toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(ex, ey, e.size * (1 - e.life * 0.4), 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();

        // 3. Árboles del borde, cada uno a su profundidad
        for (let i = 0; i < trees.length; i++) {
            const tr = trees[i];
            const py = tr.y - smoothScroll * tr.depth;
            if (look.shadowAlpha > 0.02) {
                ctx.save();
                ctx.translate(tr.x + 14, py + 16);
                ctx.scale(tr.scale * 0.9, tr.scale * 0.9);
                ctx.fillStyle = `rgba(0, 0, 0, ${(look.shadowAlpha * 0.65).toFixed(3)})`;
                ctx.beginPath();
                ctx.arc(0, 0, 44, 0, Math.PI * 2);
                ctx.fill();
                ctx.restore();
            }
            ctx.save();
            ctx.translate(tr.x, py);
            ctx.rotate(tr.rot);
            ctx.scale(tr.scale, tr.scale);
            ctx.drawImage(tr.sprite, -tr.sprite.width / 2, -tr.sprite.height / 2);
            ctx.restore();
        }

        // Noche cerrada
        if (look.darkVeil > 0.01) {
            ctx.fillStyle = `rgba(4, 6, 5, ${look.darkVeil.toFixed(3)})`;
            ctx.fillRect(0, 0, width, height);
        }

        // Polvo en el aire
        if (look.hazeAlpha > 0.01) {
            ctx.fillStyle = `rgba(${look.haze}, ${look.hazeAlpha.toFixed(3)})`;
            ctx.fillRect(0, 0, width, height);
        }

        // Luciérnagas, polvo o polen
        ctx.save();
        for (let i = 0; i < particles.length; i++) {
            const p = particles[i];
            if (still) {
                // Quietas.
            } else if (look.dust) {
                p.x += p.vx * 5.2 + 2.4;
                p.y += p.vy * 1.4 + 0.9;
            } else if (look.day) {
                p.x += p.vx * 0.65;
                p.y += Math.sin(t + p.phase) * 0.25 + 0.16;
            } else {
                p.x += Math.sin(t * 0.8 + p.phase) * 0.24;
                p.y += Math.cos(t * 0.6 + p.phase) * 0.2;
            }
            if (p.x > width + 20) p.x = -20;
            if (p.y > height + 20) p.y = -20;
            if (p.y < -20) p.y = height + 20;

            const pulse = 0.45 + 0.55 * Math.sin(t * 2.2 + p.phase);
            if (look.dust) {
                ctx.fillStyle = `rgba(232, 200, 152, ${(0.22 + pulse * 0.34).toFixed(2)})`;
                ctx.fillRect(p.x, p.y, p.size * 3.8, 1.4);
            } else if (look.day) {
                ctx.fillStyle = `rgba(255, 252, 232, ${(0.35 + pulse * 0.38).toFixed(2)})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * 0.9, 0, Math.PI * 2);
                ctx.fill();
            } else {
                ctx.fillStyle = `rgba(217, 238, 146, ${(0.18 + pulse * 0.52).toFixed(2)})`;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size * 0.85, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        ctx.restore();

        // 4. Luz del cursor
        const spotR = Math.max(width, height) * look.spotScale;
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const spot = ctx.createRadialGradient(pointer.x, pointer.y, 12, pointer.x, pointer.y, spotR);
        if (look.day) {
            spot.addColorStop(0, `rgba(255, 248, 204, ${look.spotAlpha.toFixed(3)})`);
            spot.addColorStop(0.45, 'rgba(204, 227, 240, 0.12)');
            spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
        } else if (look.dust) {
            spot.addColorStop(0, `rgba(247, 212, 146, ${look.spotAlpha.toFixed(3)})`);
            spot.addColorStop(0.38, 'rgba(189, 144, 92, 0.16)');
            spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
        } else {
            spot.addColorStop(0, `rgba(217, 238, 146, ${look.spotAlpha.toFixed(3)})`);
            spot.addColorStop(0.35, 'rgba(168, 203, 185, 0.16)');
            spot.addColorStop(0.75, 'rgba(0, 80, 68, 0.06)');
            spot.addColorStop(1, 'rgba(0, 0, 0, 0)');
        }
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
        finish();

        if (!still && visible && !document.hidden) ask();
    }

    // Solo dibuja mientras la portada se ve. Con «Reducir animaciones», solo cuando algo cambia.
    let ticking = false;
    let visible = true;
    function ask() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(render);
    }
    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        populateScene();
    }
    resize();
    window.addEventListener('resize', () => { resize(); ask(); });
    window.addEventListener('pointermove', (event) => {
        Object.assign(pointer, { active: true, lastMove: performance.now(), tx: event.clientX, ty: event.clientY });
        if (visible) ask();
    }, { passive: true });
    document.addEventListener('visibilitychange', ask);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; ask(); }).observe(canvas.parentElement);
    new MutationObserver(ask).observe(document.documentElement, { attributes: true, attributeFilter: ['data-a11y-calm', 'lang'] });
    // Al cambiar de modo se pinta enseguida con los colores nuevos; el fundido lo hace la página entera (theme.js).
    new MutationObserver(() => { look = MODES[mode()]; ask(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    ask();
}

const canvas = document.querySelector('.home-forest canvas');
if (canvas) drawCamp(canvas);
