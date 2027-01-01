/** Lists of boss names are saved as one line, like "dredger,foreman". firestore.rules checks the same shape. */
const MAX_NAMES = 40;
const NAME = /^[A-Za-z][A-Za-z0-9]{0,23}$/;

/** Sorted, so every device writes the same line. Names this build doesn't know are kept, so an old page can't drop a newer trophy. */
export const joinNames = (names: Iterable<string>): string => [...new Set(names)].filter((n) => NAME.test(n)).sort().slice(0, MAX_NAMES).join(',');
export const readNames = (text: unknown): string[] => (typeof text === 'string' ? joinNames(text.split(',')).split(',').filter(Boolean) : []);
