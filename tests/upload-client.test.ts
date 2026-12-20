import assert from 'node:assert/strict';
import { test } from 'node:test';
import { splitNdjson, uploadErrorMessage } from '../src/lib/upload-client';

test('splitNdjson: complete lines become events, a partial line waits', () => {
  const a = splitNdjson('{"stage":"reading"}\n{"stage":"matching","to');
  assert.deepEqual(a.events, [{ stage: 'reading' }]);
  const b = splitNdjson(`${a.rest}tal":74}\n\n`);
  assert.deepEqual(b.events, [{ stage: 'matching', total: 74 }]);
  assert.equal(b.rest, '');
});

test('splitNdjson: a garbled line is skipped, not fatal', () => {
  assert.deepEqual(splitNdjson('nope\n{"stage":"saving","total":3}\n').events, [
    { stage: 'saving', total: 3 },
  ]);
});

test('uploadErrorMessage: 502 says nothing was saved; 422 keeps the server reason', () => {
  assert.match(uploadErrorMessage(502, 'x'), /wasn’t saved/);
  assert.equal(uploadErrorMessage(422, 'This PDF has no text layer.'), 'This PDF has no text layer.');
});

test('splitNdjson: preserves structured password error codes', () => {
  const { events } = splitNdjson(
    '{"stage":"error","status":422,"error":"Password needed","code":"PASSWORD_REQUIRED"}\n' +
      '{"stage":"error","status":422,"error":"Wrong password","code":"INCORRECT_PASSWORD"}\n',
  );
  assert.deepEqual(events, [
    { stage: 'error', status: 422, error: 'Password needed', code: 'PASSWORD_REQUIRED' },
    { stage: 'error', status: 422, error: 'Wrong password', code: 'INCORRECT_PASSWORD' },
  ]);
});

