// El panel abre en inglés. Las pruebas que revisan los textos en español cargan esto primero, antes que las vistas:
//   import './es.mjs';
// Las del inglés están en idioma*.test.mjs.
import { useLanguage } from '../../site/admin/core/language.js';

useLanguage('es');
