import { tr } from './language.js';

// Avisos entre capas sin que se importen entre sí: un controlador pide «volver a cargar la vista»
// y cualquier capa avisa «la sesión terminó». app.js los escucha.
export const refresh = () => window.dispatchEvent(new Event('adm:refresh'));
export const sessionEnded = (message = tr('Tu sesión terminó. Vuelve a entrar.', 'Your session ended. Sign in again.')) => window.dispatchEvent(new CustomEvent('adm:unauthorized', { detail: message }));
