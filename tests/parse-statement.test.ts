import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeMatchKey, type ParseResult } from '../src/lib/parse-statement';
import { HAS_UNION_FIXTURE, parseUnionFixture, UNION_FIXTURE_SKIP } from './helpers/union-fixture';

const fixtureTest = (name: string, fn: () => void) =>
  test(name, { skip: UNION_FIXTURE_SKIP }, fn);

const result: ParseResult = HAS_UNION_FIXTURE
  ? parseUnionFixture()
  : ({ rows: [], transactions: [], totals: {}, diagnostics: {} } as unknown as ParseResult);

function dump(): string {
  return JSON.stringify(
    { verified: result.verified, totals: result.totals, diagnostics: result.diagnostics },
    null,
    2,
  );
}

function near(a: number, b: number): boolean {
  return Math.abs(a - b) < 0.005;
}

const bySi = new Map(result.rows.map((r) => [Number(r.reference), r]));

fixtureTest('parses 75 numbered entries: opening balance row read + 74 transactions in order', () => {
  assert.equal(result.diagnostics.openingBalanceFrom, 'row');
  assert.equal(result.totals.opening, 28428.27);
  assert.equal(result.transactions.length, 74);
  assert.deepEqual(
    result.rows.map((r) => r.si),
    Array.from({ length: 74 }, (_, i) => i + 1),
  );
  // The SI column is read as a reference, so each row still carries its printed number.
  assert.deepEqual(
    result.rows.map((r) => r.reference),
    Array.from({ length: 74 }, (_, i) => String(i + 2)),
  );
});

fixtureTest('header recognised by meaning, rows centred around their date line', () => {
  assert.deepEqual(
    result.diagnostics.header.columns.map((c) => c.role),
    ['reference', 'date', 'narration', 'reference', 'debit', 'credit', 'balance'],
  );
  assert.equal(result.diagnostics.wrapMode, 'centered');
  assert.equal(result.diagnostics.order, 'oldest-first');
});

fixtureTest('Rule 7: parsed totals match statement totals and balance walk has no divergence', () => {
  assert.equal(result.verified, true, dump());
  assert.ok(near(result.totals.parsedDebits, 52582.76), dump());
  assert.ok(near(result.totals.parsedCredits, 33878.6), dump());
  assert.ok(
    near(
      (result.totals.opening ?? NaN) + result.totals.parsedCredits - result.totals.parsedDebits,
      result.totals.closing ?? NaN,
    ),
    dump(),
  );
  assert.equal(result.diagnostics.firstDivergence, null, dump());
  assert.deepEqual(result.diagnostics.unbalancedRows, [], dump());
  assert.deepEqual(result.diagnostics.rowIssues, [], dump());
  assert.deepEqual(result.diagnostics.markerMismatches, [], dump());
});

fixtureTest('row 23: inline + trailing fragment reassembled without separator', () => {
  const r = bySi.get(23);
  assert.ok(r);
  assert.equal(r.date, '2026-09-07');
  assert.equal(r.type, 'debit');
  assert.equal(r.amount, 16);
  assert.equal(r.particulars, 'POS:FLIPKARTPAYMEN/GURGAON/625026004332');
});

fixtureTest('row 39: fully inline narration, credit derived from balance delta alone (no DR/CR marker)', () => {
  const r = bySi.get(39);
  assert.ok(r);
  assert.equal(r.date, '2026-09-16');
  assert.equal(r.type, 'credit');
  assert.equal(r.amount, 49);
  assert.equal(r.particulars, 'UPI 110666618047 DT');
});

fixtureTest('row 45: wrap-around credit keeps full lines including ARN prefix', () => {
  const r = bySi.get(45);
  assert.ok(r);
  assert.equal(r.date, '2026-09-17');
  assert.equal(r.type, 'credit');
  assert.equal(r.amount, 1);
  assert.equal(r.particulars, 'UPIAB/626099880816/CR/BROKENTU/CITI/setuverify@cit');
});

fixtureTest('row 73: inline bank charge, debit from balance delta', () => {
  const r = bySi.get(73);
  assert.ok(r);
  assert.equal(r.date, '2026-09-24');
  assert.equal(r.type, 'debit');
  assert.equal(r.amount, 47.5);
  assert.equal(r.particulars, 'Sms Charges For Sept Qtr ,2026');
});

fixtureTest('wrapped lines between rows go to the right neighbour', () => {
  assert.equal(bySi.get(38)?.particulars, 'UPIAR/625865239011/DR/Jaimata/YESB/ q607384895@yb');
  assert.equal(bySi.get(40)?.particulars, 'UPIAR/822676372596/DR/lazypay/UTIB/lazypay.payu@a');
  assert.equal(bySi.get(72)?.particulars, 'UPIAR/626706086632/DR/AKASHKU/IPOS/ 7858091702@ax');
  assert.equal(bySi.get(74)?.particulars, 'UPIAR/626745113178/DR/AdityaK/SBIN/akhilesh.7131@');
  assert.equal(bySi.get(28)?.particulars, 'NEFT:GR0WW INVEST TECH PVTLTD - DSCNBA AXNH262510');
  assert.equal(bySi.get(37)?.particulars, 'REFUND/625026004332/6080437020');
});

fixtureTest('multi-line wrap and page-break reassembly across artifacts', () => {
  assert.equal(bySi.get(3)?.particulars, 'UPIAR/135634641865/DR/GROWW IN/HDFC/groww.brk@vali');
  assert.equal(
    bySi.get(55)?.particulars,
    'UPIAB/104080220864/CR/NPCIBHI/HDFC/bhimcashback@h',
  );
  assert.equal(bySi.get(5)?.particulars, 'UPIAR/661161078092/DR/Jaimata/YESB/ Q607384895@yb');
});

fixtureTest('output shape: ISO dates, positive amounts, placeholder category/tags', () => {
  for (const t of result.transactions) {
    assert.match(t.date, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(t.amount > 0);
    assert.equal(t.category, 'Other');
    assert.deepEqual(t.tags, []);
    assert.equal(t.isClarificationNeeded, false);
    assert.equal(t.userNotes, null);
    assert.ok(t.particulars.length > 0);
  }
});

fixtureTest('privacy: everything above the header is cut, whatever its height', () => {
  // 6 fake personal-detail lines + the statement-period line.
  assert.equal(result.diagnostics.linesAboveHeader, 7);
  const kept = [result.text, ...result.rows.map((r) => r.particulars)].join('\n');
  for (const secret of ['RAHUL', 'TESTNAME', 'GOMTI', '520101234567890', 'UBIN0812345', '998877665', 'example.com']) {
    assert.ok(!kept.includes(secret), `${secret} survived`);
  }
  assert.doesNotMatch(result.text, /STATEMENT OF ACCOUNT/);
  assert.match(result.text, /^SI Date Particulars Chq Num Withdrawal Deposit Balance/);
});

fixtureTest('page artifacts and the footer never reach a row', () => {
  for (const r of result.rows) {
    assert.doesNotMatch(r.particulars, /SI Date Particulars/);
    assert.doesNotMatch(r.particulars, /\d+ of \d+/);
    assert.doesNotMatch(r.particulars, /Total|LINKED|Disclaimer/i);
  }
  assert.doesNotMatch(result.text, /OTHER ACCOUNT DETAILS|Registered office/);
});

fixtureTest('counterparty: UPI /DR/ and /CR/ name segment (rows 5, 13)', () => {
  assert.equal(bySi.get(5)?.counterparty, 'Jaimata');
  assert.equal(bySi.get(13)?.counterparty, 'HARIOM');
});

fixtureTest('counterparty: NEFT payee name (row 28); null when no name segment (row 39)', () => {
  assert.equal(bySi.get(28)?.counterparty, 'GR0WW INVEST TECH PVTLTD');
  assert.equal(bySi.get(39)?.counterparty, null);
});

fixtureTest('matchKey: lowercase alphanumeric-only, rule patterns normalize identically', () => {
  for (const t of result.transactions) {
    assert.ok(t.matchKey.length > 0);
    assert.match(t.matchKey, /^[a-z0-9]+$/);
    assert.equal(t.matchKey, normalizeMatchKey(t.particulars));
  }
  assert.equal(bySi.get(39)?.matchKey, 'upi110666618047dt');
  assert.equal(normalizeMatchKey('Jai mata'), 'jaimata');
  assert.equal(normalizeMatchKey('Jaimata'), 'jaimata');
  assert.equal(normalizeMatchKey('jai-mata'), 'jaimata');
});
