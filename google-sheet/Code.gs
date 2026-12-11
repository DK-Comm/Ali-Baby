/**
 * Ali-Baby → Google Sheets.
 * Reçoit le journal envoyé par l'application et réécrit les onglets « Ali-Baby », « Synthèse par jour » et « Croissance ».
 *
 * Installation (une seule fois) :
 *  1. Dans le tableur : Extensions → Apps Script. Remplacer tout le contenu par ce fichier, enregistrer.
 *  2. Déployer → Nouveau déploiement → type « Application Web ».
 *     Exécuter en tant que : Moi.  Qui a accès : Tout le monde.
 *  3. Copier l'URL de l'application Web (elle finit par /exec) et la coller dans l'appli :
 *     Réglages → Tableur Google.
 *
 * Sécurité : la première requête reçue enregistre la clé de l'appli ; ensuite toute requête
 * sans cette clé est refusée. Pour repartir de zéro, exécuter resetKey() depuis l'éditeur.
 */
var JOURNAL_TAB = 'Ali-Baby';
var SYNTH_TAB = 'Synthèse par jour';
var GROWTH_TAB = 'Croissance';

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    var p = JSON.parse(e.postData.contents);
    var props = PropertiesService.getScriptProperties();
    var key = props.getProperty('KEY');
    if (!p.key) return out({ ok: false, error: 'clé absente' });
    if (!key) props.setProperty('KEY', p.key);
    else if (key !== p.key) return out({ ok: false, error: 'clé refusée' });

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    writeTable(ss, JOURNAL_TAB, p.journal, p.checkColumns || []);
    writeTable(ss, SYNTH_TAB, p.synth, []);
    if (p.growth) writeTable(ss, GROWTH_TAB, p.growth, []);
    return out({ ok: true, rows: p.journal.rows.length });
  } catch (err) {
    return out({ ok: false, error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return out({ ok: true, service: 'Ali-Baby' });
}

function resetKey() {
  PropertiesService.getScriptProperties().deleteProperty('KEY');
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function writeTable(ss, name, table, checkColumns) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var nRows = table.rows.length + 1;
  var nCols = table.headers.length;
  if (sh.getMaxRows() < nRows + 1) sh.insertRowsAfter(sh.getMaxRows(), nRows + 1 - sh.getMaxRows());
  if (sh.getMaxColumns() < nCols) sh.insertColumnsAfter(sh.getMaxColumns(), nCols - sh.getMaxColumns());

  var all = sh.getRange(1, 1, sh.getMaxRows(), sh.getMaxColumns());
  all.breakApart();
  all.clearContent();
  all.clearDataValidations();

  sh.getRange(1, 1, 1, nCols).setValues([table.headers]).setFontWeight('bold').setBackground('#e3effc');
  sh.setFrozenRows(1);
  if (table.rows.length === 0) return;

  sh.getRange(2, 1, table.rows.length, nCols).setValues(table.rows);
  for (var i = 0; i < checkColumns.length; i++) {
    var col = table.headers.indexOf(checkColumns[i]) + 1;
    if (col > 0) sh.getRange(2, col, table.rows.length, 1).insertCheckboxes();
  }
}
