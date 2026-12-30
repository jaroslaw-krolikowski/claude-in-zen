// What the user sees while Claude works, in the language set as "lang" in the config.
const WORDS = {
  en: {
    working: 'Claude is working in Zen',
    doing: {
      goto: 'is opening a page', back: 'is going back', reload: 'is reloading', click: 'is clicking', type: 'is typing', select: 'is choosing', check: 'is ticking', key: 'is using the keyboard',
      hover: 'is pointing', wait: 'is waiting for the page', js: 'is running code on the page', read: 'is reading', scroll: 'is scrolling', shot: 'is taking a screenshot', upload: 'is adding a file',
    },
  },
  pl: {
    working: 'Claude pracuje w Zenie',
    doing: {
      goto: 'otwiera stronę', back: 'wraca', reload: 'odświeża stronę', click: 'klika', type: 'pisze', select: 'wybiera z listy', check: 'zaznacza', key: 'używa klawiatury',
      hover: 'najeżdża kursorem', wait: 'czeka na stronę', js: 'uruchamia kod na stronie', read: 'czyta', scroll: 'przewija', shot: 'robi zrzut', upload: 'dodaje plik',
    },
  },
};
export const words = (lang) => WORDS[lang] ?? WORDS.en;
