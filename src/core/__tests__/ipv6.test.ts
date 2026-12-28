import { describe, expect, it } from 'vitest';
import {
  analyzeIpv6,
  classifyIpv6,
  formatIpv6Compressed,
  formatIpv6Expanded,
  ipv6ToReverseDns,
  parseIpv6,
} from '../ipv6';

describe('IPv6 128-bit 核心引擎（含 RFC 5952）', () => {
  it('严格符合 RFC 5952 全部经典压缩规则', () => {
    // 单个 0 组不得压缩
    expect(formatIpv6Compressed(parseIpv6('2001:0db8:0000:0001:0001:0001:0001:0001').value)).toBe(
      '2001:db8:0:1:1:1:1:1'
    );
    // 最长零段优先压缩
    expect(formatIpv6Compressed(parseIpv6('2001:0:0:1:0:0:0:1').value)).toBe(
      '2001:0:0:1::1'
    );
    // 等长连续零段优先压缩最左侧
    expect(formatIpv6Compressed(parseIpv6('2001:db8:0:0:1:0:0:1').value)).toBe(
      '2001:db8::1:0:0:1'
    );
    // 全零与环回
    expect(formatIpv6Compressed(parseIpv6('0:0:0:0:0:0:0:0').value)).toBe('::');
    expect(formatIpv6Compressed(parseIpv6('0:0:0:0:0:0:0:1').value)).toBe('::1');
    // 全展开 39 字符
    expect(formatIpv6Expanded(parseIpv6('2001:db8::1').value)).toBe(
      '2001:0db8:0000:0000:0000:0000:0000:0001'
    );
  });

  it('支持内嵌 IPv4 与 Zone ID 剥离', () => {
    const mapped = parseIpv6('::ffff:192.0.2.128');
    expect(formatIpv6Expanded(mapped.value)).toBe(
      '0000:0000:0000:0000:0000:ffff:c000:0280'
    );
    const linkLocal = parseIpv6('fe80::1%eth0');
    expect(linkLocal.zone).toBe('eth0');
    expect(formatIpv6Compressed(linkLocal.value)).toBe('fe80::1');
  });

  it('拒绝非法 IPv6 语法', () => {
    expect(() => parseIpv6('2001::db8::1')).toThrow();
    expect(() => parseIpv6('2001:db8:zzzz::1')).toThrow();
    expect(() => parseIpv6('1:2:3:4:5:6:7')).toThrow();
  });

  it('正确计算 /127 (RFC 6164)、/128、/64 与 /0 边界', () => {
    const p127 = analyzeIpv6(parseIpv6('2001:db8::0').value, 127, 'rfc');
    expect(p127.usableHosts).toBe(2n);
    expect(p127.firstUsable).toBe('2001:db8::');
    expect(p127.lastUsable).toBe('2001:db8::1');

    const p128 = analyzeIpv6(parseIpv6('::1').value, 128, 'rfc');
    expect(p128.usableHosts).toBe(1n);

    const p48 = analyzeIpv6(parseIpv6('2001:db8:cafe::').value, 48, 'rfc');
    expect(p48.slash64Count).toBe(65536n);

    const p0 = analyzeIpv6(0n, 0, 'rfc');
    expect(p0.totalAddresses).toBe(1n << 128n);
  });

  it('正确识别特殊前缀与 ip6.arpa 反向域', () => {
    expect(classifyIpv6(parseIpv6('2001:db8::').value, 32).id).toBe('v6-doc');
    expect(classifyIpv6(parseIpv6('fd12:3456:789a::').value, 48).id).toBe('v6-ula-fd');
    expect(classifyIpv6(parseIpv6('fe80::').value, 64).id).toBe('v6-link-local');
    expect(classifyIpv6(parseIpv6('64:ff9b::').value, 96).id).toBe('v6-nat64');
    const mc = classifyIpv6(parseIpv6('ff02::1').value, 128);
    expect(mc.id).toBe('v6-multicast');
    expect(mc.extra).toContain('Link-Local');

    const rdns = ipv6ToReverseDns(parseIpv6('2001:db8::').value, 32);
    expect(rdns.subnetArpa).toBe('8.b.d.0.1.0.0.2.ip6.arpa');
    expect(rdns.fullArpa.endsWith('.8.b.d.0.1.0.0.2.ip6.arpa')).toBe(true);
  });
});
