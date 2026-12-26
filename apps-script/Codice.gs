/**
 * Inserimento da PC: quando scrivi l'importo (colonna D) e la data è vuota,
 * mette la data di oggi; se cancelli l'importo, cancella la data.
 * Scrive solo il giorno, senza orario: due orari che differiscono di pochi
 * millisecondi rompono l'export xlsx.
 */
function onEdit(e) {
  var range = e.range;
  var sheet = range.getSheet();
  if (sheet.getName() !== 'DB') return;                                  // solo il foglio dei movimenti
  if (range.getColumn() > 4 || range.getLastColumn() < 4) return;        // la modifica non tocca la colonna D

  var startRow = Math.max(range.getRow(), 2);                           // salta l'intestazione
  var n = range.getLastRow() - startRow + 1;
  if (n < 1) return;

  var tz = e.source.getSpreadsheetTimeZone();
  var today = Utilities.parseDate(Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), tz, 'yyyy-MM-dd');

  var amounts = sheet.getRange(startRow, 4, n, 1).getValues();
  var dateRange = sheet.getRange(startRow, 5, n, 1);
  var dates = dateRange.getValues();
  var changed = false;

  for (var i = 0; i < n; i++) {
    if (amounts[i][0] !== '' && dates[i][0] === '') {
      dates[i][0] = today; changed = true;
    } else if (amounts[i][0] === '' && dates[i][0] !== '') {
      dates[i][0] = ''; changed = true;
    }
  }
  if (changed) dateRange.setValues(dates).setNumberFormat('dd"/"mm"/"yy');
}
