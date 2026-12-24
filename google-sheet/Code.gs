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
 * Réinitialisation : quand l'appli est réinitialisée, les lignes déjà présentes sont figées (jamais
 * réécrites ni effacées) et les nouvelles données s'ajoutent à la suite.
 *
 * Sécurité : la première requête reçue enregistre la clé de l'appli ; ensuite toute requête
 * sans cette clé est refusée. Pour repartir de zéro, exécuter resetKey() depuis l'éditeur.
 */
var JOURNAL_TAB = 'Ali-Baby';
var SYNTH_TAB = 'Synthèse par jour';
var GROWTH_TAB = 'Croissance';
var DIAPER_TAB = 'Couches';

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
    var tabs = [JOURNAL_TAB, SYNTH_TAB, GROWTH_TAB, DIAPER_TAB];
    var resetAt = p.resetAt || '';
    var known = props.getProperty('RESET_AT') || '';
    // Un téléphone pas encore au courant de la réinitialisation ne doit pas réécrire l'ancien journal.
    if (resetAt < known) return out({ ok: true, rows: 0, skipped: 'antérieur à la réinitialisation' });
    if (resetAt > known) {
      // Réinitialisation : tout ce qui est déjà dans le tableur devient une archive intouchable.
      for (var t = 0; t < tabs.length; t++) {
        var sh = ss.getSheetByName(tabs[t]);
        props.setProperty('FROZEN_' + t, String(sh ? Math.max(0, sh.getLastRow() - 1) : 0));
      }
      props.setProperty('RESET_AT', resetAt);
    }
    var frozen = function (t) { return Number(props.getProperty('FROZEN_' + t) || 0); };
    writeTable(ss, JOURNAL_TAB, p.journal, p.checkColumns || [], frozen(0));
    writeTable(ss, SYNTH_TAB, p.synth, [], frozen(1));
    if (p.growth) writeTable(ss, GROWTH_TAB, p.growth, [], frozen(2));
    if (p.diapers && p.diapers.rows.length) writeTable(ss, DIAPER_TAB, p.diapers, ['Pipi', 'Caca'], frozen(3));
    return out({ ok: true, rows: p.journal.rows.length, archived: frozen(0) });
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

/** Réécrit un onglet à partir de la ligne qui suit l'archive (`frozen` lignes de données conservées telles quelles). */
function writeTable(ss, name, table, checkColumns, frozen) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  frozen = frozen || 0;
  var first = frozen + 2; // ligne 1 = en-têtes, puis l'archive
  var nCols = table.headers.length;
  var need = first + table.rows.length;
  if (sh.getMaxRows() < need) sh.insertRowsAfter(sh.getMaxRows(), need - sh.getMaxRows());
  if (sh.getMaxColumns() < nCols) sh.insertColumnsAfter(sh.getMaxColumns(), nCols - sh.getMaxColumns());

  var live = sh.getRange(first, 1, sh.getMaxRows() - first + 1, sh.getMaxColumns());
  live.breakApart();
  live.clearContent();
  live.clearDataValidations();

  sh.getRange(1, 1, 1, nCols).setValues([table.headers]).setFontWeight('bold').setBackground('#e3effc');
  sh.setFrozenRows(1);
  if (table.rows.length === 0) return;

  sh.getRange(first, 1, table.rows.length, nCols).setValues(table.rows);
  for (var i = 0; i < checkColumns.length; i++) {
    var col = table.headers.indexOf(checkColumns[i]) + 1;
    if (col > 0) sh.getRange(first, col, table.rows.length, 1).insertCheckboxes();
  }
}
