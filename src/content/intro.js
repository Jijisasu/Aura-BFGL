// Testi dell'introduzione nell'Aula Magna: massimo 5 paragrafi, mostrati uno alla volta.
// Modifica qui i testi (sono segnaposto) e i tempi.

export const paragraphs = [
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
  'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris. Duis aute irure dolor in reprehenderit in voluptate velit.',
  'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt. Nemo enim ipsam voluptatem quia voluptas sit.',
  'Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet. Quis autem vel eum iure reprehenderit qui in ea voluptate.',
  'At vero eos et accusamus et iusto odio dignissimos ducimus. Et harum quidem rerum facilis est et expedita distinctio.',
].slice(0, 5)

// Tempi in secondi
export const timing = {
  fade: 1.2, // dissolvenza in entrata e in uscita di ogni paragrafo
  hold: 5, // tempo in cui il paragrafo resta fermo a schermo
  gap: 0.3, // pausa tra un paragrafo e il successivo
  leadIn: 0.8, // attesa prima del primo paragrafo (la camera parte subito)
}
