// Dates written the Brazilian way, for messages composed on the server.

/** "2026-11-26" -> "26/11/2026". */
export const brDate = (iso: string) => iso.split('-').reverse().join('/');

/** The month of a date, e.g. "novembro". */
export const monthName = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
