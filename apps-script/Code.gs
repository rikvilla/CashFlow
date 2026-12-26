/**
 * CashFlow – web app mobile per inserire, consultare e modificare i movimenti
 * del foglio "DB" e visualizzare il foglio "Charts".
 * Script legato al foglio (Estensioni → Apps Script). Vedi README per il deploy.
 */

const CF = {
  DB_SHEET: 'DB',
  CHARTS_SHEET: 'Charts',
  CAT_SHEET: 'readme',
  // Prima riga dei movimenti reali: le righe 2–241 sono le voci segnaposto
  // (12 per categoria). Deve restare coerente con la formula ID in DB!A2.
  FIRST_ROW: 242,
  DATE_FORMAT: 'dd"/"mm"/"yy',
  // Ordine dei grafici nella scheda Charts, per titolo (basta una parte del titolo).
  // I grafici non elencati vengono dopo, nell'ordine in cui sono sul foglio.
  CHART_ORDER: ['Entrate-Uscite-Netto', 'Uscite per categoria'],
  MAX_DESC: 200
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('CashFlow')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // Necessario perché l'app installabile (cartella pwa/) la carica in un iframe.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ---------- Accesso ---------- */

/**
 * Da eseguire UNA volta dall'editor (menu funzioni → setupAccessCode → Esegui):
 * genera il codice di accesso e lo mostra nel log di esecuzione.
 * Rieseguirla genera un codice nuovo e invalida quello vecchio.
 */
function setupAccessCode() {
  const raw = Utilities.getUuid().replace(/-/g, '').slice(0, 20); // 80 bit casuali
  PropertiesService.getScriptProperties().setProperty('ACCESS_CODE', raw);
  Logger.log('Codice di accesso: ' + raw.match(/.{4}/g).join('-'));
}

/**
 * La web app è pubblicata con accesso "Chiunque" (il login Google non funziona
 * dentro l'app installata), quindi ogni chiamata deve presentare il codice segreto.
 * Il codice sta nelle proprietà dello script, mai nel codice sorgente.
 */
function checkAccess_(code) {
  const expected = PropertiesService.getScriptProperties().getProperty('ACCESS_CODE');
  if (!expected) throw new Error('Codice di accesso non configurato: esegui setupAccessCode dall\'editor.');
  const given = String(code || '').toLowerCase().replace(/[^0-9a-f]/g, '');
  if (given !== expected) {
    Utilities.sleep(1500); // rallenta eventuali tentativi a raffica
    throw new Error('ACCESSO_NEGATO');
  }
}

/* ---------- API chiamate dal client (google.script.run) ---------- */

function apiInit(code) {
  checkAccess_(code);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return {
    groups: readCategoryGroups_(ss),
    today: Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd'),
    sheetUrl: ss.getUrl(),
    title: ss.getName()
  };
}

function apiList(code) {
  checkAccess_(code);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getSheet_(ss, CF.DB_SHEET);
  const tz = ss.getSpreadsheetTimeZone();
  const values = readDataBlock_(sheet);
  const rows = [];
  values.forEach(function (r, i) {
    if (isEmptyRow_(r)) return;
    rows.push({
      row: CF.FIRST_ROW + i,
      id: r[0] === '' ? null : r[0],
      desc: String(r[1]),
      cat: String(r[2]),
      // Importo non numerico (es. testo "2.5") viene passato com'è, così l'app lo evidenzia.
      amount: typeof r[3] === 'number' ? r[3] : null,
      amountRaw: String(r[3]),
      date: toIso_(r[4], tz),
      imp: String(r[5]).trim().toUpperCase() === 'SI',
      sig: signature_(r, tz)
    });
  });
  return rows;
}

function apiAdd(code, input) {
  checkAccess_(code);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const data = validate_(input, ss);
  return withLock_(function () {
    const sheet = getSheet_(ss, CF.DB_SHEET);
    const values = readDataBlock_(sheet);
    // Non si può usare appendRow: la colonna A contiene la formula ID fino in fondo,
    // quindi "l'ultima riga" per Sheets è la fine del foglio, fuori dalle pivot.
    let offset = -1;
    for (let i = 0; i < values.length; i++) {
      if (isEmptyRow_(values[i])) { offset = i; break; }
    }
    if (offset < 0) throw new Error('Il foglio DB è pieno: aggiungi righe in fondo al foglio.');
    const row = CF.FIRST_ROW + offset;

    sheet.getRange(row, 2, 1, 5).setValues([[
      safeText_(data.desc), data.cat, data.amount, data.dateObj, data.imp ? 'SI' : ''
    ]]);
    sheet.getRange(row, 5).setNumberFormat(CF.DATE_FORMAT);
    SpreadsheetApp.flush();

    const limit = pivotLastRow_(ss);
    return {
      row: row,
      warning: limit && row > limit
        ? 'Riga ' + row + ' oltre l\'intervallo delle pivot (fino a riga ' + limit +
          '): il movimento è salvato ma non compare in Charts. Estendi l\'intervallo delle pivot.'
        : ''
    };
  });
}

function apiUpdate(code, row, sig, input) {
  checkAccess_(code);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const data = validate_(input, ss);
  return withLock_(function () {
    const sheet = getSheet_(ss, CF.DB_SHEET);
    const tz = ss.getSpreadsheetTimeZone();
    const cur = currentRow_(sheet, row, sig, tz);

    // Scrivo solo i campi cambiati: così restano intatti eventuali formule
    // nell'importo (es. "=80+55") e l'orario nelle date già presenti.
    if (String(cur[1]) !== data.desc) sheet.getRange(row, 2).setValue(safeText_(data.desc));
    if (String(cur[2]) !== data.cat) sheet.getRange(row, 3).setValue(data.cat);
    if (!(typeof cur[3] === 'number' && Math.abs(cur[3] - data.amount) < 0.005)) {
      sheet.getRange(row, 4).setValue(data.amount);
    }
    if (toIso_(cur[4], tz) !== data.date) {
      sheet.getRange(row, 5).setValue(data.dateObj).setNumberFormat(CF.DATE_FORMAT);
    }
    const wasImp = String(cur[5]).trim().toUpperCase() === 'SI';
    if (wasImp !== data.imp) sheet.getRange(row, 6).setValue(data.imp ? 'SI' : '');
    SpreadsheetApp.flush();
    return { row: row };
  });
}

function apiDelete(code, row, sig) {
  checkAccess_(code);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return withLock_(function () {
    const sheet = getSheet_(ss, CF.DB_SHEET);
    currentRow_(sheet, row, sig, ss.getSpreadsheetTimeZone());
    sheet.deleteRow(row);
    SpreadsheetApp.flush();
    return { row: row };
  });
}

function apiCharts(code) {
  checkAccess_(code);
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getSheet_(ss, CF.CHARTS_SHEET);
  SpreadsheetApp.flush();

  const range = sheet.getDataRange();
  let values = range.getDisplayValues();
  let lastRow = 0, lastCol = 0;
  values.forEach(function (r, i) {
    r.forEach(function (v, j) {
      if (v !== '') { lastRow = Math.max(lastRow, i + 1); lastCol = Math.max(lastCol, j + 1); }
    });
  });
  const table = { values: [], backgrounds: [], bold: [] };
  if (lastRow > 0) {
    const used = sheet.getRange(1, 1, lastRow, lastCol);
    table.values = used.getDisplayValues();
    table.backgrounds = used.getBackgrounds();
    table.bold = used.getFontWeights().map(function (r) {
      return r.map(function (w) { return w === 'bold'; });
    });
  }

  const charts = sheet.getCharts()
    .map(function (chart) { return { chart: chart, rank: chartRank_(chart), info: chart.getContainerInfo() }; })
    .sort(function (a, b) {
      return a.rank - b.rank ||
        a.info.getAnchorRow() - b.info.getAnchorRow() ||
        a.info.getAnchorColumn() - b.info.getAnchorColumn();
    })
    .map(function (item) { return item.chart; })
    .map(function (chart) {
      try {
        const blob = chart.getAs('image/png');
        return 'data:image/png;base64,' + Utilities.base64Encode(blob.getBytes());
      } catch (e) {
        return null; // un grafico non esportabile non deve bloccare il resto della scheda
      }
    });

  return { table: table, charts: charts };
}

/* ---------- Funzioni interne ---------- */

function getSheet_(ss, name) {
  const sheet = ss.getSheetByName(name);
  if (!sheet) throw new Error('Foglio "' + name + '" non trovato.');
  return sheet;
}

/** Colonne A:F dalla prima riga dei movimenti fino alla fine del foglio. */
function readDataBlock_(sheet) {
  const n = sheet.getMaxRows() - CF.FIRST_ROW + 1;
  if (n <= 0) return [];
  return sheet.getRange(CF.FIRST_ROW, 1, n, 6).getValues();
}

/** Vuota = nessun dato in B:F (la colonna A contiene sempre la formula ID). */
function isEmptyRow_(r) {
  for (let c = 1; c <= 5; c++) if (r[c] !== '' && r[c] !== null) return false;
  return true;
}

function toIso_(value, tz) {
  if (value instanceof Date) return Utilities.formatDate(value, tz, 'yyyy-MM-dd');
  return '';
}

/** Impronta del contenuto della riga: serve a non modificare/eliminare la riga sbagliata
 *  se nel frattempo il foglio è cambiato (es. riga eliminata da PC). */
function signature_(r, tz) {
  const date = r[4] instanceof Date ? Utilities.formatDate(r[4], tz, "yyyy-MM-dd'T'HH:mm:ss") : String(r[4]);
  return JSON.stringify([String(r[1]), String(r[2]), String(r[3]), date, String(r[5])]);
}

function currentRow_(sheet, row, sig, tz) {
  row = Number(row);
  if (!Number.isInteger(row) || row < CF.FIRST_ROW || row > sheet.getMaxRows()) {
    throw new Error('Riga non valida.');
  }
  const cur = sheet.getRange(row, 1, 1, 6).getValues()[0];
  if (signature_(cur, tz) !== sig) {
    throw new Error('Il foglio è cambiato nel frattempo: aggiorna l\'elenco e riprova.');
  }
  return cur;
}

/** Posizione del grafico in CF.CHART_ORDER in base al titolo; in coda se non elencato. */
function chartRank_(chart) {
  let title = '';
  try {
    title = String(chart.getOptions().get('title') || '').toLowerCase();
  } catch (e) {
    // titolo non leggibile: il grafico resta in coda, ordinato per posizione sul foglio
  }
  for (let i = 0; i < CF.CHART_ORDER.length; i++) {
    if (title && title.indexOf(CF.CHART_ORDER[i].toLowerCase()) >= 0) return i;
  }
  return CF.CHART_ORDER.length;
}

function readCategoryGroups_(ss) {
  const sheet = getSheet_(ss, CF.CAT_SHEET);
  const col = sheet.getRange(1, 1, Math.min(sheet.getMaxRows(), 100), 1).getDisplayValues();
  const groups = [];
  for (let i = 0; i < col.length; i++) {
    const v = col[i][0].trim();
    if (v === '') break; // l'elenco categorie termina alla prima cella vuota
    if (v.indexOf('--') === 0) {
      groups.push({ label: v.replace(/-/g, '').trim(), items: [] });
    } else {
      if (!groups.length) groups.push({ label: '', items: [] });
      groups[groups.length - 1].items.push(v);
    }
  }
  return groups;
}

function validate_(input, ss) {
  if (!input || typeof input !== 'object') throw new Error('Dati mancanti.');
  const desc = String(input.desc || '').trim();
  if (!desc) throw new Error('Descrizione obbligatoria.');
  if (desc.length > CF.MAX_DESC) throw new Error('Descrizione troppo lunga (max ' + CF.MAX_DESC + ' caratteri).');

  const cat = String(input.cat || '');
  const allowed = readCategoryGroups_(ss).reduce(function (acc, g) { return acc.concat(g.items); }, []);
  if (allowed.indexOf(cat) < 0) throw new Error('Categoria non valida.');

  const amountText = String(input.amount || '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(amountText)) throw new Error('Importo non valido.');
  const amount = Number(amountText);
  if (!(amount > 0)) throw new Error('L\'importo deve essere maggiore di zero.');

  const date = String(input.date || '');
  const tz = ss.getSpreadsheetTimeZone();
  let dateObj = null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    dateObj = Utilities.parseDate(date, tz, 'yyyy-MM-dd');
  }
  // Il round-trip scarta date inesistenti come 2026-02-31.
  if (!dateObj || Utilities.formatDate(dateObj, tz, 'yyyy-MM-dd') !== date) throw new Error('Data non valida.');

  return { desc: desc, cat: cat, amount: amount, date: date, dateObj: dateObj, imp: input.imp === true };
}

/** Evita che una descrizione che inizia con "=" o "+" venga interpretata come formula. */
function safeText_(text) {
  return /^[=+]/.test(text) ? "'" + text : text;
}

function pivotLastRow_(ss) {
  try {
    const pivots = getSheet_(ss, CF.CHARTS_SHEET).getPivotTables();
    let min = 0;
    pivots.forEach(function (p) {
      const last = p.getSourceDataRange().getLastRow();
      min = min ? Math.min(min, last) : last;
    });
    return min;
  } catch (e) {
    return 0; // controllo solo informativo
  }
}

function withLock_(fn) {
  const lock = LockService.getDocumentLock();
  if (!lock.tryLock(15000)) throw new Error('Foglio occupato, riprova tra qualche secondo.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Manutenzione ---------- */

/**
 * Da eseguire dall'editor quando serve (menu funzioni → stripTimesFromDates → Esegui).
 * Toglie l'orario dalle date in DB!E lasciando il giorno invariato.
 * Perché: nell'export xlsx Google arrotonda gli orari al secondo, quindi due date che
 * differiscono di pochi millisecondi diventano la stessa voce nella cache delle pivot
 * ed Excel considera il file danneggiato.
 */
function stripTimesFromDates() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  withLock_(function () {
    const sheet = getSheet_(ss, CF.DB_SHEET);
    const tz = ss.getSpreadsheetTimeZone();
    const range = sheet.getRange(2, 5, sheet.getMaxRows() - 1, 1);
    const values = range.getValues();
    const formulas = range.getFormulas();
    let changed = 0;
    const out = values.map(function (r, i) {
      if (formulas[i][0]) return [formulas[i][0]]; // le formule restano formule
      const v = r[0];
      if (!(v instanceof Date)) return [v];
      const day = Utilities.parseDate(Utilities.formatDate(v, tz, 'yyyy-MM-dd'), tz, 'yyyy-MM-dd');
      if (day.getTime() !== v.getTime()) changed++;
      return [day];
    });
    range.setValues(out);
    SpreadsheetApp.flush();
    Logger.log('Date senza più orario: ' + changed);
  });
}

/**
 * Da eseguire dall'editor, una volta per foglio (menu funzioni → replacePivotsWithFormulas → Esegui).
 * Sostituisce le due tabelle pivot di Charts (ENTRATE in A3, USCITE in A16) con formule
 * SUMIFS nelle stesse celle, e rende "Numero movimenti" indipendente da OGGI().
 * Perché: Google esporta in xlsx il raggruppamento per mese delle pivot in una forma che
 * Excel scarta; le formule invece si esportano identiche. Le celle restano nella stessa
 * posizione, quindi formule vicine, grafici, formattazione condizionale e app non cambiano.
 * Si può rieseguire: riscrive sempre le stesse formule.
 */
function replacePivotsWithFormulas() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  withLock_(function () {
    const sheet = getSheet_(ss, CF.CHARTS_SHEET);
    const db = getSheet_(ss, CF.DB_SHEET);
    const YEAR_CELL = '$B$2';
    const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];
    const blocks = [
      { title: 'ENTRATE', group: /entrat/i, top: 3 },
      { title: 'USCITE', group: /uscit/i, top: 16 }
    ];

    // Categorie dal foglio readme, in ordine alfabetico come nelle pivot.
    const groups = readCategoryGroups_(ss);
    blocks.forEach(function (b) {
      const g = groups.filter(function (x) { return b.group.test(x.label); })[0];
      if (!g) throw new Error('Gruppo "' + b.title + '" non trovato nel foglio ' + CF.CAT_SHEET + '.');
      b.cats = g.items.slice().sort(function (x, y) { return x.localeCompare(y, 'it', { sensitivity: 'base' }); });
    });
    // Le altre formule di Charts puntano a celle fisse: il numero di categorie deve coincidere.
    if (blocks[0].cats.length !== 6 || blocks[1].cats.length !== 14) {
      throw new Error('Servono 6 categorie di entrata e 14 di uscita (trovate ' + blocks[0].cats.length +
        ' e ' + blocks[1].cats.length + '): il layout di Charts va adattato a mano.');
    }

    // Pivot da rimuovere: solo quelle attese, altrimenti mi fermo senza toccare nulla.
    const pivots = sheet.getPivotTables();
    pivots.forEach(function (p) {
      const at = p.getAnchorCell().getA1Notation();
      if (at !== 'A3' && at !== 'A16') throw new Error('Pivot inattesa in ' + at + ': nessuna modifica fatta.');
    });

    // Anno di riferimento: dal nome del file (es. "CashFlow_2026"), altrimenti l'anno corrente.
    const nameYear = (ss.getName().match(/20\d\d/) || [])[0];
    const year = nameYear ? Number(nameYear) : new Date().getFullYear();
        const sep = formulaSeparator_(ss);
    const loc = function (f) { return f.replace(/,/g, sep); }; // le mie formule hanno virgole solo come separatori

    pivots.forEach(function (p) { p.remove(); });
    sheet.getRange('A2:B2').setValues([['Anno', year]]).setFontWeight('bold');

    blocks.forEach(function (b) {
      const first = b.top + 2, last = first + b.cats.length - 1, total = last + 1;
      sheet.getRange(b.top, 1, 2, 14).clearContent();
      sheet.getRange(b.top, 1, 1, 2).setValues([[b.title, 'Mese']]);
      sheet.getRange(b.top + 1, 1, 1, 14).setValues([['Categoria'].concat(MONTHS, ['Totale generale'])]);
      sheet.getRange(b.top, 1, 2, 14).setFontWeight('bold');

      const rows = b.cats.map(function (cat, i) {
        const r = first + i;
        const cells = MONTHS.map(function (_, m) {
          const sum = 'SUMIFS(DB!$D:$D,DB!$C:$C,$A' + r +
            ',DB!$E:$E,">="&DATE(' + YEAR_CELL + ',' + (m + 1) + ',1)' +
            ',DB!$E:$E,"<"&DATE(' + YEAR_CELL + ',' + (m + 2) + ',1))';
          // Mese vuoto = cella vuota, come nella pivot: MIN/MAX/medie lo ignorano.
          return '=IF(' + sum + '=0,"",' + sum + ')';
        });
        cells.push('=IF(SUM(B' + r + ':M' + r + ')=0,"",SUM(B' + r + ':M' + r + '))');
        return cells;
      });
      sheet.getRange(first, 1, b.cats.length, 1).setValues(b.cats.map(function (c) { return [c]; }));
      sheet.getRange(first, 2, b.cats.length, 13).setFormulas(rows.map(function (r) { return r.map(loc); }));

      const totals = [];
      for (let c = 2; c <= 14; c++) {
        const col = columnLetter_(c);
        totals.push('=SUM(' + col + first + ':' + col + last + ')');
      }
      sheet.getRange(total, 1).setValue('Totale generale');
      sheet.getRange(total, 2, 1, 13).setFormulas([totals.map(loc)]);
      sheet.getRange(total, 1, 1, 14).setFontWeight('bold');
      sheet.getRange(first, 2, total - first + 1, 13).setNumberFormat('#,##0.00');
    });

    // "Numero movimenti": anno dalla cella, mesi con fine corretta (niente DATE(anno;4;31)).
    const labels = sheet.getRange(1, 1, sheet.getLastRow(), 1).getDisplayValues();
    const countRow = labels.findIndex(function (r) { return r[0].trim().toLowerCase() === 'numero movimenti'; }) + 1;
    if (countRow > 0) {
      const range = 'DB!$E$' + CF.FIRST_ROW + ':$E$' + db.getMaxRows();
      sheet.getRange(countRow, 2, 1, 12).setFormulas([MONTHS.map(function (_, m) {
        return loc('=COUNTIFS(' + range + ',">="&DATE(' + YEAR_CELL + ',' + (m + 1) + ',1),' +
          range + ',"<"&DATE(' + YEAR_CELL + ',' + (m + 2) + ',1))');
      })]);
    }

    // Formattazione condizionale: le celle vuote ora contengono "" (testo), che nei confronti
    // vale più di qualsiasi numero; N() lo riporta a 0 come faceva la cella vuota della pivot.
    const rules = sheet.getConditionalFormatRules().map(function (rule) {
      const cond = rule.getBooleanCondition();
      if (!cond || cond.getCriteriaType() !== SpreadsheetApp.BooleanCriteria.CUSTOM_FORMULA) return rule;
      const formula = String(cond.getCriteriaValues()[0]);
      const fixed = formula.replace(/^=\s*(\$?[A-Z]+\$?\d+)\s*(<=|>=|<>|<|>|=)/, '=N($1)$2');
      return fixed === formula ? rule : rule.copy().whenFormulaSatisfied(fixed).build();
    });
    sheet.setConditionalFormatRules(rules);

    SpreadsheetApp.flush();
    Logger.log('Pivot sostituite con formule. Anno usato: ' + year + ' (cella Charts!B2). Lingua foglio: ' +
      ss.getSpreadsheetLocale() + ', separatore: "' + sep + '"');
  });
}

/**
 * Separatore degli argomenti per setFormula, che legge le formule nella lingua del foglio:
 * dove la virgola è il separatore decimale (Italia e gran parte d'Europa) serve ";".
 */
function formulaSeparator_(ss) {
  const locale = ss.getSpreadsheetLocale(); // es. "it_IT", "en_US"
  const commaDecimal = /^(it|de|fr|es|pt|nl|ru|pl|cs|sk|sv|da|nb|no|fi|tr|el|hu|ro|bg|hr|sl|sr|uk|lt|lv|et|id|vi)(_|$)/i;
  return commaDecimal.test(locale) ? ';' : ',';
}

function columnLetter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/**
 * Da eseguire UNA volta nella COPIA del foglio per il nuovo anno (non nell'originale!):
 * File → Crea una copia, rinomina la copia con il nuovo anno (es. "CashFlow_2027"),
 * poi menu funzioni → prepareNewYear → Esegui.
 * - svuota i movimenti (DB, colonne B:F dalla riga CF.FIRST_ROW), lasciando formule, formati e convalida;
 * - porta all'anno nuovo le date delle righe segnaposto (2 … CF.FIRST_ROW-1);
 * - imposta l'anno in Charts!B2;
 * - genera un nuovo codice di accesso per l'app (lo trovi nel log).
 */
function prepareNewYear() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const nameYear = Number((ss.getName().match(/20\d\d/) || [])[0]);
  if (!nameYear) throw new Error('Rinomina prima il file con il nuovo anno (es. "CashFlow_2027").');

  withLock_(function () {
    const db = getSheet_(ss, CF.DB_SHEET);
    const charts = getSheet_(ss, CF.CHARTS_SHEET);
    const tz = ss.getSpreadsheetTimeZone();

    // Protezione: se l'anno in Charts!B2 coincide già con quello del nome, questo è un foglio
    // già in uso (o già preparato) e non va svuotato.
    const currentYear = Number(charts.getRange('B2').getValue());
    if (currentYear === nameYear) {
      throw new Error('Charts!B2 è già ' + nameYear + ': stai lavorando sul foglio giusto? ' +
        'Questa funzione va eseguita solo sulla copia appena creata. Nessuna modifica fatta.');
    }

    // 1. Movimenti: via i dati, restano formula ID, formati e convalida.
    const n = db.getMaxRows() - CF.FIRST_ROW + 1;
    if (n > 0) db.getRange(CF.FIRST_ROW, 2, n, 5).clearContent();

    // 2. Segnaposto: stesso giorno e mese, anno nuovo (senza orario).
    const ph = db.getRange(2, 5, CF.FIRST_ROW - 2, 1);
    const formulas = ph.getFormulas();
    ph.setValues(ph.getValues().map(function (r, i) {
      if (formulas[i][0]) return [formulas[i][0]];
      const v = r[0];
      if (!(v instanceof Date)) return [v];
      const md = Utilities.formatDate(v, tz, 'MM-dd');
      return [Utilities.parseDate(nameYear + '-' + md, tz, 'yyyy-MM-dd')];
    }));

    // 3. Anno di riferimento di tutte le formule di Charts.
    charts.getRange('B2').setValue(nameYear);
    SpreadsheetApp.flush();
  });

  // 4. Nuovo codice di accesso (il log mostra il codice).
  setupAccessCode();
  Logger.log('Foglio pronto per il ' + nameYear + '. Movimenti svuotati, segnaposto e Charts!B2 aggiornati.');
}
