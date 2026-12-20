/**
 * The parser on layouts it has never seen, built with tests/helpers/
 * statement-builder. None of these shapes is written into the parser; each
 * test checks rows, money direction, the balance walk and the privacy cut.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseStatement, StatementLayoutError, type ParseResult } from '../src/lib/parse-statement';
import { buildStatement, type ColumnSpec, type RowSpec, type StatementSpec } from './helpers/statement-builder';

const SECRETS = ['RAHUL', 'TESTNAME', 'GOMTI', '520101234567890', 'UBIN0812345', '998877665', 'example.com'];

const PREAMBLE = [
  'UNION BANK OF INDIA',
  'Statement of Account',
  'Customer Name : RAHUL TESTNAME',
  'Address : 12 FAKE STREET, GOMTI NAGAR',
  'LUCKNOW UTTAR PRADESH 226010',
  'Account Number : 520101234567890',
  'IFSC : UBIN0812345 Customer ID : 998877665',
  'Email : rahul.testname@example.com',
  'Statement Period : 01/09/2026 to 08/09/2026',
  'Account Type : SAVINGS',
];

function assertNoSecrets(result: ParseResult) {
  const kept = [result.text, ...result.rows.flatMap((r) => [r.particulars, r.reference ?? ''])].join('\n');
  for (const secret of SECRETS) assert.ok(!kept.includes(secret), `${secret} survived`);
}

function dump(result: ParseResult): string {
  return JSON.stringify({ verified: result.verified, totals: result.totals, diagnostics: result.diagnostics }, null, 2);
}

// --- "format 2": Date | Transaction Id | Remarks | Debit Amount | Credit Amount | Balance

/** Header as the user's second Union Bank format prints it: labels stacked over two lines. */
function format2Columns(labelsCentred = false): ColumnSpec[] {
  const centred = labelsCentred ? 1 : 0;
  return [
    { key: 'date', header: ['Date'], x: 30, width: 48, headerOffset: centred },
    { key: 'id', header: ['Transaction', 'Id'], x: 82, width: 56 },
    { key: 'remarks', header: ['Remarks'], x: 142, width: 170, headerOffset: centred },
    { key: 'debit', header: ['Debit', 'Amount( )'], x: 316, width: 54, align: 'right' },
    { key: 'credit', header: ['Credit', 'Amount( )'], x: 376, width: 54, align: 'right' },
    {
      key: 'balance',
      header: ['Balance( )'],
      x: 436,
      width: 64,
      align: 'right',
      headerOffset: labelsCentred ? 1 : 2,
    },
  ];
}

const FORMAT2_ROWS: RowSpec[] = [
  { date: '01/09/2026', id: 'S81234567', remarks: ['UPI/DR/624512345678/', 'ZOMATO/zomato@hdfc'], debit: '450.00', balance: '9,550.00' },
  { date: '02/09/2026', id: 'S81234568', remarks: ['UPI/CR/624598765432/', 'RAVI KUMAR/ravi@ybl'], credit: '2,000.00', balance: '11,550.00' },
  {
    date: '03/09/2026',
    id: ['S8123', '4569'],
    remarks: ['NEFT/SALARY SEPT/ACME', 'TECHNOLOGIES PVT LTD/', 'N245262510'],
    credit: '45,000.00',
    balance: '56,550.00',
  },
  { date: '04/09/2026', id: 'S81234570', remarks: 'ATM WDL/LUCKNOW', debit: '5,000.00', balance: '51,550.00' },
  { date: '05/09/2026', id: 'S81234571', remarks: ['UPI/DR/625012345111/', 'BLINKIT/blinkit.payu@hdfc'], debit: '1,234.56', balance: '50,315.44' },
  { date: '06/09/2026', id: 'S81234572', remarks: 'SMS CHARGES', debit: '17.70', balance: '50,297.74' },
  {
    date: '07/09/2026',
    id: 'S81234573',
    remarks: ['UPI/DR/625112345222/', 'UBER INDIA/uber@axis/', 'RIDE 7SEP'],
    debit: '312.00',
    balance: '49,985.74',
  },
  { date: '08/09/2026', id: 'S81234574', remarks: ['UPI/CR/625212345333/', 'REFUND/AMAZON PAY'], credit: '499.00', balance: '50,484.74' },
];

const FORMAT2_EXPECTED = [
  { date: '2026-09-01', type: 'debit', amount: 450, particulars: 'UPI/DR/624512345678/ZOMATO/zomato@hdfc' },
  { date: '2026-09-02', type: 'credit', amount: 2000, particulars: 'UPI/CR/624598765432/RAVI KUMAR/ravi@ybl' },
  { date: '2026-09-03', type: 'credit', amount: 45000, particulars: 'NEFT/SALARY SEPT/ACME TECHNOLOGIES PVT LTD/N245262510' },
  { date: '2026-09-04', type: 'debit', amount: 5000, particulars: 'ATM WDL/LUCKNOW' },
  { date: '2026-09-05', type: 'debit', amount: 1234.56, particulars: 'UPI/DR/625012345111/BLINKIT/blinkit.payu@hdfc' },
  { date: '2026-09-06', type: 'debit', amount: 17.7, particulars: 'SMS CHARGES' },
  { date: '2026-09-07', type: 'debit', amount: 312, particulars: 'UPI/DR/625112345222/UBER INDIA/uber@axis/RIDE 7SEP' },
  { date: '2026-09-08', type: 'credit', amount: 499, particulars: 'UPI/CR/625212345333/REFUND/AMAZON PAY' },
];

function format2(overrides: Partial<StatementSpec> = {}): StatementSpec {
  return {
    columns: format2Columns(),
    rows: FORMAT2_ROWS,
    preamble: PREAMBLE,
    pageHeader: ['UNION BANK OF INDIA', 'Account Number : 520101234567890 Page 2'],
    rowsPerPage: 5,
    ...overrides,
  };
}

function assertFormat2(result: ParseResult) {
  assert.equal(result.verified, true, dump(result));
  assert.deepEqual(
    result.transactions.map(({ date, type, amount, particulars }) => ({ date, type, amount, particulars })),
    FORMAT2_EXPECTED,
    dump(result),
  );
  assert.equal(result.totals.opening, 10000);
  assert.equal(result.diagnostics.openingBalanceFrom, 'first-row');
  assert.equal(result.totals.parsedDebits, 7014.26);
  assert.equal(result.totals.parsedCredits, 47499);
  assertNoSecrets(result);
}

test('format 2: stacked two-line header, Transaction Id column, wrapped remarks, top-aligned rows', () => {
  const result = parseStatement(buildStatement(format2()));
  assertFormat2(result);
  assert.deepEqual(
    result.diagnostics.header.columns.map((c) => [c.label, c.role]),
    [
      ['Date', 'date'],
      ['Transaction Id', 'reference'],
      ['Remarks', 'narration'],
      ['Debit Amount( )', 'debit'],
      ['Credit Amount( )', 'credit'],
      ['Balance( )', 'balance'],
    ],
  );
  assert.equal(result.diagnostics.wrapMode, 'top');
  assert.equal(result.rows[0].reference, 'S81234567');
  // A tall top section is cut whole: 10 preamble lines on page 1, 2 on page 2.
  assert.equal(result.diagnostics.linesAboveHeader, 12);
});

test('format 2: header labels centred against the stacked ones (three header lines)', () => {
  const result = parseStatement(buildStatement(format2({ columns: format2Columns(true) })));
  assertFormat2(result);
  assert.equal(result.diagnostics.header.columns.find((c) => c.role === 'reference')?.label, 'Transaction Id');
});

test('format 2: rows centred on their date line, with space between rows', () => {
  const result = parseStatement(buildStatement(format2({ wrap: 'centered', rowPadding: 4 })));
  assertFormat2(result);
  assert.equal(result.diagnostics.wrapMode, 'centered');
  assert.equal(result.diagnostics.wrapModeFrom, 'spacing');
});

test('format 2: rows centred, no extra space between rows', () => {
  const result = parseStatement(buildStatement(format2({ wrap: 'centered' })));
  assertFormat2(result);
});

test('format 2: top-aligned rows with space between them', () => {
  const result = parseStatement(buildStatement(format2({ rowPadding: 5 })));
  assertFormat2(result);
  assert.equal(result.diagnostics.wrapModeFrom, 'spacing');
});

test('format 2: later pages without a repeated header keep the columns and drop the page banner', () => {
  const result = parseStatement(buildStatement(format2({ repeatHeader: false })));
  assertFormat2(result);
  assert.ok(!result.rows.some((r) => /UNION BANK/.test(r.particulars)));
});

test('format 2: one row whose balance does not follow is flagged, the rest still read', () => {
  const rows = FORMAT2_ROWS.map((r) => ({ ...r }));
  rows[3] = { ...rows[3], debit: '500.00' }; // balance still says 5,000 was taken
  const result = parseStatement(buildStatement(format2({ rows })));
  assert.equal(result.verified, false);
  assert.equal(result.transactions.length, 8);
  assert.deepEqual(result.diagnostics.unbalancedRows.map((r) => r.si), [4]);
  assert.deepEqual(
    result.transactions.map((t) => t.isClarificationNeeded),
    [false, false, false, true, false, false, false, false],
  );
});

test('format 2: printed totals that disagree with the rows mean not verified', () => {
  const result = parseStatement(
    buildStatement(format2({ footer: ['Total Debits : 7,014.26', 'Total Credits : 47,000.00'] })),
  );
  assert.equal(result.totals.statedCredits, 47000);
  assert.equal(result.verified, false);
  assert.equal(result.transactions.length, 8);
});

// --- other banks' shapes

test('single Amount column with a Dr/Cr column, newest first, "05 Sep 2026" dates', () => {
  const columns: ColumnSpec[] = [
    { key: 'date', header: ['Txn Date'], x: 30, width: 52 },
    { key: 'value', header: ['Value Date'], x: 86, width: 52 },
    { key: 'desc', header: ['Description'], x: 142, width: 160 },
    { key: 'chq', header: ['Cheque No.'], x: 306, width: 44 },
    { key: 'amount', header: ['Amount'], x: 354, width: 56, align: 'right' },
    { key: 'drcr', header: ['Dr/Cr'], x: 416, width: 24 },
    { key: 'balance', header: ['Balance'], x: 444, width: 70, align: 'right' },
  ];
  const rows: RowSpec[] = [
    { date: '04 Sep 2026', value: '04 Sep 2026', desc: 'NACH/SIP/GROWW MF', amount: '2,500.00', drcr: 'DR', balance: '7,300.00' },
    { date: '03 Sep 2026', value: '03 Sep 2026', desc: ['IMPS/P2A/624712345678/', 'PRIYA S'], amount: '800.00', drcr: 'CR', balance: '9,800.00' },
    { date: '02 Sep 2026', value: '02 Sep 2026', desc: 'POS/DMART LUCKNOW', amount: '1,000.00', drcr: 'DR', balance: '9,000.00' },
  ];
  const result = parseStatement(buildStatement({ columns, rows, preamble: PREAMBLE }));
  assert.equal(result.verified, true, dump(result));
  assert.equal(result.diagnostics.order, 'newest-first');
  assert.deepEqual(
    result.transactions.map(({ date, type, amount }) => ({ date, type, amount })),
    [
      { date: '2026-09-02', type: 'debit', amount: 1000 },
      { date: '2026-09-03', type: 'credit', amount: 800 },
      { date: '2026-09-04', type: 'debit', amount: 2500 },
    ],
  );
  assert.equal(result.totals.opening, 10000);
  assert.equal(result.transactions[1].particulars, 'IMPS/P2A/624712345678/PRIYA S');
  assertNoSecrets(result);
});

test('Withdrawal Amt. / Deposit Amt. / Closing Balance, dd/mm/yy, 0.00 in the unused column, totals footer', () => {
  const columns: ColumnSpec[] = [
    { key: 'date', header: ['Date'], x: 30, width: 40 },
    { key: 'narr', header: ['Narration'], x: 74, width: 180 },
    { key: 'ref', header: ['Chq./Ref.No.'], x: 258, width: 60 },
    { key: 'vdate', header: ['Value Dt'], x: 322, width: 40 },
    { key: 'wd', header: ['Withdrawal Amt.'], x: 366, width: 66, align: 'right' },
    { key: 'dep', header: ['Deposit Amt.'], x: 436, width: 60, align: 'right' },
    { key: 'bal', header: ['Closing Balance'], x: 500, width: 66, align: 'right' },
  ];
  const rows: RowSpec[] = [
    { date: '01/09/26', narr: 'OPENING BALANCE', bal: '1,00,000.00' },
    { date: '01/09/26', narr: ['UPI-SWIGGY-SWIGGY@ICICI-', 'ICIC0DC0099-624412345678'], ref: '0000624412345678', vdate: '01/09/26', wd: '389.00', dep: '0.00', bal: '99,611.00' },
    { date: '02/09/26', narr: 'INTEREST PAID TILL 01-SEP-2026', ref: '0000000000000000', vdate: '02/09/26', wd: '0.00', dep: '1,234.00', bal: '1,00,845.00' },
  ];
  const result = parseStatement(
    buildStatement({
      columns,
      rows,
      preamble: PREAMBLE,
      footer: [
        'STATEMENT SUMMARY',
        'Opening Balance Dr Count Cr Count Debits Credits Closing Bal',
        'Total Withdrawals : 389.00',
        'Total Deposits : 1,234.00',
      ],
    }),
  );
  assert.equal(result.verified, true, dump(result));
  assert.equal(result.diagnostics.openingBalanceFrom, 'row');
  assert.equal(result.totals.opening, 100000);
  assert.deepEqual(
    result.transactions.map(({ date, type, amount }) => ({ date, type, amount })),
    [
      { date: '2026-09-01', type: 'debit', amount: 389 },
      { date: '2026-09-02', type: 'credit', amount: 1234 },
    ],
  );
  assert.equal(result.transactions[0].particulars, 'UPI-SWIGGY-SWIGGY@ICICI-ICIC0DC0099-624412345678');
  assert.equal(result.totals.statedDebits, 389);
  assertNoSecrets(result);
});

test('date printed only on the first row of a day', () => {
  const columns: ColumnSpec[] = [
    { key: 'date', header: ['Date'], x: 30, width: 50 },
    { key: 'part', header: ['Particulars'], x: 84, width: 180 },
    { key: 'dr', header: ['Debit'], x: 270, width: 60, align: 'right' },
    { key: 'cr', header: ['Credit'], x: 336, width: 60, align: 'right' },
    { key: 'bal', header: ['Balance'], x: 402, width: 70, align: 'right' },
  ];
  const rows: RowSpec[] = [
    { date: '10-09-2026', part: 'UPI/DR/1/TEA', dr: '20.00', bal: '980.00' },
    { part: 'UPI/DR/2/SNACKS', dr: '30.00', bal: '950.00' },
    { date: '11-09-2026', part: 'UPI/CR/3/FRIEND', cr: '50.00', bal: '1,000.00' },
  ];
  const result = parseStatement(buildStatement({ columns, rows }));
  assert.equal(result.verified, true, dump(result));
  assert.deepEqual(result.transactions.map((t) => t.date), ['2026-09-10', '2026-09-10', '2026-09-11']);
});

test('a page with no transaction table is refused before anything is read', () => {
  const doc = buildStatement({
    columns: [
      { key: 'a', header: ['Name'], x: 30, width: 100 },
      { key: 'b', header: ['Policy'], x: 140, width: 100 },
    ],
    rows: [{ a: 'RAHUL TESTNAME', b: 'LIFE COVER' }],
  });
  assert.throws(() => parseStatement(doc), StatementLayoutError);
});

test('a later "linked accounts" table with dates and balances is not read as transactions', () => {
  const result = parseStatement(
    buildStatement(
      format2({
        footer: [
          'LINKED DEPOSITS',
          'SI Scheme Type Account Number Open Date Maturity Date ROI (%) Balance',
          '1 FD 520101234567891 01-01-2026 01-01-2027 7.10 50,000.00',
        ],
      }),
    ),
  );
  assertFormat2(result);
});

test('format 2 as the real file prints it: "Amount(" + stray ")", amounts like 1234.56(Dr), rows centred on the date', () => {
  // Shapes taken from the user's real statement (inspect-statement output), not its data.
  const columns: ColumnSpec[] = [
    { key: 'date', header: ['Date'], x: 30, width: 46, headerOffset: 1 },
    { key: 'id', header: ['Transaction', 'Id'], x: 99, width: 52 },
    { key: 'remarks', header: ['Remarks'], x: 183, width: 160, headerOffset: 1 },
    { key: 'debit', header: ['Debit', 'Amount('], x: 352, width: 40, align: 'right' },
    { key: 'p1', header: [')'], x: 399, width: 4, headerOffset: 2 },
    { key: 'credit', header: ['Credit', 'Amount('], x: 430, width: 40, align: 'right' },
    { key: 'p2', header: [')'], x: 476, width: 4, headerOffset: 2 },
    { key: 'balance', header: ['Balance('], x: 509, width: 38, align: 'right', headerOffset: 1 },
    { key: 'p3', header: [')'], x: 553, width: 4, headerOffset: 1 },
  ];
  const money = (s: string) => s.replace(/,/g, '');
  const rows: RowSpec[] = FORMAT2_ROWS.map((r) => ({
    date: String(r.date).replace(/\//g, '-'),
    id: Array.isArray(r.id) ? r.id.join('') : r.id,
    remarks: Array.isArray(r.remarks) ? r.remarks.slice(0, 2) : [r.remarks as string, '/LKO'],
    ...(r.debit ? { debit: `${money(String(r.debit))}(Dr)` } : {}),
    ...(r.credit ? { credit: `${money(String(r.credit))}(Cr)` } : {}),
    balance: `${money(String(r.balance))}(Cr)`,
  }));
  const result = parseStatement(
    buildStatement({
      columns,
      rows,
      preamble: PREAMBLE,
      rowsPerPage: 5,
      wrap: 'centered',
      lineSpacing: 10.4,
      rowPadding: 2.3,
    }),
  );
  assert.equal(result.verified, true, dump(result));
  assert.deepEqual(
    result.diagnostics.header.columns.map((c) => [c.label, c.role]),
    [
      ['Date', 'date'],
      ['Transaction Id', 'reference'],
      ['Remarks', 'narration'],
      ['Debit Amount()', 'debit'],
      ['Credit Amount()', 'credit'],
      ['Balance()', 'balance'],
    ],
  );
  assert.equal(result.diagnostics.wrapMode, 'centered');
  assert.deepEqual(
    result.transactions.map(({ type, amount }) => ({ type, amount })),
    FORMAT2_EXPECTED.map(({ type, amount }) => ({ type, amount })),
  );
  assert.equal(result.transactions[0].particulars, 'UPI/DR/624512345678/ZOMATO/zomato@hdfc');
  assert.equal(result.transactions[3].particulars, 'ATM WDL/LUCKNOW/LKO');
  assertNoSecrets(result);
});

// --- word-wrapped descriptions: # | Date | Description | Chq/Ref. No. | Withdrawal (Dr.) | Deposit (Cr.) | Balance

test('descriptions wrapped at spaces keep the space; wrapped after a hyphen they do not', () => {
  const columns: ColumnSpec[] = [
    { key: 'n', header: ['#'], x: 20, width: 14 },
    { key: 'date', header: ['Date'], x: 40, width: 48 },
    { key: 'desc', header: ['Description'], x: 92, width: 172 },
    { key: 'ref', header: ['Chq/Ref. No.'], x: 268, width: 80 },
    { key: 'debit', header: ['Withdrawal (Dr.)'], x: 352, width: 70, align: 'right' },
    { key: 'credit', header: ['Deposit (Cr.)'], x: 426, width: 60, align: 'right' },
    { key: 'balance', header: ['Balance'], x: 490, width: 60, align: 'right' },
  ];
  const rows: RowSpec[] = [
    { n: '-', date: '-', desc: 'Opening Balance', ref: '-', debit: '-', credit: '-', balance: '1,000.00' },
    {
      n: '1',
      date: '01 Nov 2026',
      desc: ['Recd:IMPS/630500000100/PRIYA', 'S/KKBK/X1234/nov'],
      ref: 'IMPS-630500000314',
      credit: '5,000.00',
      balance: '6,000.00',
    },
    {
      n: '2',
      date: '01 Nov 2026',
      desc: ['UPI/RAVI', 'KUMAR/UBIN/478600000330/Payment from'],
      ref: 'UPI-630500000534',
      debit: '300.00',
      balance: '5,700.00',
    },
    {
      n: '3',
      date: '01 Nov 2026',
      desc: ['PCI/6318/EXAMPLESHOP.COM/+1855700000126/', '00:30 (Value Date: 02-Nov-26)'],
      ref: '630500000194',
      debit: '152.80',
      balance: '5,547.20',
    },
    {
      n: '4',
      date: '02 Nov 2026',
      desc: ['CHRG-POS TXN DECLINE FEE/31-10-', '26/XX6318/HELP (Value Date: 01-Nov-26)'],
      debit: '29.50',
      balance: '5,517.70',
    },
    {
      n: '5',
      date: '05 Nov 2026',
      desc: ['NACH-MUT-DR-ACME INVEST TECH PR-', '9EHQ49KJ5OFQIB'],
      ref: ['NACHDR051126011232', '88'],
      debit: '2,000.00',
      balance: '3,517.70',
    },
  ];
  const result = parseStatement(buildStatement({ columns, rows, preamble: PREAMBLE, rowPadding: 3 }));
  assert.equal(result.verified, true, dump(result));
  assert.deepEqual(
    result.transactions.map((t) => t.particulars),
    [
      'Recd:IMPS/630500000100/PRIYA S/KKBK/X1234/nov',
      'UPI/RAVI KUMAR/UBIN/478600000330/Payment from',
      'PCI/6318/EXAMPLESHOP.COM/+1855700000126/00:30 (Value Date: 02-Nov-26)',
      'CHRG-POS TXN DECLINE FEE/31-10-26/XX6318/HELP (Value Date: 01-Nov-26)',
      'NACH-MUT-DR-ACME INVEST TECH PR-9EHQ49KJ5OFQIB',
    ],
  );
  assert.deepEqual(
    result.transactions.map((t) => t.counterparty),
    ['PRIYA S', 'RAVI KUMAR', 'EXAMPLESHOP.COM', null, 'ACME INVEST TECH'],
  );
  assertNoSecrets(result);
});
