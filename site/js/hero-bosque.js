// El bosque de la portada: sendero visto desde arriba, el grupo que sigue la linterna y la luz del cursor. Es el dibujo que eligió el equipo
// (solara_field_school_interactive_landing_page.html), con sus mismas formas, medidas y velocidades: no se rediseña. A pedido del equipo lleva
// más árboles, una linterna por persona y los colores del modo del sitio, que cambian con un fundido.
// Es decoración: el texto y los botones son HTML normal. En el celular y con contraste alto queda la foto (hero-bosque.css).
import { calm } from './motion.js';

function drawForest(canvas) {
    const ctx = canvas.getContext('2d', { alpha: false });

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let scrollY = window.scrollY || 0;
    let smoothScroll = scrollY;

    const pointer = {
        active: false,
        lastMove: 0,
        tx: width * 0.58,
        ty: height * 0.44,
        x: width * 0.58,
        y: height * 0.44,
    };

    // El mismo bosque con otra atmósfera en cada modo del sitio: cambia el momento, no el dibujo.
    // dark: de noche, con linternas (el diseño original). black: noche cerrada, solo se ve lo que alumbran el cursor y las linternas.
    // brown: temporada seca con una tormenta de polvo. light: de día, con cielo, nubes y sol, y las linternas apagadas.
    // trees: [borde de la copa, centro, brillo]; path: orilla, borde, tierra y huella; ray: la luz de las linternas; cursor y beam: la luz del
    // cursor y su fuerza; veil: la sombra detrás del texto (fade: cuánto tapa); plate: fondo de los rótulos; front: cuánto se ven las copas cercanas.
    const NIGHT = {
        ground: '#121a18', glow: '0, 80, 68', shade: 'rgba(7, 12, 11, 0.45)',
        trees: [['#1B3A33', '#005044', '#A8CBB9'], ['#213B34', '#145C4E', '#A8CBB9'], ['#172E29', '#1E463B', '#88B49E'], ['#263D36', '#005044', '#D9EE92']],
        path: ['rgba(162, 129, 96, 0.22)', '#694F35', '#896A4B', 'rgba(162, 129, 96, 0.36)'],
        ray: ['247, 231, 164', '217, 238, 146'], power: 1, cursor: ['217, 238, 146', '168, 203, 185', '0, 80, 68'], beam: 1,
        label: '#D9EE92', note: 'rgba(243, 245, 237, 0.78)', veil: '18, 26, 24',
    };
    const MODES = {
        dark: NIGHT,
        black: { ...NIGHT, cursor: ['244, 232, 140', '170, 205, 130', '0, 80, 68'], beam: 1.1, veil: '8, 11, 10', darkness: 0.9 },
        brown: {
            ground: '#3A2C1E', glow: '176, 122, 66', shade: 'rgba(20, 12, 6, 0.42)',
            trees: [['#46492D', '#626A3A', '#E2C98A'], ['#54502F', '#7A7440', '#EBD9A8'], ['#3B4029', '#525B34', '#C9AE6C'], ['#5C4E2E', '#857040', '#EBB66E']],
            path: ['rgba(224, 184, 130, 0.24)', '#8A6741', '#B08A5E', 'rgba(240, 212, 168, 0.34)'],
            ray: ['255, 226, 160', '245, 200, 130'], power: 1.1, cursor: ['255, 220, 160', '225, 175, 115', '120, 80, 45'], beam: 1,
            label: '#FBE3B4', note: 'rgba(246, 235, 221, 0.86)', veil: '36, 25, 17', dust: true,
        },
        light: {
            ground: '#B4D596', glow: '226, 242, 178', shade: 'rgba(16, 70, 50, 0.3)',
            trees: [['#2F7D4F', '#4FA463', '#D9EE92'], ['#3B8F5E', '#66B871', '#F0F7C4'], ['#1F6B4C', '#3C8F5C', '#BFE08A'], ['#57A65C', '#86C66B', '#F3F5ED']],
            path: ['rgba(137, 106, 75, 0.2)', '#B08A5E', '#D0AC7C', 'rgba(243, 245, 237, 0.28)'],
            cursor: ['255, 248, 196', '255, 250, 220', '255, 250, 220'], beam: 1.5,
            label: '#005044', note: '#26332F', plate: 'rgba(243, 245, 237, 0.92)', veil: '232, 243, 246', fade: [[0.96, 0.84, 0.05, 0], [0, 0]], front: 0, day: true,
        },
    };
    const mode = () => (MODES[document.documentElement.dataset.theme] ? document.documentElement.dataset.theme : 'dark');
    let look = MODES[mode()];

    // Grano de impresión: una textura que se repite.
    function createGrainPattern() {
        const size = 180;
        const g = document.createElement('canvas');
        g.width = size;
        g.height = size;
        const gctx = g.getContext('2d');
        const img = gctx.createImageData(size, size);
        const data = img.data;
        for (let i = 0; i < data.length; i += 4) {
            const v = Math.random() * 255;
            data[i] = v;
            data[i + 1] = v;
            data[i + 2] = v;
            data[i + 3] = Math.random() < 0.55 ? 20 : 8;
        }
        gctx.putImageData(img, 0, 0);
        return g;
    }
    const grainCanvas = createGrainPattern();
    let grainPattern = ctx.createPattern(grainCanvas, 'repeat');

    // Copas de papel cortado, dibujadas una vez y reutilizadas en cada cuadro.
    function createTreeSprite(radius, primary, secondary, accent, seed, shade) {
        const pad = 16;
        const size = Math.ceil((radius + pad) * 2);
        const c = document.createElement('canvas');
        c.width = size;
        c.height = size;
        const t = c.getContext('2d');
        const cx = size / 2;
        const cy = size / 2;

        t.save();
        t.translate(cx + 6, cy + 8);
        drawStarPolygon(t, 7, radius * 0.96, radius * 0.72, seed, shade);
        t.restore();

        t.save();
        t.translate(cx, cy);
        drawStarPolygon(t, 7, radius, radius * 0.72, seed, primary);

        drawStarPolygon(t, 6, radius * 0.76, radius * 0.56, seed + 0.52, secondary);

        t.beginPath();
        t.moveTo(0, 0);
        const a1 = seed - 0.6;
        const a2 = seed + 0.9;
        t.lineTo(Math.cos(a1) * radius * 0.85, Math.sin(a1) * radius * 0.85);
        t.lineTo(Math.cos((a1 + a2) * 0.5) * radius * 0.48, Math.sin((a1 + a2) * 0.5) * radius * 0.48);
        t.lineTo(Math.cos(a2) * radius * 0.78, Math.sin(a2) * radius * 0.78);
        t.closePath();
        t.fillStyle = accent;
        t.globalAlpha = 0.28;
        t.fill();

        t.globalAlpha = 1;
        drawStarPolygon(t, 5, radius * 0.34, radius * 0.22, seed + 1.1, secondary);

        t.globalCompositeOperation = 'source-atop';
        t.globalAlpha = 0.16;
        t.drawImage(grainCanvas, -cx, -cy, size, size);
        t.restore();

        return c;
    }

    function drawStarPolygon(t, points, outerR, innerR, angleOffset, fill) {
        t.beginPath();
        for (let i = 0; i < points * 2; i++) {
            const r = i % 2 === 0 ? outerR : innerR;
            const a = angleOffset + (i * Math.PI) / points;
            const x = Math.cos(a) * r;
            const y = Math.sin(a) * r;
            if (i === 0) t.moveTo(x, y);
            else t.lineTo(x, y);
        }
        t.closePath();
        t.fillStyle = fill;
        t.fill();
    }

    // Las copas de cada modo se dibujan la primera vez que se usa.
    const forests = {};
    const RADIUS = [56, 48, 66, 40];
    function treesOf(name) {
        const seeds = [0.2, 0.9, 1.4, 0.5];
        forests[name] ??= MODES[name].trees.map((colors, i) => createTreeSprite(RADIUS[i], ...colors, seeds[i], MODES[name].shade));
        return forests[name];
    }
    let treeSprites = treesOf(mode());

    // Personas vistas desde arriba, en bloques: hombros, mochila, cabeza y cabello.
    function createCharacterSprite(cfg) {
        const w = 64;
        const h = 64;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const p = c.getContext('2d');
        p.translate(w / 2, h / 2);

        p.fillStyle = 'rgba(8, 13, 12, 0.42)';
        p.beginPath();
        p.moveTo(-14, 4);
        p.lineTo(14, 4);
        p.lineTo(17, 16);
        p.lineTo(-17, 16);
        p.closePath();
        p.fill();

        p.beginPath();
        p.moveTo(-15, -4);
        p.lineTo(15, -4);
        p.lineTo(19, 10);
        p.lineTo(-19, 10);
        p.closePath();
        p.fillStyle = cfg.coat;
        p.fill();

        p.beginPath();
        p.moveTo(-15, -4);
        p.lineTo(4, -4);
        p.lineTo(-6, 10);
        p.lineTo(-19, 10);
        p.closePath();
        p.fillStyle = cfg.patch;
        p.fill();

        p.fillStyle = cfg.pack;
        p.fillRect(-10, 4, 20, 12);
        p.fillStyle = 'rgba(0,0,0,0.18)';
        p.fillRect(-10, 11, 20, 5);
        p.fillStyle = cfg.strap || '#26332F';
        p.fillRect(-9, -3, 3, 9);
        p.fillRect(6, -3, 3, 9);

        p.fillStyle = cfg.skin;
        p.fillRect(-7, -14, 14, 12);
        p.fillStyle = cfg.hair;
        p.beginPath();
        p.moveTo(-8, -14);
        p.lineTo(8, -14);
        p.lineTo(7, -5);
        p.lineTo(-8, -7);
        p.closePath();
        p.fill();

        if (cfg.isGuide) {
            p.fillStyle = '#896A4B';
            p.beginPath();
            p.moveTo(-12, -10);
            p.lineTo(12, -10);
            p.lineTo(10, -2);
            p.lineTo(-10, -2);
            p.closePath();
            p.fill();
            p.fillStyle = '#D9EE92';
            p.fillRect(-8, -10, 16, 2);
        }

        p.globalCompositeOperation = 'source-atop';
        p.globalAlpha = 0.2;
        p.drawImage(grainCanvas, -w / 2, -h / 2, w, h);

        return c;
    }

    const characterConfigs = [
        { isGuide: true,  coat: '#D9EE92', patch: '#B8CE6F', pack: '#896A4B', skin: '#B57B54', hair: '#26332F', strap: '#26332F' },
        { isGuide: false, coat: '#A8CBB9', patch: '#7EA893', pack: '#C86D4B', skin: '#9E6846', hair: '#2A1E19', strap: '#26332F' },
        { isGuide: false, coat: '#005044', patch: '#176B5C', pack: '#D9EE92', skin: '#C9966E', hair: '#3B281E', strap: '#182421' },
        { isGuide: false, coat: '#E0C16C', patch: '#C8A349', pack: '#26332F', skin: '#8A5638', hair: '#1E1A18', strap: '#4F3E30' },
        { isGuide: false, coat: '#4D7B73', patch: '#325A54', pack: '#A27B58', skin: '#B57B54', hair: '#241C19', strap: '#26332F' },
        { isGuide: false, coat: '#C96F4B', patch: '#9F5234', pack: '#A8CBB9', skin: '#D4A57E', hair: '#4A3122', strap: '#26332F' },
    ];
    const charSprites = characterConfigs.map(createCharacterSprite);

    let trees = [];
    let foregroundTrees = [];
    let fieldNotes = [];

    // Por dónde pasa el sendero a cada altura (0 arriba, 1 abajo).
    function trailCenterX(ny) {
        // En ventanas angostas el sendero se corre a la derecha, para que no pase debajo del texto.
        const base = width * (width < 1100 ? 0.67 : width < 1400 ? 0.6 : 0.55);
        const amp = Math.min(width * 0.11, 125);
        return base + Math.sin(ny * Math.PI * 1.65 + 0.35) * amp - ny * (width * 0.03);
    }

    // Hacia dónde apunta el sendero, para orientar a cada persona.
    function trailAngle(ny) {
        const e = 0.01;
        const dx = trailCenterX(ny - e) - trailCenterX(ny + e);
        const dy = -2 * e * height;
        return Math.atan2(dx, -dy);
    }

    function populateScene() {
        trees = [];
        foregroundTrees = [];

        // Bosque parejo y con aire: un lugar cada 112 px, corrido al azar, sin copas encimadas ni encima del sendero.
        const trail = Array.from({ length: 60 }, (_, i) => { const ny = -0.2 + i * 0.03; return [trailCenterX(ny), ny * height]; });
        const step = 112;
        for (let row = 0, y0 = -60; y0 < height * 1.45; row++, y0 += step * 0.86) {
            for (let x0 = -40 + (row % 2) * step * 0.5; x0 < width + 60; x0 += step) {
                const x = x0 + (Math.random() - 0.5) * step * 0.55;
                const y = y0 + (Math.random() - 0.5) * step * 0.55;
                const kind = Math.floor(Math.random() * RADIUS.length);
                const near = Math.min(...trail.map(([tx, ty]) => Math.hypot(tx - x, ty - y))) - 46;
                const scale = Math.min(0.72 + Math.random() * 0.65, near / (RADIUS[kind] * 0.86));
                const reach = RADIUS[kind] * scale;
                if (scale < 0.42 || trees.some((tree) => Math.hypot(tree.x - x, tree.y - y) < (RADIUS[tree.kind] * tree.scale + reach) * 0.88)) continue;
                trees.push({ x, y, kind, scale, depth: 0.22 + Math.floor(Math.random() * 4) * 0.02, rot: Math.random() * Math.PI * 2 });
            }
        }

        const fgCount = width < 768 ? 6 : 12;
        for (let i = 0; i < fgCount; i++) {
            const leftSide = i % 2 === 0;
            const x = leftSide
                ? Math.random() * (width * 0.16) - 28
                : width - Math.random() * (width * 0.16) + 28;
            const y = (i / fgCount) * height * 1.25 - 60;
            foregroundTrees.push({
                x,
                y,
                kind: (i + 2) % RADIUS.length,
                scale: 1.45 + Math.random() * 0.45,
                rot: Math.random() * Math.PI * 2,
            });
        }

        fieldNotes = [
            { nx: 0.36, ny: 0.28, label: ['10.30° N · QUETZAL RIDGE', '10.30° N · FILA QUETZAL'], flora: ['Ocotea canopy', 'Dosel de ocotea'] },
            { nx: 0.73, ny: 0.31, label: ['ELEV. 1,440 M', 'ALT. 1440 M'], flora: ['Cloud moss zone', 'Zona de musgo nuboso'] },
            { nx: 0.42, ny: 0.62, label: ['PLOT B-04 · LOAM', 'PARCELA B-04 · FRANCO'], flora: ['Bromeliad cluster', 'Grupo de bromelias'] },
            { nx: 0.78, ny: 0.61, label: ['STREAM TRANS. 02', 'TRANSECTO QUEBRADA 02'], flora: ['Tree fern grove', 'Helechos arborescentes'] },
            { nx: 0.64, ny: 0.18, label: ['NOCTURNAL AUDIO', 'AUDIO NOCTURNO'], flora: ['Agalychnis call', 'Canto de Agalychnis'] },
        ];
    }

    function resize() {
        width = window.innerWidth;
        height = window.innerHeight;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        canvas.style.width = width + 'px';
        canvas.style.height = height + 'px';
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        grainPattern = ctx.createPattern(grainCanvas, 'repeat');
        populateScene();
    }

    window.addEventListener('resize', () => { resize(); ask(); });
    window.addEventListener('scroll', () => {
        scrollY = window.scrollY || 0;
        ask();
    }, { passive: true });

    window.addEventListener('pointermove', (e) => {
        pointer.active = true;
        pointer.lastMove = performance.now();
        pointer.tx = e.clientX;
        pointer.ty = e.clientY;
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
        if (e.touches && e.touches[0]) {
            pointer.active = true;
            pointer.lastMove = performance.now();
            pointer.tx = e.touches[0].clientX;
            pointer.ty = e.touches[0].clientY;
        }
    }, { passive: true });

    resize();

    // Un cuadro: fondo, sendero, copas, personas, notas de campo, luz del cursor y hojas cercanas.
    function render(now) {
        ticking = false;
        if (!visible || document.hidden) return;
        const still = calm();
        const t = still ? 0 : now * 0.001;

        smoothScroll += (scrollY - smoothScroll) * (still ? 1 : 0.08);

        const idle = !pointer.active || (now - pointer.lastMove > 2800);
        if (idle && !still) {
            const autoNy = 0.24 + (Math.sin(t * 0.36) * 0.5 + 0.5) * 0.48;
            pointer.tx = trailCenterX(autoNy) + Math.cos(t * 0.52) * 70;
            pointer.ty = autoNy * height;
        }

        pointer.x += (pointer.tx - pointer.x) * (still ? 1 : 0.09);
        pointer.y += (pointer.ty - pointer.y) * (still ? 1 : 0.09);

        ctx.fillStyle = look.ground;
        ctx.fillRect(0, 0, width, height);

        const bgShift = -smoothScroll * 0.08;
        ctx.save();
        ctx.translate(0, bgShift);
        const bgGrad = ctx.createRadialGradient(
            trailCenterX(0.32), height * 0.35, 30,
            trailCenterX(0.32), height * 0.35, Math.max(width, height) * 0.65
        );
        bgGrad.addColorStop(0, `rgba(${look.glow}, 0.28)`);
        bgGrad.addColorStop(1, `rgba(${look.glow}, 0)`);
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height + 200);
        ctx.restore();

        const midShift = -smoothScroll * 0.22;
        ctx.save();
        ctx.translate(0, midShift);

        const drawTrailPath = (lineWidth, strokeStyle) => {
            ctx.beginPath();
            const steps = 48;
            for (let i = 0; i <= steps; i++) {
                const ny = -0.1 + (i / steps) * 1.45;
                const x = trailCenterX(ny);
                const y = ny * height;
                if (i === 0) ctx.moveTo(x, y);
                else ctx.lineTo(x, y);
            }
            ctx.lineWidth = lineWidth;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = strokeStyle;
            ctx.stroke();
        };

        drawTrailPath(width < 768 ? 78 : 104, look.path[0]);
        drawTrailPath(width < 768 ? 62 : 84, look.path[1]);
        drawTrailPath(width < 768 ? 44 : 62, look.path[2]);
        drawTrailPath(width < 768 ? 20 : 28, look.path[3]);

        for (let i = 0; i < trees.length; i++) {
            const tr = trees[i];
            const py = tr.y - smoothScroll * (tr.depth - 0.22);
            if (py + midShift < -120 || py + midShift > height + 120) continue;
            const sprite = treeSprites[tr.kind];
            ctx.save();
            ctx.translate(tr.x, py);
            ctx.rotate(tr.rot);
            ctx.scale(tr.scale, tr.scale);
            ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
            ctx.restore();
        }

        if (look.day) daylight(t);

        const guideNy = 0.26;
        const guideX = trailCenterX(guideNy);
        const guideY = guideNy * height;
        const flicker = 0.94 + Math.sin(t * 7.5) * 0.035 + Math.cos(t * 13.1) * 0.02;
        const people = charSprites.map((sprite, i) => {
            const ny = guideNy + i * (width < 768 ? 0.095 : 0.105);
            return { sprite, x: trailCenterX(ny) + Math.sin(t * 2.1 + i * 1.4) * 2.2, y: ny * height + Math.cos(t * 4.2 + i * 1.4) * 1.8, angle: trailAngle(ny), glow: 0.94 + Math.sin(t * 7.5 + i * 2.3) * 0.035 + Math.cos(t * 13.1 + i * 1.7) * 0.02 };
        });
        const atLantern = ({ x, y, angle }) => {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(angle);
            ctx.translate(13, -12);
        };

        // Cada persona lleva su linterna: la luz nace ahí y apunta hacia donde camina. La de quien guía llega más lejos.
        if (!look.day) people.forEach((person, i) => {
            const size = i === 0 ? 1 : 0.62;
            atLantern(person);
            const halo = ctx.createRadialGradient(0, 0, 2, 0, 0, 74 * size * person.glow);
            halo.addColorStop(0, `rgba(${look.ray[0]}, ${0.34 * look.power})`);
            halo.addColorStop(1, `rgba(${look.ray[1]}, 0)`);
            ctx.fillStyle = halo;
            ctx.fillRect(-80, -80, 160, 160);
            ctx.scale(size, size);
            const cone = ctx.createRadialGradient(0, 0, 4, 0, 0, 280 * person.glow);
            cone.addColorStop(0, `rgba(${look.ray[0]}, ${0.5 * look.power})`);
            cone.addColorStop(0.45, `rgba(${look.ray[1]}, ${0.2 * look.power})`);
            cone.addColorStop(1, `rgba(${look.ray[1]}, 0)`);
            ctx.fillStyle = cone;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.arc(0, 0, 290, -Math.PI * 0.66, -Math.PI * 0.34);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        });

        for (const person of [...people].reverse()) {
            ctx.save();
            ctx.translate(person.x, person.y);
            ctx.rotate(person.angle);
            ctx.drawImage(person.sprite, -person.sprite.width / 2, -person.sprite.height / 2);
            ctx.restore();
            atLantern(person);
            if (!look.day) {
                ctx.fillStyle = `rgba(${look.ray[1]}, 0.45)`;
                ctx.beginPath();
                ctx.arc(0, 0, 12 * flicker, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.fillStyle = look.day ? '#F3F5ED' : '#F7E7A4';
            ctx.beginPath();
            ctx.arc(0, 0, look.day ? 3.6 : 4.2 * flicker, 0, Math.PI * 2);
            ctx.fill();
            if (look.day) {
                ctx.strokeStyle = '#5A4028';
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
            ctx.restore();
        }

        const spanish = document.documentElement.lang === 'es' ? 1 : 0;
        ctx.font = '600 10px Inter, sans-serif';
        for (let i = 0; i < fieldNotes.length; i++) {
            const n = fieldNotes[i];
            const nx = n.nx * width;
            const ny = n.ny * height;
            const screenY = ny + midShift;
            const distCursor = Math.hypot(pointer.x - nx, pointer.y - screenY);
            const distGuide = Math.hypot(guideX - nx, guideY - ny);
            const reveal = Math.max(
                0,
                1 - distCursor / 230,
                look.day ? 0 : (1 - distGuide / 190) * 0.7
            );
            if (reveal > 0.04) {
                ctx.save();
                ctx.globalAlpha = Math.min(1, reveal * 1.15);
                ctx.translate(nx, ny);
                if (look.plate) {
                    const wide = Math.max(ctx.measureText(n.label[spanish]).width, ctx.measureText(n.flora[spanish]).width);
                    ctx.fillStyle = look.plate;
                    ctx.fillRect(-14, -14, wide + 34, 30);
                }
                ctx.strokeStyle = look.label;
                ctx.lineWidth = 1.25;
                ctx.beginPath();
                ctx.arc(0, 0, 5, 0, Math.PI * 2);
                ctx.moveTo(-9, 0);
                ctx.lineTo(-5, 0);
                ctx.moveTo(5, 0);
                ctx.lineTo(9, 0);
                ctx.stroke();

                ctx.fillStyle = look.label;
                ctx.fillText(n.label[spanish], 12, -1);
                ctx.fillStyle = look.note;
                ctx.font = '400 9.5px Inter, sans-serif';
                ctx.fillText(n.flora[spanish], 12, 10);
                ctx.font = '600 10px Inter, sans-serif';
                ctx.restore();
            }
        }

        ctx.restore();

        const spotRadius = Math.max(width, height) * 0.34;
        ctx.save();
        ctx.globalCompositeOperation = look.day ? 'source-over' : 'screen';
        const spot = ctx.createRadialGradient(
            pointer.x, pointer.y, 12,
            pointer.x, pointer.y, spotRadius
        );
        spot.addColorStop(0, `rgba(${look.cursor[0]}, ${0.28 * look.beam})`);
        spot.addColorStop(0.35, `rgba(${look.cursor[1]}, ${0.14 * look.beam})`);
        spot.addColorStop(0.75, `rgba(${look.cursor[2]}, 0.05)`);
        spot.addColorStop(1, `rgba(${look.cursor[2]}, 0)`);
        ctx.fillStyle = spot;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        const fgShift = -smoothScroll * 0.42;
        ctx.save();
        ctx.translate(0, fgShift);
        ctx.globalAlpha = look.front ?? 0.78;
        for (let i = 0; i < foregroundTrees.length; i++) {
            const ft = foregroundTrees[i];
            const sprite = treeSprites[ft.kind];
            ctx.save();
            ctx.translate(ft.x, ft.y);
            ctx.rotate(ft.rot);
            ctx.scale(ft.scale, ft.scale);
            ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
            ctx.restore();
        }
        ctx.restore();

        if (grainPattern) {
            ctx.save();
            ctx.globalAlpha = 0.22;
            ctx.fillStyle = grainPattern;
            ctx.fillRect(0, 0, width, height);
            ctx.restore();
        }

        if (look.darkness) darkness(people, midShift);
        if (look.dust) dust(t);
        if (look.day) clouds(t);
        veil();

        if (!still) ask();
    }

    // Noche cerrada (modo negro): un velo casi negro con huecos de luz donde apuntan el cursor y las linternas.
    const dim = document.createElement('canvas');
    const dimCtx = dim.getContext('2d');
    function darkness(people, shift) {
        const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
        if (dim.width !== w || dim.height !== h) { dim.width = w; dim.height = h; }
        dimCtx.setTransform(1, 0, 0, 1, 0, 0);
        dimCtx.globalCompositeOperation = 'source-over';
        dimCtx.clearRect(0, 0, w, h);
        dimCtx.fillStyle = `rgba(3, 5, 5, ${look.darkness})`;
        dimCtx.fillRect(0, 0, w, h);
        dimCtx.globalCompositeOperation = 'destination-out';
        const hole = (x, y, radius, stops, from = 0, to = Math.PI * 2) => {
            const light = dimCtx.createRadialGradient(x, y, 0, x, y, radius);
            for (const [stop, alpha] of stops) light.addColorStop(stop, `rgba(0, 0, 0, ${alpha})`);
            dimCtx.fillStyle = light;
            dimCtx.beginPath();
            dimCtx.moveTo(x, y);
            dimCtx.arc(x, y, radius, from, to);
            dimCtx.closePath();
            dimCtx.fill();
        };
        dimCtx.scale(0.5, 0.5);
        hole(pointer.x, pointer.y, Math.max(width, height) * 0.17, [[0, 1], [0.45, 0.94], [0.75, 0.5], [1, 0]]);
        dimCtx.translate(0, shift);
        people.forEach(({ x, y, angle, glow }, i) => {
            const size = i === 0 ? 1 : 0.62;
            const [lx, ly] = [x + 13 * Math.cos(angle) + 12 * Math.sin(angle), y + 13 * Math.sin(angle) - 12 * Math.cos(angle)];
            hole(lx, ly, 82 * size * glow, [[0, 0.9], [0.5, 0.6], [1, 0]]);
            hole(lx, ly, 290 * size * glow, [[0, 0.8], [0.5, 0.5], [1, 0]], angle - Math.PI * 0.66, angle - Math.PI * 0.34);
        });
        ctx.drawImage(dim, 0, 0, width, height);
    }

    // Tormenta de polvo (modo café): ráfagas que cruzan de izquierda a derecha, arena suelta y hojas secas.
    const spread = (count, make) => Array.from({ length: count }, make);
    const wrap = (value, size) => ((value % size) + size) % size;
    const gusts = spread(9, (_, i) => ({ x: Math.random(), y: (i + Math.random()) / 9, w: 420 + Math.random() * 420, h: 90 + Math.random() * 120, speed: 60 + Math.random() * 90, alpha: 0.2 + Math.random() * 0.22 }));
    const sand = spread(210, (_, i) => ({ x: Math.random(), y: Math.random(), long: 8 + Math.random() * 26, speed: 260 + Math.random() * 420, group: i % 3 }));
    const dryLeaves = spread(16, () => ({ x: Math.random(), y: Math.random(), size: 4 + Math.random() * 5, speed: 150 + Math.random() * 170, spin: 1 + Math.random() * 3, color: ['#C98A4B', '#A8652F', '#E0B56A'][Math.floor(Math.random() * 3)] }));
    const puff = document.createElement('canvas');
    puff.width = 256;
    puff.height = 256;
    {
        const p = puff.getContext('2d');
        const soft = p.createRadialGradient(128, 128, 0, 128, 128, 128);
        for (const [stop, alpha] of [[0, 1], [0.4, 0.62], [0.75, 0.16], [1, 0]]) soft.addColorStop(stop, `rgba(222, 170, 104, ${alpha})`);
        p.fillStyle = soft;
        p.fillRect(0, 0, 256, 256);
    }
    function dust(t) {
        const rise = -smoothScroll * 0.5;
        const wind = 0.78 + Math.sin(t * 0.5) * 0.16 + Math.sin(t * 1.3 + 2) * 0.06;
        ctx.save();
        ctx.fillStyle = `rgba(196, 140, 78, ${0.16 * wind})`;
        ctx.fillRect(0, 0, width, height);
        for (const gust of gusts) {
            const x = wrap(gust.x * (width + 900) + t * gust.speed, width + 900) - 450;
            const y = wrap(gust.y * (height + 200) + Math.sin(t * 0.4 + gust.x * 9) * 26 + rise, height + 200) - 100;
            ctx.globalAlpha = gust.alpha * wind;
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(-0.12);
            ctx.drawImage(puff, -gust.w / 2 * 1.4, -gust.h, gust.w * 1.4, gust.h * 2);
            ctx.restore();
        }
        ctx.strokeStyle = '#F6DEB4';
        for (let group = 0; group < 3; group++) {
            ctx.globalAlpha = [0.24, 0.4, 0.62][group] * wind;
            ctx.lineWidth = [1, 1.3, 1.8][group];
            ctx.beginPath();
            for (const grain of sand) {
                if (grain.group !== group) continue;
                const travel = grain.x * (width + 80) + t * grain.speed;
                const x = wrap(travel, width + 80) - 40;
                const y = wrap(grain.y * height + Math.sin(travel * 0.006) * 16 - x * 0.12 + rise, height + 20) - 10;
                ctx.moveTo(x, y);
                ctx.lineTo(x + grain.long, y - grain.long * 0.12);
            }
            ctx.stroke();
        }
        ctx.globalAlpha = 0.95;
        for (const leaf of dryLeaves) {
            const travel = leaf.x * (width + 80) + t * leaf.speed;
            ctx.save();
            ctx.translate(wrap(travel, width + 80) - 40, wrap(leaf.y * height + Math.sin(travel * 0.012) * 34 + rise, height + 40) - 20);
            ctx.rotate(t * leaf.spin + leaf.x * 9);
            ctx.fillStyle = leaf.color;
            ctx.beginPath();
            ctx.moveTo(-leaf.size * 1.5, 0);
            ctx.lineTo(0, -leaf.size * 0.7);
            ctx.lineTo(leaf.size * 1.5, 0);
            ctx.lineTo(0, leaf.size * 0.7);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }
        ctx.restore();
    }

    // De día (modo claro): nubes de papel cortado con su sombra en el suelo, el azul del cielo arriba, el sol y dos lapas que cruzan.
    const cloudShape = [[-96, 12, 44], [-46, -14, 58], [18, -20, 66], [74, 4, 50], [118, 18, 32], [8, 22, 54]];
    function cloudSprite(shadow) {
        const c = document.createElement('canvas');
        c.width = 360;
        c.height = 220;
        const p = c.getContext('2d');
        p.translate(172, 114);
        const layer = (dx, dy, grow, color) => cloudShape.forEach(([x, y, r], i) => { p.save(); p.translate(x + dx, y + dy); drawStarPolygon(p, 5, r * grow, r * grow * 0.9, i * 0.7, color); p.restore(); });
        if (shadow) layer(0, 0, 1, '#0F4A3C');
        else {
            layer(6, 12, 1, '#BBDDED');
            layer(0, 0, 1, '#E6F3F8');
            layer(-6, -9, 0.78, '#FFFFFF');
        }
        return c;
    }
    const cloudArt = cloudSprite(false);
    const cloudShadow = cloudSprite(true);
    const sky = [{ x: 0.5, y: 0.13, size: 0.7, speed: 9 }, { x: 0.82, y: 0.2, size: 1.15, speed: 12 }, { x: 0.2, y: 0.12, size: 0.95, speed: 10 }, { x: 0.66, y: 0.88, size: 1.05, speed: 14 }, { x: 0.05, y: 0.8, size: 0.75, speed: 11 }];
    const cloudAt = (cloud, t) => [wrap(cloud.x * (width + 480) + t * cloud.speed, width + 480) - 240, cloud.y * height];
    function daylight(t) {
        ctx.save();
        // El azul baja desde arriba y se deshace sobre la vegetación.
        const blue = ctx.createLinearGradient(0, 60, 0, height * 0.52);
        blue.addColorStop(0, 'rgba(112, 190, 228, 0.92)');
        blue.addColorStop(0.45, 'rgba(142, 206, 234, 0.5)');
        blue.addColorStop(1, 'rgba(170, 218, 238, 0)');
        ctx.fillStyle = blue;
        ctx.fillRect(0, -20, width, height * 0.55 + 20);
        ctx.globalAlpha = 0.15;
        for (const cloud of sky) {
            const [x, y] = cloudAt(cloud, t);
            ctx.drawImage(cloudShadow, x + 60 - 172 * cloud.size, y + 150 - 114 * cloud.size, 360 * cloud.size, 220 * cloud.size);
        }
        ctx.restore();
    }
    function bird(x, y, size, flap, colors) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(-0.22);
        ctx.scale(size, size);
        const shape = (color, points) => {
            ctx.fillStyle = color;
            ctx.beginPath();
            points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
            ctx.closePath();
            ctx.fill();
        };
        for (const side of [-1, 1]) {
            const reach = side * (12 + flap * 9);
            shape(colors[0], [[5, 0], [-3, 0], [-5, reach * 0.6], [1, reach * 0.62]]);
            shape(colors[1], [[1, reach * 0.55], [-5, reach * 0.52], [-9, reach], [-3, reach * 0.95]]);
        }
        shape(colors[0], [[13, 0], [7, -3], [-7, -2], [-7, 2], [7, 3]]);
        shape(colors[2], [[-7, -2], [-24, 0], [-7, 2]]);
        ctx.restore();
    }
    function clouds(t) {
        const lift = -smoothScroll * 0.5;
        ctx.save();
        // El sol entra por la esquina de arriba a la derecha.
        const sun = ctx.createRadialGradient(width, 60, 20, width, 60, height * 0.95);
        sun.addColorStop(0, 'rgba(255, 244, 178, 0.85)');
        sun.addColorStop(0.3, 'rgba(255, 244, 190, 0.34)');
        sun.addColorStop(1, 'rgba(255, 246, 210, 0)');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 0.94;
        for (const cloud of sky) {
            const [x, y] = cloudAt(cloud, t);
            ctx.drawImage(cloudArt, x - 172 * cloud.size, y + lift - 114 * cloud.size, 360 * cloud.size, 220 * cloud.size);
        }
        ctx.globalAlpha = 1;
        for (const [gap, down, phase] of [[0, 0, 0], [-46, 26, 1.4]]) {
            const x = wrap(width * 0.72 + t * 46, width + 500) - 200 + gap;
            const y = height * 0.5 + down - x * 0.05 + Math.sin(t * 0.8 + phase) * 8 + lift;
            const flap = Math.sin(t * 7 + phase);
            ctx.globalAlpha = 0.16;
            bird(x + 34, y + 62, 0.95, flap, ['#0F4A3C', '#0F4A3C', '#0F4A3C']);
            ctx.globalAlpha = 1;
            bird(x, y, 1.05, flap, ['#D8402F', '#2B74B8', '#E9B93A']);
        }
        ctx.restore();
    }

    // La sombra detrás del texto, con las mismas paradas del diseño original (98 grados y de arriba a abajo).
    function veil() {
        const [dx, dy] = [0.99, 0.139];
        const half = (width * dx + height * dy) / 2;
        const [across, ends] = look.fade ?? [[0.88, 0.68, 0.18, 0], [0.45, 0.72]];
        const side = ctx.createLinearGradient(width / 2 - dx * half, height / 2 - dy * half, width / 2 + dx * half, height / 2 + dy * half);
        for (const [stop, alpha] of [[0, across[0]], [0.32, across[1]], [0.58, across[2]], [0.8, across[3]]]) side.addColorStop(stop, `rgba(${look.veil}, ${alpha})`);
        const down = ctx.createLinearGradient(0, 0, 0, height);
        for (const [stop, alpha] of [[0, ends[0]], [0.24, 0], [0.76, 0], [1, ends[1]]]) down.addColorStop(stop, `rgba(${look.veil}, ${alpha})`);
        for (const fill of [down, side]) {
            ctx.fillStyle = fill;
            ctx.fillRect(0, 0, width, height);
        }
    }

    // Al cambiar de modo se pinta enseguida con los colores nuevos; el fundido lo hace la página entera (theme.js).
    function recolor() {
        if (look === MODES[mode()]) return;
        look = MODES[mode()];
        treeSprites = treesOf(mode());
        render(performance.now());
    }
    // Las copas de los otros modos se preparan con la página en calma, para que el cambio no espere por ellas.
    (window.requestIdleCallback ?? setTimeout)(() => Object.keys(MODES).forEach(treesOf));
    new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    // Solo dibuja mientras la portada se ve. Con «Reducir animaciones», solo cuando algo cambia.
    let ticking = false;
    let visible = true;
    function ask() {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(render);
    }
    window.addEventListener('pointermove', ask, { passive: true });
    document.addEventListener('visibilitychange', ask);
    new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; ask(); }).observe(canvas.parentElement);
    new MutationObserver(ask).observe(document.documentElement, { attributes: true, attributeFilter: ['data-a11y-calm', 'lang'] });
    ask();
}

const canvas = document.querySelector('.home-forest canvas');
if (canvas) drawForest(canvas);
