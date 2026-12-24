// Sin animación si la persona pidió menos movimiento: en su sistema o en «Detener animaciones» (js/settings.js). Es lo único que lo
// decide. Al cargar no toca la página, así que lo puede usar cualquier archivo.
export const calm = () => document.documentElement.hasAttribute('data-a11y-calm') || matchMedia('(prefers-reduced-motion: reduce)').matches;
