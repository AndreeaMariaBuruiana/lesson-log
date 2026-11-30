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
- **Lecțiile terminate trec singure pe Done** (o lecție *Scheduled* devine *Done* după ce i se termină ora) și apar estompate în listă. **Earned so far** adună lecțiile ținute (*Done*), plătite sau nu; banii neîncasați se văd la *unpaid*.
- **Remindere** pentru fiecare lecție (`js/reminders.js`, `js/notifications.js`):
  - înainte de lecție: 2 zile, 1 zi, 3 ore, 1 oră sau 15 minute, oricâte deodată;
  - **temă de corectat**: notițe despre temă și o întrebare „ai corectat-o?” cu cel mult o zi înainte de lecție. Nu mai vine după ce bifezi *Corrected* (în lecție sau direct din reminder).

### Cum ajung reminderele (fără server)

Pe iPhone, o aplicație web nu poate programa singură o notificare pentru mai târziu (Apple permite doar notificări trimise de un server). De aceea:

- reminderele venite cât timp aplicația a fost închisă apar **sus pe ecranul principal**, până le închizi cu ✕;
- cât timp aplicația e deschisă, fiecare reminder vine și ca **notificare**, la minutul lui. Notificările se pornesc din `•••` → *Turn on notifications* și merg doar cu aplicația deschisă de pe ecranul principal (iOS 16.4 sau mai nou).

Ce reminder ai închis se ține minte doar pe telefon (în `localStorage`), nu intră în backup.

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
