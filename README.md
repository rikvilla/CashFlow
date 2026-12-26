# CashFlow

App per telefono Android per inserire, consultare e modificare i movimenti del foglio Google
"CashFlow" (foglio `DB`) e vedere riepiloghi mensili e grafici (foglio `Charts`).
Il foglio Google e l'xlsx scaricato da Google sono identici anche in Excel.

## Come è fatta

```
Telefono (app installata)
   └─ guscio statico su GitHub Pages      → index.html, manifest, icone (radice del repo)
        └─ web app Google Apps Script     → apps-script/Code.gs + apps-script/Index.html
             └─ foglio Google CashFlow    → fogli DB, Charts, readme
```

- **Guscio** (radice del repo): rende l'app installabile e a schermo intero. Contiene solo
  l'URL della web app; nessun dato, nessun codice di accesso.
- **Web app Apps Script** (`apps-script/`): tutta la logica. Il codice vive nel progetto
  Apps Script legato al foglio; la copia in questo repo serve da archivio e storico.
- **Accesso**: la web app è pubblicata con accesso "Chiunque", protetta da un codice di accesso
  salvato nelle proprietà dello script (non nel sorgente).

## File del repo

| File | A cosa serve | Pubblicato da Pages |
|---|---|---|
| `index.html` | Guscio: carica la web app in un iframe. **Contiene l'URL `/exec`** | sì |
| `manifest.webmanifest` | Nome, icone e modalità a schermo intero dell'app installata | sì |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Icone | sì |
| `apps-script/Code.gs` | Backend dell'app + funzioni di manutenzione (file `CashFlowApp` in Apps Script) | sì, ma inerte |
| `apps-script/Codice.gs` | `onEdit`: data automatica (senza orario) quando scrivi un importo da PC | sì, ma inerte |
| `apps-script/Index.html` | Interfaccia: schede Nuovo / DB / Charts | sì, ma inerte |
| `README.md` | Questo file | no |

`apps-script/Index.html` e `index.html` sono due file diversi: non spostare i file Apps Script
nella radice.

## Cosa NON deve mai finire nel repo

- Il **codice di accesso**.
- Export del foglio (xlsx/csv) o screenshot con i movimenti.

L'URL `/exec` in `index.html` è pubblico per forza di cose: senza codice mostra solo la schermata
di sblocco.

---

## Installazione da zero

### 1. Apps Script (da PC)

1. Apri il foglio CashFlow → **Estensioni → Apps Script**.
2. **+ → Script**, nome `CashFlowApp`: incolla `apps-script/Code.gs`.
   Lo script `Codice.gs` (data automatica) deve contenere **solo** `apps-script/Codice.gs`.
   Tutti i file di un progetto condividono le stesse variabili: incollare `Code.gs` in due file
   dà l'errore `Identifier 'CF' has already been declared`.
3. **+ → HTML**, nome esattamente `Index`: incolla `apps-script/Index.html`.
4. Nel menu a tendina delle funzioni scegli **`setupAccessCode`** → **Esegui** → autorizza.
   Nel "Log di esecuzione" compare il codice di accesso (`xxxx-xxxx-xxxx-xxxx-xxxx`): annotalo
   in un posto sicuro (es. gestore di password).
5. **Esegui il deployment → Nuovo deployment → App web**:
   - Esegui come: **Me**
   - Chi ha accesso: **Chiunque** (non "Chiunque abbia un Account Google")
6. Copia l'URL che termina con `/exec`.

### 2. Guscio su GitHub Pages (da PC)

1. In `index.html` (radice) sostituisci l'attributo `src` dell'iframe con l'URL `/exec`.
2. Carica i file nel repo, con questa struttura.
3. **Settings → Pages → Deploy from a branch → `main` / `(root)`**.
4. Dopo 1–2 minuti l'app è su `https://<utente>.github.io/<repo>/`.

### 3. Telefono

1. Apri `https://<utente>.github.io/<repo>/` in Chrome.
2. Inserisci il codice di accesso (una volta sola: resta salvato).
3. Menu ⋮ → **Installa app** (se non compare, usa la pagina per ~30 secondi e riprova).

---

## Modificare il codice

**Interfaccia o backend (`apps-script/`)**

1. Modifica il file nell'editor Apps Script e salva.
2. **Esegui il deployment → Gestisci deployment → ✏️ → Versione: Nuova versione → Esegui il deployment.**
   Non creare un "Nuovo deployment": cambierebbe l'URL. Lascia "Chiunque".
3. Copia la stessa modifica nel repo (`apps-script/`) e fai commit, così il repo resta allineato.
4. Sul telefono chiudi e riapri l'app.

**Guscio (radice)**: modifica, commit, attendi 1–2 minuti. Serve solo se cambia l'URL `/exec`,
il nome o le icone. Se cambi nome o icone, disinstalla e reinstalla l'app sul telefono.

---

## Passaggio al nuovo anno (es. 2027)

Lo script è legato al singolo foglio. Con "Crea una copia" il codice viene copiato nel nuovo
file, ma **il deployment no**: il nuovo foglio avrà un URL `/exec` e un codice di accesso nuovi.
L'app sul telefono non va reinstallata.

### Fase 1 – preparazione (qualsiasi giorno prima del 1° gennaio, da PC)

1. Apri il foglio dell'anno in corso → **File → Crea una copia**.
   Nome: **`CashFlow_2027`** (l'anno nel nome è obbligatorio). Spunta le stesse opzioni di
   condivisione se te le chiede.
2. Apri la copia → **Estensioni → Apps Script**. Controlla che ci siano:
   - `Codice.gs` con **solo** `onEdit` (da `apps-script/Codice.gs`);
   - `CashFlowApp.gs` (da `apps-script/Code.gs`, versione con `prepareNewYear`);
   - `Index.html` (da `apps-script/Index.html`).
3. Menu funzioni → **`prepareNewYear`** → **Esegui** → autorizza (la copia chiede di nuovo i permessi).
   Il log deve finire con "Foglio pronto per il 2027" e mostrare il **nuovo codice di accesso**:
   annotalo. La funzione si rifiuta di partire se il foglio è già quello dell'anno indicato nel nome,
   così non svuoti per errore il foglio in uso.
4. Controlla la copia: DB senza movimenti (restano le righe segnaposto 2–241, ora con date 2027),
   `Charts!B2` = 2027, Charts tutto a zero, nessun `#ERROR!`.
5. **Esegui il deployment → Nuovo deployment → App web** (Esegui come: Me / Chi ha accesso: **Chiunque**)
   → copia l'URL `/exec` e conservalo (non ancora su GitHub).
6. Prova dal browser del PC: apri l'URL `/exec`, inserisci il nuovo codice, salva un movimento di
   prova, verificalo in DB e Charts, poi eliminalo.

Fino al 31 dicembre l'app continua a scrivere nel foglio dell'anno in corso.

### Fase 2 – il 1° gennaio

1. Su GitHub, in `index.html` (radice), sostituisci l'URL dell'iframe con il nuovo `/exec` → commit.
2. Dopo 1–2 minuti, sul telefono chiudi del tutto l'app e riaprila: chiede il codice → inserisci
   quello nuovo. Se vedi ancora il vecchio anno, è la cache: chiudi e riapri di nuovo.
3. Inserisci un movimento di prova e verifica che compaia nel foglio 2027, poi eliminalo.
4. Se il 1° gennaio, prima del cambio, hai inserito spese dall'app, sono finite nel foglio vecchio:
   spostale a mano (taglia dal DB vecchio, incolla nel DB nuovo nella prima riga libera).
5. Facoltativo: nel foglio vecchio → Gestisci deployment → **Archivia**, se non ti serve più
   consultarlo dal telefono. Il foglio vecchio resta comunque consultabile da Drive.

### Se cambi categorie

Le righe di Charts sono fisse per **6 entrate e 14 uscite**. Se aggiungi o togli categorie vanno
adattati a mano: le righe segnaposto e la formula ID in `DB!A2`, `CF.FIRST_ROW` in `Code.gs`
(devono coincidere) e il layout di Charts.

---

## Checklist di verifica

1. Inserisci un movimento di prova da 0,01 € → messaggio "OK", form svuotato.
2. Scheda **DB**: il movimento è in cima; sul foglio è nella prima riga libera, con ID valorizzato.
3. Scheda **Charts**: tabella adattata allo schermo, zoom con pizzico e pulsanti, totali aggiornati;
   poi i grafici "Entrate-Uscite-Netto" e "Uscite per categoria".
4. Tocca il movimento di prova → **Elimina → Conferma eliminazione**.
5. Importo non valido (`abc`, `0`) → messaggio "KO", campi non svuotati.
6. Da PC scrivi un importo in una riga vuota del DB → compare la data di oggi, **senza orario**.
7. Scarica l'xlsx (File → Scarica → Microsoft Excel) e aprilo in Excel: nessun errore e
   Charts uguale a Google.

---

## Codice di accesso

- **Dove sta**: Apps Script → Impostazioni progetto → Proprietà script → `ACCESS_CODE`.
- **Cambiarlo** (telefono perso, dubbio che sia trapelato): riesegui `setupAccessCode`.
  Il vecchio smette subito di funzionare; l'app chiederà quello nuovo.
- Chi conosce URL e codice può leggere e modificare i movimenti: non condividerlo.

---

## Comportamenti da conoscere

- **Riga di scrittura**: prima riga con B:F vuote a partire da `CF.FIRST_ROW`.
- **Eliminazione**: cancella la riga del foglio; gli ID dei movimenti successivi scalano di uno
  (l'ID è calcolato dal numero di riga).
- **Modifica**: riscrive solo i campi cambiati, così restano intatte eventuali formule
  nell'importo e l'orario nelle date già presenti.
- **Riepiloghi in Charts**: sono formule `SUMIFS` (categoria × mese, anno da `Charts!B2`),
  non tabelle pivot. Le pivot di Google si esportano in xlsx in una forma che Excel rovina.
- **Date senza orario**: app e `onEdit` scrivono solo il giorno. Orari che differiscono di
  millisecondi rendevano l'xlsx illeggibile per Excel quando c'erano le pivot.
- **Formattazione condizionale**: i colori verde/rosso rispetto ai target non compaiono
  nell'app (Apps Script non li restituisce). Usa "Apri il foglio originale nel browser".
- **Tema scuro**: tabella e grafici sono invertiti dall'app; i colori chiari risultano più spenti.
- **Ordine dei grafici**: `CF.CHART_ORDER` in `Code.gs`, per titolo del grafico.
- **Solo online**: senza rete non si può inserire.

## Problemi noti

| Sintomo | Causa | Soluzione |
|---|---|---|
| `401. That's an error` nell'app | Il deployment richiede il login Google | Gestisci deployment → accesso **Chiunque**; verifica che l'URL nel guscio sia quello di quel deployment |
| "Codice di accesso non valido" | Codice errato o rigenerato | Reinserisci; il valore corrente è nelle Proprietà script |
| "Codice di accesso non configurato" | `setupAccessCode` mai eseguita su questo foglio | Eseguila dall'editor |
| Le modifiche al codice non si vedono | Deployment non aggiornato | Gestisci deployment → Nuova versione |
| Il guscio mostra ancora il vecchio URL | Cache di GitHub Pages / del telefono | Attendi 1–2 minuti, chiudi e riapri l'app |
| Movimento salvato ma assente in Charts | Data di un anno diverso da `Charts!B2` | Correggi la data o l'anno in B2 |
| Excel: "We found a problem with some content" | Date con orario + pivot (fogli vecchi) | Esegui `stripTimesFromDates` e `replacePivotsWithFormulas` |
| `#ERROR!` (Formula parse error) in Charts | Formule scritte col separatore sbagliato | Riesegui `replacePivotsWithFormulas`: il log deve dire `separatore: ";"` con lingua Italia |
| Charts tutto a zero a gennaio | Anno in `Charts!B2` non aggiornato | Scrivi l'anno giusto in B2 |
| "Il foglio è cambiato nel frattempo" | Il foglio è stato modificato altrove dopo il caricamento | Tocca "Aggiorna" e riprova |

---

## Manutenzione (funzioni da eseguire dall'editor)

Si lanciano da Apps Script: menu a tendina delle funzioni → nome → **Esegui**. Non serve
ripubblicare il deployment. Entrambe si possono rieseguire senza danni.

| Funzione | Cosa fa | Quando |
|---|---|---|
| `stripTimesFromDates` | Toglie l'orario da tutte le date di `DB!E`, lasciando il giorno | Se compaiono date con orario (es. inserite a mano con data e ora) |
| `replacePivotsWithFormulas` | Sostituisce le pivot di Charts con formule nelle stesse celle, imposta l'anno in `Charts!B2`, sistema "Numero movimenti" e la formattazione condizionale | Una volta su un foglio che ha ancora le pivot |
| `setupAccessCode` | Genera un nuovo codice di accesso per l'app | Primo setup di ogni foglio, o per cambiare codice |
| `prepareNewYear` | Svuota i movimenti, porta i segnaposto e `Charts!B2` all'anno nel nome del file, genera un nuovo codice | Una volta, sulla copia per il nuovo anno |

Prima di eseguirle su un foglio importante: File → Crea una copia, come backup.

