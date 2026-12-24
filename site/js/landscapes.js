// Los seis lugares de Costa Rica que tienen foto (paisaje-<lugar>.jpg) y lámina grabada (grabado-<lugar>.jpg). Una sola lista
// para las fotos de la portada y la página «Practica: lee un paisaje».
// Las fotos son de Wikimedia Commons con licencia CC0. Fotos y láminas se cambian en el panel («Imágenes y videos»).

export const LANDSCAPES = [
    { id: 'manuel-antonio', es: 'Parque Nacional Manuel Antonio', en: 'Manuel Antonio National Park', short: ['Manuel Antonio', 'Manuel Antonio'], by: 'Bernard Gagnon' },
    { id: 'arenal', es: 'Volcán Arenal', en: 'Arenal Volcano', short: ['Volcán Arenal', 'Arenal Volcano'], by: 'Bernard Gagnon' },
    { id: 'playa-el-jobo', es: 'Playa El Jobo, Guanacaste', en: 'El Jobo Beach, Guanacaste', short: ['Playa El Jobo', 'El Jobo Beach'], by: 'Y2358' },
    { id: 'monteverde', es: 'Bosque nuboso de Monteverde', en: 'Monteverde cloud forest', short: ['Monteverde', 'Monteverde'], by: 'Isabella Jusková' },
    { id: 'corcovado', es: 'Parque Nacional Corcovado, península de Osa', en: 'Corcovado National Park, Osa Peninsula', short: ['Corcovado', 'Corcovado'], by: 'Bernard Gagnon' },
    { id: 'irazu', es: 'Volcán Irazú, Cartago', en: 'Irazú Volcano, Cartago', short: ['Volcán Irazú', 'Irazú Volcano'], by: 'Bernard Gagnon' }
];

// El lugar de una foto («paisaje-irazu» → Irazú); con otra foto, nada.
export const landscapeOf = (image) => LANDSCAPES.find(({ id }) => image === `paisaje-${id}`);
