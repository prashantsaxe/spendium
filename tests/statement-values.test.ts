import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyHeaderLabel } from '../src/lib/statement-layout';
import { maskIdentifiers, parseAmount, parseDate, parseMarker, signedBalance } from '../src/lib/statement-values';

test('parseDate: the day-first formats Indian banks print', () => {
  assert.equal(parseDate('05-09-2026'), '2026-09-05');
  assert.equal(parseDate('05/09/2026'), '2026-09-05');
  assert.equal(parseDate('05.09.2026'), '2026-09-05');
  assert.equal(parseDate('05/09/26'), '2026-09-05');
  assert.equal(parseDate('5-9-2026'), '2026-09-05');
  assert.equal(parseDate('05-Sep-2026'), '2026-09-05');
  assert.equal(parseDate('05 Sep 2026'), '2026-09-05');
  assert.equal(parseDate('05 SEPT 26'), '2026-09-05');
  assert.equal(parseDate('5 September, 2026'), '2026-09-05');
  assert.equal(parseDate('Sep 05, 2026'), '2026-09-05');
  assert.equal(parseDate('2026-09-05'), '2026-09-05');
  assert.equal(parseDate('05/09/2026 10:23:45'), '2026-09-05');
});

test('parseDate: refuses what is not a date', () => {
  for (const s of ['', '31-02-2026', '13/13/2026', '624512345678', 'UPI/DR/05-09', '1,234.00', 'Sep 2026', 'Opening Balance']) {
    assert.equal(parseDate(s), null, s);
  }
});

test('parseAmount: comma styles, markers, signs, currency', () => {
  assert.deepEqual(parseAmount('1,23,456.78'), { value: 123456.78, sign: 1, marker: null });
  assert.deepEqual(parseAmount('123,456.78'), { value: 123456.78, sign: 1, marker: null });
  assert.deepEqual(parseAmount('500'), { value: 500, sign: 1, marker: null });
  assert.deepEqual(parseAmount('28,428.27 Cr'), { value: 28428.27, sign: 1, marker: 'cr' });
  assert.deepEqual(parseAmount('45.00Dr'), { value: 45, sign: 1, marker: 'dr' });
  assert.deepEqual(parseAmount('DR 45.00'), { value: 45, sign: 1, marker: 'dr' });
  assert.deepEqual(parseAmount('-12.50'), { value: 12.5, sign: -1, marker: null });
  assert.deepEqual(parseAmount('(12.50)'), { value: 12.5, sign: -1, marker: null });
  assert.deepEqual(parseAmount('12.50-'), { value: 12.5, sign: -1, marker: null });
  assert.deepEqual(parseAmount('₹ 99.00'), { value: 99, sign: 1, marker: null });
  assert.deepEqual(parseAmount('Rs. 1,000.00'), { value: 1000, sign: 1, marker: null });
  assert.equal(signedBalance(parseAmount('1,000.00 Dr')!), -1000);
});

test('parseAmount: refuses dates, words and malformed numbers', () => {
  for (const s of ['', '05-09-2026', '05/09/26', 'ZOMATO', '12,34', '1.2.3', '(12.00', 'S81234567', 'Amount( )']) {
    assert.equal(parseAmount(s), null, s);
  }
});

test('parseMarker', () => {
  assert.equal(parseMarker('CR'), 'cr');
  assert.equal(parseMarker('Dr.'), 'dr');
  assert.equal(parseMarker('Credit'), 'cr');
  assert.equal(parseMarker('UPI'), null);
});

test('maskIdentifiers: account numbers, IFSC and emails; amounts and dates untouched', () => {
  const out = maskIdentifiers(
    'A/c 520101234567890 IFSC UBIN0812345 mail rahul@example.com UPI/DR/624512345678/ZOMATO 1,23,456.78 05-09-2026',
  );
  assert.equal(
    out,
    'A/c xxxxxxxxxxx7890 IFSC [ifsc] mail [email] UPI/DR/xxxxxxxx5678/ZOMATO 1,23,456.78 05-09-2026',
  );
});

test('classifyHeaderLabel: many banks, one meaning each', () => {
  const cases: Record<string, string> = {
    Date: 'date',
    'Txn Date': 'date',
    'Tran Date': 'date',
    'Transaction Date': 'date',
    'Value Date': 'valueDate',
    'Value Dt': 'valueDate',
    Particulars: 'narration',
    Narration: 'narration',
    Description: 'narration',
    Remarks: 'narration',
    'Transaction Details': 'narration',
    Withdrawal: 'debit',
    'Withdrawal Amt.': 'debit',
    'Debit Amount( )': 'debit',
    'Debit (₹)': 'debit',
    Dr: 'debit',
    Deposit: 'credit',
    'Deposit Amt.': 'credit',
    'Credit Amount( )': 'credit',
    Cr: 'credit',
    Amount: 'amount',
    'Transaction Amount (INR)': 'amount',
    'Dr/Cr': 'drcr',
    'Debit/Credit': 'drcr',
    Balance: 'balance',
    'Balance( )': 'balance',
    'Closing Balance': 'balance',
    'Balance (Rs.)': 'balance',
    SI: 'reference',
    'Sl No': 'reference',
    'Chq Num': 'reference',
    'Chq./Ref.No.': 'reference',
    'Cheque Details': 'reference',
    'Transaction Id': 'reference',
    'Ref No./Cheque No.': 'reference',
    Statement: 'unknown',
  };
  for (const [label, role] of Object.entries(cases)) {
    assert.equal(classifyHeaderLabel(label), role, label);
  }
});

test('parseAmount: Dr/Cr in brackets, stuck to the number', () => {
  assert.deepEqual(parseAmount('1234.56(Dr)'), { value: 1234.56, sign: 1, marker: 'dr' });
  assert.deepEqual(parseAmount('99999.99(Cr)'), { value: 99999.99, sign: 1, marker: 'cr' });
  assert.deepEqual(parseAmount('45.00 [CR]'), { value: 45, sign: 1, marker: 'cr' });
  assert.deepEqual(parseAmount('(Dr) 45.00'), { value: 45, sign: 1, marker: 'dr' });
  assert.equal(signedBalance(parseAmount('500.00(Dr)')!), -500);
});
