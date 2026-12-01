# LessonLog (personal, iPhone)

Versiunea personală a aplicației LessonLog, refăcută ca **web app instalabilă (PWA)**, ca să ruleze pe iPhone fără Mac și fără cont de Apple Developer. Proiectul e complet separat de tema de la facultate (`ma2026-local-db-…`), care nu a fost modificată.

Aceleași ecrane și reguli ca aplicația Android: lista pe săptămână cu sumarul de venit, filtrele All / Upcoming / Done / Unpaid, adăugare, editare, ștergere cu confirmare, aceleași culori, fontul Fraunces și modul întunecat.

| Android (facultate)                  | Aici                                      |
| ------------------------------------ | ----------------------------------------- |
| Room / SQLite (`lessons.db`)         | IndexedDB (baza de date din Safari)       |
| `LessonDao`                          | `js/db.js`                                |
| `LessonRepository` (cache, mutex)    | `js/repository.js` (același design)       |
| `LessonListViewModel` (săptămână, filtre, sumar) | `js/week.js`                  |
| ecranele Compose                     | `js/app.js` + `css/styles.css`            |
| teste JUnit                          | `tests/logic.test.mjs` (`npm test`)       |

În plus față de aplicația Android:

- **Backup** (butonul `•••` de pe ecranul principal) exportă toate lecțiile într-un fișier `.json` și le poate importa înapoi.
- **Calendarul săptămânii** pe ecranul de adăugare / editare: arată toate lecțiile din săptămâna datei alese, cu lecția nouă evidențiată. O zi se alege și cu o atingere pe ea, iar dacă ora se suprapune cu altă lecție apare un avertisment (`weekAgenda`, `overlappingLessons` din `js/week.js`).
- **Lecțiile terminate trec singure pe Done** (o lecție *Scheduled* devine *Done* după ce i se termină ora) și sunt marcate automat ca plătite (*Paid* se poate debifa manual); apar estompate în listă. **Earned so far** adună lecțiile ținute (*Done*), plătite sau nu; banii neîncasați se văd la *unpaid*.
- **Clasa elevului** (5–8), aleasă dintr-o listă, în loc de materie. Lecțiile mai vechi, fără clasă, o primesc când le editezi.
- **Temă de corectat** la fiecare lecție: notițe despre temă și bifa *Corrected*. Până o bifezi, lecția apare în listă cu „Homework to correct”.

## 1. Încercat pe calculator

```
npm start          # http://localhost:8080
npm test           # testele pentru logică
```

Nu are dependențe și nu are pas de build, e nevoie doar de Node.

## 2. Publicat online (o singură dată)

iPhone-ul instalează aplicația de la o adresă **HTTPS**. Cea mai simplă variantă gratuită e GitHub Pages:

1. Creezi pe GitHub un repository nou, de ex. `lesson-log`. Pe planul gratuit, Pages merge doar cu repository **public**. Codul e public, dar **lecțiile tale nu**: ele stau doar pe telefon.
2. Din acest folder:
   ```
   git add .
   git commit -m "LessonLog personal PWA"
   git remote add origin https://github.com/<utilizator>/lesson-log.git
   git push -u origin main
   ```
3. Pe GitHub: **Settings → Pages → Source: Deploy from a branch → `main` / `(root)` → Save**.
4. După un minut aplicația e la `https://<utilizator>.github.io/lesson-log/`.

Dacă vrei repository privat: **Cloudflare Pages** (gratuit) acceptă și repository-uri private. Conectezi repo-ul, fără comandă de build, cu folderul de output `/`.

## 3. Instalat pe iPhone

1. Deschizi adresa în **Safari** (nu în Chrome).
2. Butonul **Share** → **Add to Home Screen** → **Add**.
3. Deschizi LessonLog de pe ecranul principal: rulează pe tot ecranul, ca o aplicație, și merge și fără internet.

## Bine de știut

- **Datele sunt legate de adresă.** Dacă muți aplicația pe altă adresă, lecțiile nu vin automat: faci **Export backup** pe vechea adresă și **Import backup** pe cea nouă.
- **Fă din când în când Export backup** (în Files / iCloud Drive). Dacă ștergi aplicația de pe ecranul principal, iOS îi șterge și datele.
- **Actualizări:** după ce publici o versiune nouă (`git push`), aplicația o descarcă singură în fundal și o folosește de la următoarea pornire. Dacă schimbi ce fișiere există, actualizează lista `APP_FILES` și numele `CACHE` din `sw.js`.
- Iconițele din `icons/` sunt PNG-uri, pentru că iOS nu acceptă SVG ca iconiță pe ecranul principal.
