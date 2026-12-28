import { describe, expect, it } from 'vitest';
import { decodeShareState, encodeShareState, type ShareableState } from '../shareState';

describe('URL Hash 分享状态编解码', () => {
  it('正常完成 gzip (z:) 压缩编码与解码往返（含大载荷 treeJson / vlsmJson）', async () => {
    const sample: ShareableState = {
      version: 1,
      activeTab: 'tree',
      targetCidr: '10.10.0.0/16',
      hostMode: 'rfc',
      treeJson: JSON.stringify({
        nodes: Array.from({ length: 120 }, (_, i) => ({
          id: `v4_${i}`,
          label: `子网业务-${i}`,
          prefix: 24,
        })),
      }),
      vlsmJson: JSON.stringify({
        parentCidr: '10.10.0.0/16',
        requirements: [{ id: '1', name: '办公网', hostCount: 500 }],
      }),
    };

    const encoded = await encodeShareState(sample);
    expect(encoded.startsWith('z:')).toBe(true);

    const decoded = await decodeShareState(`#s=${encoded}`);
    expect(decoded).toEqual(sample);
  });

  it('兼容 j: 未压缩 Base64URL 格式解码', async () => {
    const sample: ShareableState = {
      version: 1,
      activeTab: 'inspector',
      targetCidr: '2001:db8::/48',
      hostMode: 'classic',
    };
    const jsonBytes = new TextEncoder().encode(JSON.stringify(sample));
    let binary = '';
    for (let i = 0; i < jsonBytes.length; i++) {
      binary += String.fromCharCode(jsonBytes[i]!);
    }
    const b64url = btoa(binary)
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');

    const decoded = await decodeShareState(`#s=j:${b64url}`);
    expect(decoded).toEqual(sample);
  });

  it('对空串与损坏数据安全返回 null', async () => {
    expect(await decodeShareState('')).toBeNull();
    expect(await decodeShareState('#s=z:not-valid-gzip!!!')).toBeNull();
    expect(await decodeShareState('#s=x:unknown')).toBeNull();
  });
});
