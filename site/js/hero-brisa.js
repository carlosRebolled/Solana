// El cursor de día, en la portada y en Organizaciones (modos claro y café). De noche alumbra; con sol eso no tiene sentido, así que mueve el aire:
// las copas cercanas se apartan y se mecen, y en la temporada seca el polvo le abre paso.

// Cuánto llega la brisa a un punto: 1 junto al cursor, 0 desde `reach` píxeles.
export function near(pointer, x, y, reach) {
    const k = Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / reach);
    return k * k * (3 - 2 * k);
}

// Una copa: cuánto se aparta del cursor y cuánto gira al mecerse.
export function sway(pointer, x, y, t, seed) {
    const k = near(pointer, x, y, 300);
    if (!k) return { dx: 0, dy: 0, turn: 0 };
    const away = Math.atan2(y - pointer.y, x - pointer.x);
    const push = k * (13 + Math.sin(t * 3.2 + seed) * 5);
    return { dx: Math.cos(away) * push, dy: Math.sin(away) * push, turn: Math.sin(t * 2.6 + seed) * 0.16 * k };
}

// Un grano de polvo: rodea el cursor en vez de pasarle por encima.
export function around(pointer, x, y, reach = 190) {
    const [dx, dy] = [x - pointer.x, y - pointer.y];
    const far = Math.hypot(dx, dy) || 1;
    if (far >= reach) return [x, y];
    const out = reach * (0.6 + 0.4 * (far / reach)) / far;
    return [pointer.x + dx * out, pointer.y + dy * out];
}

// El velo de polvo de toda la pantalla, más claro alrededor del cursor, y el sol que lo atraviesa desde arriba a la derecha.
export function dustVeil(ctx, pointer, width, height, color, alpha) {
    const veil = ctx.createRadialGradient(pointer.x, pointer.y, 30, pointer.x, pointer.y, 260);
    veil.addColorStop(0, `rgba(${color}, ${alpha * 0.15})`);
    veil.addColorStop(1, `rgba(${color}, ${alpha})`);
    const sun = ctx.createRadialGradient(width, 40, 20, width, 40, height * 1.15);
    sun.addColorStop(0, 'rgba(255, 214, 142, 0.5)');
    sun.addColorStop(0.35, 'rgba(244, 188, 112, 0.24)');
    sun.addColorStop(1, 'rgba(244, 188, 112, 0)');
    for (const fill of [veil, sun]) {
        ctx.fillStyle = fill;
        ctx.fillRect(0, 0, width, height);
    }
}
