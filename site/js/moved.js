// Una página que cambió de nombre: lleva a la de ahora con los mismos parámetros y la misma sección (scripts/old-addresses.mjs).
import { searchAddress } from './addresses.js';

location.replace(new URL(`../${document.documentElement.dataset.moved}${searchAddress(location.search)}${location.hash}`, import.meta.url).href);
