import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prettyVendor } from '../src/lib/vendor';

test('prettyVendor pulls the counterparty and re-cases only all-caps/all-lower names', () => {
  const cases: [string, string][] = [
    ['UPIAR/626125487845/DR/Kanishka/SBIN/ 9125923638@ib', 'Kanishka'],
    ['UPIAB/104085030998/CR/GROWW IN/HDFC/groww.balance@', 'Groww In'],
    ['UPIAR/626/DR/PATLIPUT/YESB/paytmqr6x60pe@', 'Patliput'],
    ['UPIAR/626/DR/lazypay/UTIB/lazypay.payu@a', 'Lazypay'],
    ['UPIAR/626/DR/AdityaK/SBIN/akhilesh.7131@', 'AdityaK'],
    ['UPIAR/626/DR/WWWMYNT/HDFC/myntra2.payu@h', 'Mynt'],
    ['UPIAR/626/DR/MS SNAN/YESB/ q035891465@yb', 'Ms Snan'],
    ['NEFT:GR0WW INVEST TECH PVTLTD - DSCNBA AXNH0001', 'Gr0ww Invest Tech Pvtltd'],
    ['IMPSAB/512345678/GrowwInvest Tech P/998877', 'GrowwInvest Tech P'],
    ['POS:FLIPKARTPAYMEN/GURGAON/123456', 'Flipkartpaymen'],
    ['Sms Charges For Sept Qtr ,2026', 'Sms Charges For Sept Qtr ,2026'],
    // Name-first UPI, direction prefixes, card and mandate narrations (word-wrapped layouts).
    ['UPI/RAVI KUMAR/UBIN/478600000330/Payment from', 'Ravi Kumar'],
    ['UPI/Mr RAMESH RATH/UNBA/822400000913/Pay to Shop', 'Mr Ramesh Rath'],
    ['UPI/DR/624512345678/ZOMATO/zomato@hdfc', 'Zomato'],
    ['Recd:IMPS/630500000100/PRIYA S/KKBK/X1234/nov', 'Priya S'],
    ['PCI/6318/EXAMPLESHOP.COM/+1855700000126/00:30 (Value Date: 02-Nov-26)', 'Exampleshop'],
    ['NACH-MUT-DR-ACME INVEST TECH PR-9EHQ49KJ5OFQIB', 'Acme Invest Tech'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(prettyVendor(input), expected, input);
  }
});

test('prettyVendor falls back to the raw text when the name segment has no letters', () => {
  assert.equal(prettyVendor('UPIAR/1/DR/12345/SBIN/x'), 'UPIAR/1/DR/12345/SBIN/x');
});
