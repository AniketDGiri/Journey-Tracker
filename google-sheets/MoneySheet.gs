/**
 * Journey Tracker Money ⇄ a shared Google Sheet.
 *
 * The "Expenses" tab is the household ledger: you and anyone you share the sheet with
 * (your wife, say) add rows to it. The app writes its own entries here and reads every
 * row back about once a minute, so both of you see the same months and totals.
 * The "Monthly" tab adds it up by category and month for the year in cell B1.
 *
 * Paste this whole file into the sheet's Extensions → Apps Script, set SECRET to the
 * secret key shown in the app (Productivity → Money → Shared sheet), then
 * Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
 * Full steps: google-sheets/MONEY.md.
 */

const SECRET = 'PASTE-YOUR-SECRET-KEY-HERE';

/**
 * Whether SECRET is still the placeholder. Written without repeating the placeholder, so a
 * "Replace all" of it (instead of editing only the line above) can't make this check always true.
 */
function secretUnset() {
  return !SECRET || /^PASTE-YOUR-SECRET/.test(SECRET);
}
const TAB = 'Expenses';
const MONTHLY = 'Monthly';
const LISTS = 'Lists';
const HEADER = ['Date', 'Type', 'Amount', 'Category', 'Who', 'Note', 'Paid with', 'ID', 'Updated'];
const COL = { date: 1, kind: 2, amount: 3, category: 4, who: 5, note: 6, method: 7, id: 8, updated: 9 };
const HEADER_COLOR = '#d1fae5';
const SYS_COLOR = '#f3f4f6';

function doGet() {
  return reply({ ok: true, app: 'journey-money', version: 1, ready: !secretUnset() });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'That was not a Journey Tracker request.' });
  }
  if (secretUnset()) {
    return reply({ ok: false, error: 'The deployed script has no secret key yet. Put the key on the "const SECRET" line, save, then deploy a new version: Deploy → Manage deployments → Edit (pencil) → Version: New version → Deploy. Saving alone does not change the web app.' });
  }
  if (body.secret !== SECRET) {
    return reply({ ok: false, error: 'Wrong secret key: it must match SECRET in the Apps Script (and the script must be redeployed after changing it).' });
  }
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return reply({ ok: false, error: 'The sheet is busy with another update. It will try again.' });
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ledger(ss);
    if (body.lists) lists(ss, sh, body.lists);
    if (body.op === 'sync') {
      apply(ss, sh, body.changes || []);
      return reply({ ok: true, rows: rows(ss, sh) });
    }
    return reply({ ok: false, error: 'Unknown request.' });
  } catch (err) {
    return reply({ ok: false, error: 'The sheet could not be updated: ' + (err && err.message ? err.message : err) });
  } finally {
    lock.releaseLock();
  }
}

/** Stamps "Updated" when someone edits a row by hand, so the app can tell it changed. */
function onEdit(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== TAB || e.range.getRow() < 2 || e.range.getColumn() > COL.method) return;
  const n = e.range.getNumRows();
  sh.getRange(e.range.getRow(), COL.updated, n, 1).setValues(Array.from({ length: n }, () => [new Date()]));
}

// ── The ledger tab ──

function ledger(ss) {
  let sh = ss.getSheetByName(TAB);
  if (!sh) {
    sh = ss.getSheets().length === 1 && ss.getSheets()[0].getLastRow() === 0 ? ss.getSheets()[0].setName(TAB) : ss.insertSheet(TAB, 0);
  }
  if (sh.getRange(1, 1).getValue() !== HEADER[0]) {
    sh.getRange(1, 1, 1, HEADER.length).setValues([HEADER]).setFontWeight('bold').setBackground(HEADER_COLOR);
    sh.getRange(1, COL.id, 1, 2).setBackground(SYS_COLOR).setFontColor('#6b7280');
    sh.setFrozenRows(1);
    sh.getRange('A2:A').setNumberFormat('dd mmm yyyy');
    sh.getRange('C2:C').setNumberFormat('[$₹]#,##,##0.00');
    sh.getRange('I2:I').setNumberFormat('dd mmm yyyy hh:mm');
    sh.setColumnWidth(COL.note, 260);
    sh.getRange(1, COL.id).setNote('Filled in by the app. Leave it empty on new rows.');
    sh.getRange(1, COL.updated).setNote('When the row last changed. Filled in for you.');
  }
  return sh;
}

/** Dropdowns for Type, Category, Who and Paid with, from the app's lists (on a hidden Lists tab). */
function lists(ss, sh, l) {
  let t = ss.getSheetByName(LISTS);
  if (!t) {
    t = ss.insertSheet(LISTS);
    t.hideSheet();
  }
  const cats = (l.categories || []).concat(l.incomeCategories || []);
  const cols = [['Type', ['Expense', 'Income']], ['Category', cats], ['Who', l.people || []], ['Paid with', l.methods || []]];
  t.clear();
  cols.forEach(function (c, i) {
    const values = [[c[0]]].concat(c[1].map(function (v) { return [v]; }));
    t.getRange(1, i + 1, values.length, 1).setValues(values);
  });
  const rule = function (col, i) {
    const n = Math.max(1, cols[i][1].length);
    const r = SpreadsheetApp.newDataValidation().requireValueInRange(t.getRange(2, i + 1, n, 1), true).setAllowInvalid(true).build();
    sh.getRange(2, col, sh.getMaxRows() - 1, 1).setDataValidation(r);
  };
  rule(COL.kind, 0);
  rule(COL.category, 1);
  rule(COL.who, 2);
  rule(COL.method, 3);
  monthly(ss, l.categories || []);
}

/** The Monthly tab: categories × months for the year in B1, as formulas over the ledger. */
function monthly(ss, cats) {
  let t = ss.getSheetByName(MONTHLY);
  const fresh = !t;
  if (!t) t = ss.insertSheet(MONTHLY);
  const year = fresh || !t.getRange('B1').getValue() ? new Date().getFullYear() : t.getRange('B1').getValue();
  t.clear();
  t.getRange('A1:B1').setValues([['Year', year]]).setFontWeight('bold');
  t.getRange('B1').setBackground(HEADER_COLOR).setNote('Change the year to see another one.');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  t.getRange(3, 1, 1, 14).setValues([['Category'].concat(months).concat(['Year'])]).setFontWeight('bold').setBackground('#ede9fe');
  const L = "'" + TAB + "'!";
  const sum = function (m, filter) {
    return '=SUMIFS(' + L + '$C:$C,' + filter + ',' + L + '$A:$A,">="&DATE($B$1,' + m + ',1),' + L + '$A:$A,"<"&DATE($B$1,' + (m + 1) + ',1))';
  };
  const body = cats.map(function (c, i) {
    const r = i + 4;
    const cells = [c];
    for (let m = 1; m <= 12; m++) cells.push(sum(m, L + '$B:$B,"Expense",' + L + '$D:$D,$A' + r));
    cells.push('=SUM(B' + r + ':M' + r + ')');
    return cells;
  });
  if (body.length) {
    t.getRange(4, 1, body.length, 1).setValues(body.map(function (row) { return [row[0]]; }));
    t.getRange(4, 2, body.length, 13).setFormulas(body.map(function (row) { return row.slice(1); }));
  }
  const last = 3 + body.length;
  const tot = last + 1;
  // Money put into savings or investments is kept, not spent (same rule as the app).
  const saving = function (c) { return /saving|invest/i.test(c); };
  const rowsWhere = function (keep) { return cats.map(function (c, i) { return keep(c) ? i + 4 : 0; }).filter(Boolean); };
  const spentRows = rowsWhere(function (c) { return !saving(c); });
  const investRows = rowsWhere(saving);
  const add = function (col, rows) { return rows.length ? '=' + rows.map(function (r) { return col + r; }).join('+') : '=0'; };
  const spent = ['Total spent'];
  const invested = ['Invested'];
  const income = ['Income'];
  const saved = ['Saved'];
  for (let j = 0; j < 13; j++) {
    const col = String.fromCharCode(66 + j);
    spent.push(add(col, spentRows));
    invested.push(add(col, investRows));
    income.push(j < 12 ? sum(j + 1, L + '$B:$B,"Income"') : '=SUM(B' + (tot + 2) + ':M' + (tot + 2) + ')');
    saved.push('=' + col + (tot + 2) + '-' + col + tot);
  }
  t.getRange(tot, 1, 4, 1).setValues([[spent[0]], [invested[0]], [income[0]], [saved[0]]]).setFontWeight('bold');
  t.getRange(tot, 2, 4, 13).setFormulas([spent.slice(1), invested.slice(1), income.slice(1), saved.slice(1)]).setFontWeight('bold');
  t.getRange(tot + 3, 1).setNote('Income minus total spent. What was invested is part of it.');
  t.getRange(4, 2, Math.max(1, body.length) + 4, 13).setNumberFormat('[$₹]#,##,##0');
  t.setFrozenRows(3);
  t.setFrozenColumns(1);
}

// ── App ⇄ ledger ──

/** Writes the app's changes: updates rows by ID, adds new ones, deletes removed ones. */
function apply(ss, sh, changes) {
  if (!changes.length) return;
  const n = Math.max(0, sh.getLastRow() - 1);
  const ids = n ? sh.getRange(2, COL.id, n, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const at = {};
  ids.forEach(function (id, i) { if (id) at[id] = i + 2; });
  const drop = [];
  const add = [];
  changes.forEach(function (c) {
    const row = at[c.id];
    if (c.deleted) {
      if (row) drop.push(row);
      return;
    }
    const values = [toDate(c.date), c.kind === 'income' ? 'Income' : 'Expense', Number(c.amount), c.category || '', c.who || '', c.note || '', c.method || '', c.id, c.updatedAt ? new Date(c.updatedAt) : new Date()];
    if (row) sh.getRange(row, 1, 1, values.length).setValues([values]);
    else add.push(values);
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, HEADER.length).setValues(add);
  drop.sort(function (a, b) { return b - a; }).forEach(function (r) { sh.deleteRow(r); });
}

/** Every complete row, giving an ID to the ones added by hand. */
function rows(ss, sh) {
  const tz = ss.getSpreadsheetTimeZone();
  const n = Math.max(0, sh.getLastRow() - 1);
  if (!n) return [];
  const range = sh.getRange(2, 1, n, HEADER.length);
  const values = range.getValues();
  const out = [];
  let stamped = false;
  values.forEach(function (v, i) {
    const date = day(v[COL.date - 1], tz);
    const amount = num(v[COL.amount - 1]);
    if (!date || !(amount > 0)) return; // still being typed, or not an entry
    let id = String(v[COL.id - 1] || '');
    if (!id) {
      id = 's_' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
      sh.getRange(i + 2, COL.id).setValue(id);
      if (!v[COL.updated - 1]) sh.getRange(i + 2, COL.updated).setValue(new Date());
      stamped = true;
    }
    if (!String(v[COL.kind - 1] || '').trim()) {
      // An empty type is an expense; written in so the Monthly tab counts it too.
      sh.getRange(i + 2, COL.kind).setValue('Expense');
      stamped = true;
    }
    const updated = v[COL.updated - 1] instanceof Date ? v[COL.updated - 1].toISOString() : '';
    out.push({
      id: id,
      date: date,
      kind: String(v[COL.kind - 1]).toLowerCase() === 'income' ? 'income' : 'expense',
      amount: amount,
      category: String(v[COL.category - 1] || '').trim(),
      who: String(v[COL.who - 1] || '').trim(),
      note: String(v[COL.note - 1] || '').trim(),
      method: String(v[COL.method - 1] || '').trim(),
      updatedAt: updated,
    });
  });
  if (stamped) SpreadsheetApp.flush();
  return out;
}

/** A sheet date (or text like 2026-12-22, 22/12/2026, 22-12-2026) as yyyy-MM-dd. */
function day(v, tz) {
  if (v instanceof Date && !isNaN(v)) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  const s = String(v || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return m[1] + '-' + pad(m[2]) + '-' + pad(m[3]);
  m = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
  if (m) return m[3] + '-' + pad(m[2]) + '-' + pad(m[1]);
  return '';
}

function toDate(key) {
  const p = String(key).split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function num(v) {
  if (typeof v === 'number') return v;
  const n = Number(String(v || '').replace(/[₹,\s]/g, ''));
  return isFinite(n) ? n : 0;
}

function pad(s) {
  return String(s).length === 1 ? '0' + s : String(s);
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
