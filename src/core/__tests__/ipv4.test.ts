import { describe, expect, it } from 'vitest';
import {
  analyzeIpv4,
  classifyIpv4,
  formatIpv4,
  ipv4ToBinaryOctets,
  ipv4ToReverseDns,
  maskToPrefixV4,
  parseIpv4,
  prefixToMaskV4,
  prefixToWildcardV4,
} from '../ipv4';

describe('IPv4 核心计算引擎', () => {
  it('正确解析与格式化标准 IPv4 地址', () => {
    expect(formatIpv4(parseIpv4('0.0.0.0'))).toBe('0.0.0.0');
    expect(formatIpv4(parseIpv4('192.168.1.1'))).toBe('192.168.1.1');
    expect(formatIpv4(parseIpv4('255.255.255.255'))).toBe('255.255.255.255');
  });

  it('严格拒绝非法地址与八进制前导零', () => {
    expect(() => parseIpv4('010.0.0.1')).toThrow();
    expect(() => parseIpv4('192.168.01.1')).toThrow();
    expect(() => parseIpv4('256.0.0.1')).toThrow();
    expect(() => parseIpv4('192.168.1')).toThrow();
    expect(() => parseIpv4('192.168.1.a')).toThrow();
  });

  it('掩码与反掩码连续性校验及互转', () => {
    expect(formatIpv4(prefixToMaskV4(0))).toBe('0.0.0.0');
    expect(formatIpv4(prefixToMaskV4(24))).toBe('255.255.255.0');
    expect(formatIpv4(prefixToMaskV4(32))).toBe('255.255.255.255');
    expect(formatIpv4(prefixToWildcardV4(22))).toBe('0.0.3.255');

    expect(maskToPrefixV4('255.255.252.0')).toEqual({ prefix: 22, isWildcard: false });
    expect(maskToPrefixV4('0.0.3.255')).toEqual({ prefix: 22, isWildcard: true });
    expect(() => maskToPrefixV4('255.0.255.0')).toThrow();
  });

  it('正确区分 /31 在现代 RFC 3021 与传统教材口径下的差异', () => {
    const rfc = analyzeIpv4(parseIpv4('10.0.0.0'), 31, 'rfc');
    expect(rfc.usableHosts).toBe(2n);
    expect(rfc.firstUsable).toBe('10.0.0.0');
    expect(rfc.lastUsable).toBe('10.0.0.1');

    const classic = analyzeIpv4(parseIpv4('10.0.0.0'), 31, 'classic');
    expect(classic.usableHosts).toBe(0n);
    expect(classic.firstUsable).toBeNull();
    expect(classic.lastUsable).toBeNull();
  });

  it('正确处理 /0、/24、/32 边界', () => {
    const d0 = analyzeIpv4(parseIpv4('0.0.0.0'), 0, 'rfc');
    expect(d0.totalAddresses).toBe(4294967296n);
    expect(d0.usableHosts).toBe(4294967294n);

    const d24 = analyzeIpv4(parseIpv4('192.168.1.100'), 24, 'rfc');
    expect(d24.network).toBe('192.168.1.0');
    expect(d24.broadcast).toBe('192.168.1.255');
    expect(d24.firstUsable).toBe('192.168.1.1');
    expect(d24.lastUsable).toBe('192.168.1.254');
    expect(d24.hostOffset).toBe(100n);
    expect(d24.inputIpRole).toBe('usable');

    const d32 = analyzeIpv4(parseIpv4('8.8.8.8'), 32, 'classic');
    expect(d32.usableHosts).toBe(1n);
    expect(d32.firstUsable).toBe('8.8.8.8');
  });

  it('正确识别 RFC 特殊地址段与反向 DNS', () => {
    expect(classifyIpv4(parseIpv4('10.20.0.0'), 16).rfc).toBe('RFC 1918');
    expect(classifyIpv4(parseIpv4('100.64.0.0'), 10).rfc).toBe('RFC 6598');
    expect(classifyIpv4(parseIpv4('169.254.1.0'), 24).rfc).toBe('RFC 3927');
    expect(classifyIpv4(parseIpv4('203.0.113.0'), 24).id).toBe('test-net-3');
    expect(classifyIpv4(parseIpv4('8.8.8.0'), 24).routableOnInternet).toBe(true);

    expect(ipv4ToReverseDns(parseIpv4('192.168.1.5'), 32)).toBe('5.1.168.192.in-addr.arpa');
    expect(ipv4ToReverseDns(parseIpv4('192.168.1.0'), 24)).toBe('1.168.192.in-addr.arpa');
    expect(ipv4ToReverseDns(parseIpv4('10.20.0.0'), 16)).toBe('20.10.in-addr.arpa');
    expect(ipv4ToReverseDns(parseIpv4('10.0.0.0'), 8)).toBe('10.in-addr.arpa');
    expect(ipv4ToBinaryOctets(parseIpv4('192.168.1.1'))).toEqual([
      '11000000',
      '10101000',
      '00000001',
      '00000001',
    ]);
  });
});
