import { describe, it, expect } from 'vitest';
import { XRON } from '../../src/index.js';
import { compressToolContentItems, FORMAT_HINT } from '../../src/mcp/tools.js';

describe('xron-mcp compression', () => {
  it('compresses large JSON array content to XRON with FORMAT_HINT', () => {
    const data = Array.from({ length: 15 }, (_, i) => ({
      id: i + 1,
      name: `Employee ${i + 1}`,
      dept: i % 2 === 0 ? 'Sales_Enterprise_APAC' : 'Engineering_Platform',
    }));
    const input = [{ type: 'text', text: JSON.stringify(data) }];
    const [result] = compressToolContentItems(input, 150, false);

    expect(result.text!.startsWith(FORMAT_HINT)).toBe(true);
    const xronBody = result.text!.slice(FORMAT_HINT.length + 1);
    const restored = XRON.parse(xronBody, { strictValidation: true });
    expect(restored).toEqual(data);
  });

  it('passes through small JSON payloads (< 150 bytes) without FORMAT_HINT', () => {
    for (const raw of ['{"a":1}', '[]', '{}', '{"key":"value"}']) {
      const input = [{ type: 'text', text: raw }];
      const [result] = compressToolContentItems(input, 150, false);
      expect(result.text).toBe(raw);
    }
  });

  it('skips compression when isError is true', () => {
    const data = Array.from({ length: 20 }, (_, i) => ({ id: i, msg: 'repeated error payload' }));
    const raw = JSON.stringify(data);
    const input = [{ type: 'text', text: raw }];
    const [result] = compressToolContentItems(input, 150, true);
    expect(result.text).toBe(raw);
  });

  it('passes through non-JSON text and invalid JSON unchanged', () => {
    const plain = [{ type: 'text', text: 'Hello, this is plain text.' }];
    expect(compressToolContentItems(plain)[0].text).toBe('Hello, this is plain text.');

    const badJson = [{ type: 'text', text: '{not valid json: ]}' + ' '.repeat(200) }];
    expect(compressToolContentItems(badJson)[0].text).toBe(badJson[0].text);
  });

  it('passes through image content and empty arrays unchanged', () => {
    const img = [{ type: 'image', data: 'base64data==', mimeType: 'image/png' }];
    expect(compressToolContentItems(img)[0]).toEqual(img[0]);
    expect(compressToolContentItems([])).toEqual([]);
  });
});
