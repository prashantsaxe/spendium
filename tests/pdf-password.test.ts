import assert from 'node:assert/strict';
import test from 'node:test';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { classifyPdfError } from '../src/lib/pdf-extract';

test('classifyPdfError returns PASSWORD_REQUIRED when no password was provided', () => {
  const err = Object.assign(new Error('No password given'), {
    name: 'PasswordException',
    code: pdfjs.PasswordResponses.NEED_PASSWORD,
  });
  const classified = classifyPdfError(err);
  assert.equal(classified.code, 'PASSWORD_REQUIRED');
  assert.match(classified.message, /password-protected/i);
});

test('classifyPdfError returns INCORRECT_PASSWORD when password is wrong', () => {
  const err = Object.assign(new Error('Incorrect Password'), {
    name: 'PasswordException',
    code: pdfjs.PasswordResponses.INCORRECT_PASSWORD,
  });
  const classified = classifyPdfError(err);
  assert.equal(classified.code, 'INCORRECT_PASSWORD');
  assert.match(classified.message, /didn’t unlock/i);
});

test('classifyPdfError leaves corrupt PDF errors without a password code', () => {
  const classified = classifyPdfError(new Error('Invalid PDF structure'));
  assert.equal(classified.code, undefined);
  assert.match(classified.message, /corrupt/i);
});
