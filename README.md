<p align="center"><img src="docs/hero.svg" width="100%" alt="claude-in-zen: one Claude for every account you're signed in to. A cursor works in three Zen containers, Work, Client and Personal, one after another."></p>

<p align="center">
<a href="#get-started"><b>Get started</b></a> &nbsp;·&nbsp; <a href="#every-account-side-by-side">Containers</a> &nbsp;·&nbsp; <a href="#speed-up-everyday-tasks">Examples</a> &nbsp;·&nbsp; <a href="#stay-in-control">Control</a> &nbsp;·&nbsp; <a href="#faq">FAQ</a> &nbsp;·&nbsp; <a href="#reference">Reference</a> &nbsp;·&nbsp; <a href="#po-polsku">Po polsku</a>
</p>

<p align="center"><sub>For macOS, Claude Code and <a href="https://zen-browser.app">Zen Browser</a>. No extension, no dependencies. An independent project, not made or endorsed by Anthropic or Zen.</sub></p>

## Every account, side by side

Zen keeps logins apart in containers. claude-in-zen works in all of them: name the container, and Claude uses that account. One request can go through several.

<img src="docs/containers.gif" width="100%" alt="Asked what is unread in each account, Claude opens the same mail site in the Work, Client and Personal containers and reports 3, 1 and 2 unread messages.">

- **Same site, different accounts.** Work, client and personal logins stay open at once. No signing out, no second browser profile.
- **Your container names.** Claude sees the names you gave them in Zen, so "check the client's inbox" is enough.
- **No guessing.** Every new page needs a named container. If the containers can't be matched with certainty, the tool refuses to work.

## Speed up everyday tasks

<table>
<tr>
<td width="50%" valign="top"><img src="docs/metrics.gif" alt="Claude switches a dashboard from November to December and reports that sign-ups grew from 560 to 748."><h3>Pull numbers from a dashboard</h3>Claude sets the filters, reads the figures and gives you the comparison. No export needed.</td>
<td width="50%" valign="top"><img src="docs/spreadsheet.gif" alt="Claude types a coffee order with formulas into a sheet and reports the total, $169."><h3>Fill in a spreadsheet</h3>Rows, formulas and totals go in cell by cell, then Claude reads the result back. Also tested in Excel Online.</td>
</tr>
<tr>
<td valign="top"><img src="docs/research.gif" alt="Claude reads three pricing pages and finds the cheapest plan per seat."><h3>Compare offers</h3>Claude goes through the pages, picks out price and terms, and does the maths.</td>
<td valign="top"><img src="docs/crm.gif" alt="Claude fills in a CRM form with contact, outcome, date, next step and notes, then saves a draft."><h3>Log a call in your CRM</h3>Say what happened in one sentence. Claude fills in the form and leaves a draft for you to check.</td>
</tr>
<tr>
<td valign="top"><img src="docs/calendar.gif" alt="Claude opens meetings in a calendar and books rooms for the two that have none."><h3>Get ready for the day</h3>Claude opens each meeting, books the missing rooms and tells you what to read first.</td>
<td valign="top"><img src="docs/files.gif" alt="Claude ticks invoices and photos in a web drive and moves them to their folders."><h3>Sort files in a web drive</h3>Invoices to one folder, photos to another. Anything unclear stays where it is.</td>
</tr>
<tr>
<td valign="top"><img src="docs/email.gif" alt="Claude ticks three newsletters in an inbox and asks before deleting them."><h3>Clear out newsletters</h3>Claude finds and ticks them, then asks before anything is deleted.</td>
<td valign="top"><img src="docs/testing.gif" alt="Claude tries a discount code in a local shop and reports the failing request and the console error."><h3>Test the app you're building</h3>Claude Code clicks through your page and gets the failed requests and console errors along with it.</td>
</tr>
</table>

<sub>All clips show the real tool working in Zen on made-up pages. The tasks and the wording of the answers were scripted, the values come from the pages. You can <a href="docs/demo.mjs">record them again</a>.</sub>

## Core capabilities

**Reach the web that has no API.** Admin consoles, internal portals, old tools behind single sign-on: if you can open it in Zen, Claude can work there with the login you already have. That includes frames from other domains and shadow DOM.

**Many steps in one go.** Claude sends a list of steps (click, type, choose, wait, read) and gets back only what changed, or only the matching table rows. Fewer round trips, fewer tokens.

**Do it once, repeat it by name.** Steps that worked can be saved as a recipe with variables. In one test, reading a filtered log took about 615 tokens step by step and about 160 as a recipe that returned fewer columns.

**Work next to other tools.** Zen allows one remote session at a time. claude-in-zen takes it for a moment, gives it back after a second of quiet, and waits its turn when a script of yours is using it.

## Stay in control

**You see it work.** An orange frame, a label and a moving cursor show where Claude is and what it is doing. Zen doesn't jump in front of your other windows. Plain reading happens in the background.

**Your tabs stay yours.** Claude can read and click in them, but won't close them or send them to another address.

**You choose the sites.** Block a site for good, or switch to a list where each site needs your approval in each container.

**You can look back.** A local log records the time, container, site and kind of step. It never holds typed text, scripts or address parameters.

> [!WARNING]
> **Know the risks.** Claude acts with your logins, and a web page can hide instructions meant to mislead it. By default every site is allowed, and asking before sending or deleting is an instruction to Claude, not a technical lock. Block your bank, start with sites you trust, and watch the first runs. While Zen's remote port is open, other programs on your Mac can control the browser too.

```bash
node bin/claude-in-zen.mjs block mybank.example
```

## Get started

You need macOS, [Zen Browser](https://zen-browser.app), [Claude Code](https://claude.com/claude-code) and Node 22 or newer.

**1. Get the code.** There is nothing to install or build.

```bash
git clone https://github.com/jaroslaw-krolikowski/claude-in-zen.git
```

**2. Start Zen with remote control.** Quit Zen first, then:

```bash
open -a Zen --args --marionette --remote-debugging-port 9222
```

**3. Check the connection.** This also prints the command that adds the tool to Claude Code. Run that command, then start a new Claude Code session.

```bash
node claude-in-zen/bin/claude-in-zen.mjs doctor
```

**4. Ask for something.**

> In Zen, open Wikipedia in the Personal container and tell me today's featured article.

## FAQ

<details><summary><b>How is this different from Claude in Chrome?</b></summary><br>

Claude in Chrome is Anthropic's own extension for Chrome. claude-in-zen is an independent tool for Zen, which is built on Firefox. It is made around Zen's containers and works only with Claude Code.
</details>

<details><summary><b>Does it need a browser extension?</b></summary><br>

No. It talks to Zen through WebDriver BiDi, the browser's built-in remote control.
</details>

<details><summary><b>Does it send my data anywhere?</b></summary><br>

The tool itself talks only to Zen on your computer. What Claude reads from a page goes to Claude, like anything else in a Claude Code session.
</details>

<details><summary><b>Does it start on its own?</b></summary><br>

No. It acts only when Claude Code calls it.
</details>

<details><summary><b>Why can't it see all my tabs?</b></summary><br>

It lists the tabs Zen shares over remote control. After a restart, tabs from the restored session may be missing, probably until you click them. Zen's settings and add-on pages are left out on purpose.
</details>

<details><summary><b>Does it work on Windows or Linux?</b></summary><br>

It was only made for and tested on macOS.
</details>

---

## Reference

### Tools

| Tool | What it does |
| --- | --- |
| `zen_tabs` | lists containers and tabs, opens a tab, closes one that Claude opened |
| `zen_read` | reads a page as an outline with controls, as text or as tables; `find` keeps only matching lines |
| `zen_do` | runs a list of steps in one tab and reports what changed |

Steps: `goto`, `back`, `reload`, `click`, `type`, `text`, `select`, `check`, `key`, `hover`, `wait`, `js`, `read`, `scroll`, `shot`, `upload`. The three definitions take about 2,800 characters of context.

Everything also works from a terminal. `node bin/claude-in-zen.mjs help` lists the commands.

### Recipes

`save: "name"` in `zen_do` keeps the steps that worked, and `{{x}}` marks a variable. Inside JavaScript a variable always becomes a quoted string, so a value can't turn into code.

```bash
node bin/claude-in-zen.mjs recipe name x=value
```

Recipes are stored in `~/.config/claude-in-zen/recipes`, together with any text typed directly in the steps. Pass private values as variables.

### Settings

`~/.config/claude-in-zen/config.json`, all optional:

| Setting | Default | Meaning |
| --- | --- | --- |
| `access` | `"all"` | `"listed"` asks about each site in each container |
| `blocked` | `[]` | sites Claude never opens or reads |
| `show` | `true` | work in the visible tab; `false` works in the background |
| `notify` | `true` | macOS notification when work starts |
| `lang` | `"en"` | language of the label and notification: `"en"` or `"pl"` |
| `uploads` | `[]` | folders files may be uploaded from |
| `port` | `9222` | Zen's remote port |

Uploads are off by default. They need a folder in `uploads` and `dom.file.createInChild` set to `true` in Zen's `about:config`.

### Excel Online

- Pick a cell or range through the name box: `{type:"css=input[aria-label*='Name Box']", text:"A1", submit:true}`.
- `{text:"…", grid:true}` types rows: a tab moves to the next column, a new line starts the next row in the first column.
- Formulas are typed slowly (13 of them took about 20 seconds), because Excel's suggestions otherwise replace them.
- The decimal separator depends on Excel's language.

### How it works

- **Session.** Taken for each call and released after one second. If another program holds it, the tool waits up to 45 seconds and never takes it by force.
- **Containers.** Names come from the profile's `containers.json`. If their number doesn't match what Zen reports, the tool stops.
- **Tabs.** Zen renumbers tabs in every session, so they are recognised by container and address. Only hashes of addresses are kept on disk.
- **Typing.** Pasting your clipboard is blocked. If Tab would carry the text out of the page into the address bar, typing stops with an error.

### Status

Version 0.1.0, tested on Zen 1.28b (30 December 2026).

- Checked by hand on Excel Online, Wikipedia and an admin panel behind single sign-on.
- Not checked: reading a whole Excel sheet at once, saving changes in that admin panel, and whether macOS actually shows the notifications.

### Tests

```bash
npm test
```

```bash
npm run test:zen
```

The second set starts its own Zen without a window, with a temporary profile and other ports. Your Zen isn't touched. `node docs/demo.mjs` records the clips the same way and needs `swift`.

### Credits and licence

MIT, see [LICENSE](LICENSE).

- `src/page/walker.js` comes from [zenpilot](https://github.com/beSaif/zenpilot) 0.11.0. Some functions in `src/page/snippets.mjs` and the port checks are based on it (MIT).
- [open-claude-in-chrome](https://github.com/noemica-io/open-claude-in-chrome) was a reference for the architecture and feature set. None of its code is used.
- The layout of this page is inspired by Anthropic's [Claude in Chrome](https://claude.com/claude-in-chrome) page. Claude is a trademark of Anthropic.

---

## Po polsku

**Jeden Claude do wszystkich kont, na których jesteś zalogowany.** Claude Code czyta strony, klika i pisze w przeglądarce Zen, w kontenerze, który wskażesz, a Ty widzisz każdy ruch. Dla macOS, bez wtyczki i bez zależności. Projekt jest niezależny: nie stoi za nim ani nie poleca go Anthropic ani Zen.

[Kontenery](#wszystkie-konta-obok-siebie) · [Przykłady](#szybciej-z-codziennymi-zadaniami) · [Możliwości](#najważniejsze-możliwości) · [Kontrola](#masz-kontrolę) · [Jak zacząć](#jak-zacząć) · [Pytania](#pytania-i-odpowiedzi) · [Szczegóły](#szczegóły-techniczne)

### Wszystkie konta obok siebie

Zen trzyma logowania osobno, w kontenerach. claude-in-zen działa we wszystkich: podajesz nazwę kontenera, a Claude używa tego konta. Jedno polecenie może przejść przez kilka kontenerów.

<img src="docs/containers.gif" width="100%" alt="Claude otwiera tę samą pocztę w kontenerach Work, Client i Personal i podaje liczbę nieprzeczytanych wiadomości: 3, 1 i 2.">

- **Ta sama strona, różne konta.** Konto służbowe, klienta i prywatne są otwarte jednocześnie. Bez wylogowywania i bez drugiego profilu przeglądarki.
- **Twoje nazwy kontenerów.** Claude widzi nazwy nadane w Zenie, więc wystarczy „sprawdź pocztę klienta”.
- **Bez zgadywania.** Każda nowa strona wymaga podania kontenera. Gdy kontenerów nie da się dopasować z pewnością, narzędzie odmawia pracy.

### Szybciej z codziennymi zadaniami

<table>
<tr>
<td width="50%" valign="top"><img src="docs/metrics.gif" alt="Claude przełącza panel z listopada na grudzień i podaje wzrost rejestracji z 560 do 748."><h4>Liczby z panelu</h4>Claude ustawia filtry, odczytuje wartości i podaje porównanie. Bez eksportu.</td>
<td width="50%" valign="top"><img src="docs/spreadsheet.gif" alt="Claude wpisuje do arkusza zamówienie na kawę z formułami i podaje sumę 169 dolarów."><h4>Wypełnianie arkusza</h4>Claude wpisuje wiersze, formuły i sumy komórka po komórce, a potem odczytuje wynik. Sprawdzone też w Excelu Online.</td>
</tr>
<tr>
<td valign="top"><img src="docs/research.gif" alt="Claude czyta trzy cenniki i znajduje plan najtańszy w przeliczeniu na osobę."><h4>Porównanie ofert</h4>Claude przechodzi przez strony, wybiera ceny i warunki, a potem liczy, co się opłaca.</td>
<td valign="top"><img src="docs/crm.gif" alt="Claude wypełnia w CRM kontakt, wynik, datę, następny krok i notatki, po czym zapisuje szkic."><h4>Rozmowa zapisana w CRM</h4>Mówisz jednym zdaniem, co ustalono. Claude wypełnia formularz i zostawia szkic do sprawdzenia.</td>
</tr>
<tr>
<td valign="top"><img src="docs/calendar.gif" alt="Claude otwiera spotkania w kalendarzu i rezerwuje sale dla dwóch, które ich nie mają."><h4>Przygotowanie dnia</h4>Claude otwiera spotkania, rezerwuje brakujące sale i mówi, co przeczytać wcześniej.</td>
<td valign="top"><img src="docs/files.gif" alt="Claude zaznacza faktury i zdjęcia na dysku w przeglądarce i przenosi je do folderów."><h4>Porządek na dysku</h4>Faktury do jednego folderu, zdjęcia do drugiego. To, co niejasne, zostaje na miejscu.</td>
</tr>
<tr>
<td valign="top"><img src="docs/email.gif" alt="Claude zaznacza w poczcie trzy newslettery i pyta, czy je usunąć."><h4>Sprzątanie newsletterów</h4>Claude je znajduje i zaznacza, a przed usunięciem pyta.</td>
<td valign="top"><img src="docs/testing.gif" alt="Claude wpisuje kod rabatowy w lokalnym sklepie i podaje nieudane żądanie oraz błąd z konsoli."><h4>Testowanie własnej aplikacji</h4>Claude Code przeklikuje Twoją stronę i od razu dostaje nieudane żądania oraz błędy z konsoli.</td>
</tr>
</table>

<sub>Nagrania pokazują prawdziwe działanie narzędzia w Zenie na zmyślonych stronach. Polecenia i treść odpowiedzi były przygotowane wcześniej, a wartości pochodzą ze stron. Możesz <a href="docs/demo.mjs">nagrać je ponownie</a>.</sub>

### Najważniejsze możliwości

**Dociera tam, gdzie nie ma API.** Panele administracyjne, wewnętrzne portale, stare systemy za logowaniem firmowym: jeśli otwierasz je w Zenie, Claude może tam pracować na Twoim logowaniu. Działa też w ramkach z innych domen i w shadow DOM.

**Wiele kroków naraz.** Claude wysyła listę kroków (kliknij, wpisz, wybierz, poczekaj, odczytaj) i dostaje z powrotem tylko to, co się zmieniło, albo tylko pasujące wiersze tabeli. To mniej wywołań i mniej tokenów.

**Raz zrobione, potem uruchamiane po nazwie.** Kroki, które zadziałały, można zapisać jako przepis ze zmiennymi. W jednym teście odczyt przefiltrowanego logu zajął ok. 615 tokenów krok po kroku i ok. 160 jako przepis, który zwracał mniej kolumn.

**Nie przeszkadza innym narzędziom.** Zen pozwala na jedną zdalną sesję naraz. claude-in-zen bierze ją na chwilę, oddaje po sekundzie bezczynności i czeka na swoją kolej, gdy używa jej Twój skrypt.

### Masz kontrolę

**Widzisz, co robi.** Pomarańczowa ramka, podpis i ruchomy kursor pokazują, gdzie jest Claude i co robi. Zen nie wyskakuje na wierzch innych okien. Samo czytanie odbywa się w tle.

**Twoje karty zostają Twoje.** Claude może w nich czytać i klikać, ale ich nie zamknie ani nie przeniesie na inny adres.

**Wybierasz strony.** Możesz zablokować stronę na stałe albo włączyć listę, na której każda strona wymaga Twojej zgody osobno w każdym kontenerze.

**Możesz sprawdzić, co było.** Lokalny dziennik zapisuje czas, kontener, stronę i rodzaj kroku. Nie zapisuje wpisywanego tekstu, skryptów ani parametrów adresów.

> [!WARNING]
> **Poznaj ryzyko.** Claude działa na Twoich kontach, a strona może zawierać ukryte instrukcje, które mają go zmylić. Domyślnie wszystkie strony są dozwolone, a pytanie przed wysłaniem lub usunięciem to instrukcja dla Claude, nie techniczna blokada. Zablokuj bank, zacznij od stron, którym ufasz, i obserwuj pierwsze zadania. Gdy zdalny port Zena jest otwarty, przeglądarką mogą sterować też inne programy na Twoim Macu.

```bash
node bin/claude-in-zen.mjs block mojbank.example
```

### Jak zacząć

Potrzebujesz macOS, [Zena](https://zen-browser.app), [Claude Code](https://claude.com/claude-code) i Node 22 lub nowszego.

**1. Pobierz kod.** Niczego nie trzeba instalować ani budować.

```bash
git clone https://github.com/jaroslaw-krolikowski/claude-in-zen.git
```

**2. Uruchom Zena ze zdalnym sterowaniem.** Najpierw go zamknij, potem:

```bash
open -a Zen --args --marionette --remote-debugging-port 9222
```

**3. Sprawdź połączenie.** Ta komenda wypisuje też polecenie, które dodaje narzędzie do Claude Code. Uruchom je i otwórz nową sesję Claude Code.

```bash
node claude-in-zen/bin/claude-in-zen.mjs doctor
```

**4. Poproś o coś.**

> Otwórz w Zenie Wikipedię w kontenerze Personal i powiedz, jaki jest dziś artykuł na medal.

Polskie podpisy na stronie i powiadomienia włącza `"lang": "pl"` w `~/.config/claude-in-zen/config.json`.

### Pytania i odpowiedzi

<details><summary><b>Czym to się różni od Claude in Chrome?</b></summary><br>

Claude in Chrome to własna wtyczka Anthropic do Chrome. claude-in-zen to niezależne narzędzie do Zena, który jest zbudowany na Firefoksie. Powstało z myślą o kontenerach Zena i działa tylko z Claude Code.
</details>

<details><summary><b>Czy potrzebna jest wtyczka do przeglądarki?</b></summary><br>

Nie. Narzędzie łączy się z Zenem przez WebDriver BiDi, czyli wbudowane zdalne sterowanie przeglądarki.
</details>

<details><summary><b>Czy moje dane gdzieś trafiają?</b></summary><br>

Samo narzędzie łączy się tylko z Zenem na Twoim komputerze. To, co Claude przeczyta na stronie, trafia do Claude, tak jak wszystko inne w sesji Claude Code.
</details>

<details><summary><b>Czy uruchamia się samo?</b></summary><br>

Nie. Działa tylko wtedy, gdy wywoła je Claude Code.
</details>

<details><summary><b>Dlaczego nie widzi wszystkich moich kart?</b></summary><br>

Lista pokazuje karty, które Zen udostępnia przez zdalne sterowanie. Po restarcie może brakować kart z przywróconej sesji, prawdopodobnie dopóki ich nie klikniesz. Ustawienia i strony dodatków Zena są pomijane celowo.
</details>

<details><summary><b>Czy działa na Windowsie albo Linuksie?</b></summary><br>

Powstało tylko dla macOS i tylko tam było testowane.
</details>

### Szczegóły techniczne

**Narzędzia**

| Narzędzie | Co robi |
| --- | --- |
| `zen_tabs` | pokazuje kontenery i karty, otwiera kartę, zamyka kartę otwartą przez Claude |
| `zen_read` | czyta stronę jako układ z kontrolkami, tekst albo tabele; `find` zostawia tylko pasujące wiersze |
| `zen_do` | wykonuje listę kroków w jednej karcie i podaje, co się zmieniło |

Wszystko działa też z terminala. Listę komend pokazuje `node bin/claude-in-zen.mjs help`.

**Przepisy.** `save: "nazwa"` w `zen_do` zapisuje kroki, które zadziałały, a `{{x}}` oznacza zmienną. W kodzie JavaScript zmienna zawsze staje się tekstem w cudzysłowie, więc wartość nie zamieni się w kod. Przepisy leżą w `~/.config/claude-in-zen/recipes` razem z tekstem wpisanym wprost w krokach, dlatego dane prywatne podawaj jako zmienne.

```bash
node bin/claude-in-zen.mjs recipe nazwa x=wartość
```

**Ustawienia** w `~/.config/claude-in-zen/config.json`, wszystkie opcjonalne:

| Ustawienie | Domyślnie | Znaczenie |
| --- | --- | --- |
| `access` | `"all"` | `"listed"` pyta o każdą stronę w każdym kontenerze |
| `blocked` | `[]` | strony, których Claude nigdy nie otworzy ani nie przeczyta |
| `show` | `true` | praca w widocznej karcie; `false` oznacza pracę w tle |
| `notify` | `true` | powiadomienie macOS na początku pracy |
| `lang` | `"en"` | język podpisu i powiadomienia: `"en"` albo `"pl"` |
| `uploads` | `[]` | foldery, z których można wgrywać pliki |
| `port` | `9222` | zdalny port Zena |

Wgrywanie plików jest domyślnie wyłączone. Wymaga folderu w `uploads` i ustawienia `dom.file.createInChild` na `true` w `about:config` Zena.

**Excel Online**

- Komórkę lub zakres wybiera się przez pole nazwy: `{type:"css=input[aria-label*='Name Box']", text:"A1", submit:true}`.
- `{text:"…", grid:true}` wpisuje wiersze: tabulator to następna kolumna, a nowa linia to następny wiersz od pierwszej kolumny.
- Formuły są wpisywane powoli (13 formuł zajęło ok. 20 sekund), bo inaczej podmieniają je podpowiedzi Excela.
- Separator dziesiętny zależy od języka Excela.

**Jak to działa**

- **Sesja.** Narzędzie bierze ją na czas wywołania i oddaje po sekundzie. Gdy trzyma ją inny program, czeka do 45 sekund i nigdy nie odbiera jej siłą.
- **Kontenery.** Nazwy pochodzą z pliku `containers.json` profilu. Gdy ich liczba nie zgadza się z tym, co podaje Zen, narzędzie przerywa.
- **Karty.** Zen numeruje je od nowa w każdej sesji, więc są rozpoznawane po kontenerze i adresie. Na dysku zostają tylko skróty adresów.
- **Pisanie.** Wklejanie Twojego schowka jest zablokowane. Gdyby tabulator miał wynieść tekst ze strony do paska adresu, pisanie kończy się błędem.

**Stan.** Wersja 0.1.0, testowana na Zenie 1.28b (30 grudnia 2026). Sprawdzona ręcznie w Excelu Online, na Wikipedii i w panelu administracyjnym za logowaniem firmowym. Nie sprawdzono odczytu całego arkusza Excela naraz, zapisywania zmian w tym panelu ani tego, czy macOS faktycznie pokazuje powiadomienia.

**Testy.** `npm test` sprawdza podstawy, a `npm run test:zen` uruchamia osobnego Zena bez okna, z tymczasowym profilem i na innych portach. Twojego Zena nie dotyka.

**Licencja.** MIT, zobacz [LICENSE](LICENSE). Część kodu pochodzi z projektu [zenpilot](https://github.com/beSaif/zenpilot) (MIT), a szczegóły są w części [Credits and licence](#credits-and-licence).
