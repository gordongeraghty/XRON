import { describe, it, expect } from 'vitest';
import { XRON } from '../../src/index.js';

const KEYS = ['__proto__', 'constructor', 'prototype'];
const LEVELS = [1, 2, 3, 'auto'] as const;

/** An object with own `__proto__`, `constructor` and `prototype` keys. */
function special(i: number, extra: Array<[string, unknown]> = []): Record<string, unknown> {
  const obj = Object.fromEntries<unknown>([
    ['__proto__', { polluted: i }],
    ['constructor', `ctor ${i}`],
    ['prototype', i],
    ...extra,
  ]);
  for (const key of KEYS) expect(Object.hasOwn(obj, key)).toBe(true);
  return obj;
}

/** JSON.stringify writes own `__proto__` keys, so equal text means nothing was lost. */
function expectKept(actual: unknown, expected: unknown): void {
  expect(JSON.stringify(actual)).toBe(JSON.stringify(expected));
  const visit = (value: unknown) => {
    if (value === null || typeof value !== 'object') return;
    if (!Array.isArray(value)) expect(Object.getPrototypeOf(value)).toBe(Object.prototype);
    Object.values(value).forEach(visit);
  };
  visit(actual);
  expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  expect(Object.hasOwn(Object.prototype, 'polluted')).toBe(false);
}

describe('special keys are ordinary keys', () => {
  const values: Array<[string, unknown]> = [
    ['columns', [1, 2, 3].map(i => special(i))],
    ['one object', special(1)],
    ['inline keys', [special(1), { other: 1 }, 2]],
    ['cells', [1, 2, 3].map(i => ({ id: i, v: [special(i)] }))],
    ['nested instances', [1, 2, 3].map(i => ({ id: i, child: special(i) }))],
    ['nested special key', [1, 2, 3].map(i => Object.fromEntries([['__proto__', { a: i, b: 'x' }], ['id', i]]))],
  ];

  it.each(values)('%s survive a round trip at every level', (_, value) => {
    for (const level of LEVELS) {
      expectKept(XRON.parse(XRON.stringify(value, { level }), { strictValidation: true }), value);
    }
  });

  it('are kept in indented text', () => {
    const text = '__proto__:\n  polluted: 1\nconstructor: c\nprototype:\n  __proto__: 2';
    const expected = JSON.parse('{"__proto__":{"polluted":1},"constructor":"c","prototype":{"__proto__":2}}');
    expectKept(XRON.parse(text), expected);
  });

  it('are kept in raw JSON', () => {
    const json = '{"__proto__":{"polluted":1},"constructor":2,"prototype":[{"__proto__":3}]}';
    expectKept(XRON.parse(json), JSON.parse(json));
  });
});
