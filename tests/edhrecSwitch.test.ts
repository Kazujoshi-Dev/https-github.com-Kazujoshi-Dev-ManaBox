import test from 'node:test';
import assert from 'node:assert/strict';
import { isEdhrecEnabled } from '../src/server/edhrec';

test('wyłącznik EDHREC: domyślnie włączone, wyłącza tylko wyraźne „nie”', () => {
  const before = process.env.EDHREC_ENABLED;
  const check = (v?: string) => {
    if (v === undefined) delete process.env.EDHREC_ENABLED;
    else process.env.EDHREC_ENABLED = v;
    return isEdhrecEnabled();
  };
  assert.deepEqual([undefined, '', 'true', '1'].map(check), [true, true, true, true]);
  assert.deepEqual(['false', ' FALSE ', '0', 'off', 'no', 'nie'].map(check), [false, false, false, false, false, false]);
  if (before === undefined) delete process.env.EDHREC_ENABLED;
  else process.env.EDHREC_ENABLED = before;
});
