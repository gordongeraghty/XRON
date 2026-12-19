import { describe, it, expect } from 'vitest';
import { XRON } from '../../src/index';

describe('XRON Streaming', () => {
  it('should stringify and parse asynchronously', async () => {
    const data = [{ id: 1, name: 'Alice' }, { id: 2, name: 'Bob' }];
    
    // Test stringifyStream
    const stream = XRON.stringifyStream(data, { level: 2 });
    let output = '';
    for await (const chunk of stream) {
      output += chunk;
    }
    
    const syncOutput = XRON.stringify(data, { level: 2 });
    expect(output).toEqual(syncOutput);

    // Test parseStream
    async function* asyncGenerator() {
      yield syncOutput;
    }
    
    const parsed = [];
    for await (const item of XRON.parseStream(asyncGenerator())) {
      parsed.push(item);
    }
    
    expect(parsed).toEqual(data);
  });

  it('should decode chunked Uint8Array and Buffer input including split UTF-8', async () => {
    const data = [{ id: 1, label: 'café 🚀' }, { id: 2, label: 'naïve' }];
    const encoded = new TextEncoder().encode(XRON.stringify(data, { level: 2 }));
    const emojiByteIdx = encoded.indexOf(0xf0);
    expect(emojiByteIdx).toBeGreaterThan(-1);

    async function* uint8Chunks() {
      yield encoded.subarray(0, emojiByteIdx + 2);
      yield encoded.subarray(emojiByteIdx + 2);
    }

    const fromUint8 = [];
    for await (const item of XRON.parseStream(uint8Chunks())) {
      fromUint8.push(item);
    }
    expect(fromUint8).toEqual(data);

    async function* bufferChunks() {
      yield Buffer.from(encoded.subarray(0, emojiByteIdx + 1));
      yield Buffer.from(encoded.subarray(emojiByteIdx + 1));
    }

    const fromBuffer = [];
    for await (const item of XRON.parseStream(bufferChunks())) {
      fromBuffer.push(item);
    }
    expect(fromBuffer).toEqual(data);
  });
});
