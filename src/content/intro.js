// Testi dello stadio 1: un titolo + 5 paragrafi (segnaposto), mostrati uno alla volta
// mentre si soffia. Modifica qui testi e tempi.

export const title = 'Benvenuto'

export const paragraphs = [
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua.',
  'Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris. Duis aute irure dolor in reprehenderit in voluptate velit.',
  'Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt. Nemo enim ipsam voluptatem quia voluptas sit.',
  'Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet. Quis autem vel eum iure reprehenderit qui in ea voluptate.',
  'At vero eos et accusamus et iusto odio dignissimos ducimus. Et harum quidem rerum facilis est et expedita distinctio.',
].slice(0, 5)

// Tempi in secondi
export const timing = {
  fadeOut: 0.8, // il testo corrente sfuma via
  fadeIn: 1, // il testo successivo compare
  endHold: 4, // a fine stadio l'ultimo paragrafo resta ancora un po', poi sfuma
}
