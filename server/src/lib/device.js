// Navegador, sistema y tipo de aparato según el User-Agent, para que la persona reconozca sus sesiones. Es aproximado: un
// iPad puede decir que es una Mac. null = no se reconoce.
const BROWSERS = [[/Edg(?:e|A|iOS)?\//, 'Microsoft Edge'], [/OPR\/|OPiOS\//, 'Opera'], [/SamsungBrowser\//, 'Samsung Internet'], [/Firefox\/|FxiOS\//, 'Firefox'], [/Chrome\/|CriOS\//, 'Chrome'], [/Version\/[\d.]+.*Safari\//, 'Safari']];
const SYSTEMS = [[/iPhone|iPod/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'ChromeOS'], [/Macintosh|Mac OS X/, 'macOS'], [/Linux|X11/, 'Linux']];

const first = (list, text) => list.find(([pattern]) => pattern.test(text))?.[1] ?? null;

export function describeDevice(userAgent) {
    const text = String(userAgent ?? '');
    const system = first(SYSTEMS, text);
    const tablet = system === 'iPad' || (system === 'Android' && !/Mobile/.test(text));
    return { browser: first(BROWSERS, text), system, kind: tablet ? 'tablet' : ['iPhone', 'Android'].includes(system) ? 'phone' : system ? 'computer' : null };
}
