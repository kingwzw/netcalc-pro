import { describe, expect, it } from 'vitest';
import { formatCidrBlock } from '../governance';
import { parseBatchDirtyText, parseSmartInput } from '../smartParser';

describe('智能解析器与批量脏文本清洗', () => {
  it('自动识别 IPv4/IPv6 CIDR、掩码、反掩码、范围与单 IP', () => {
    const cidrV4 = parseSmartInput('10.10.1.5/22');
    expect(cidrV4.kind).toBe('cidr');
    expect(formatCidrBlock(cidrV4.primaryCidr)).toBe('10.10.0.0/22');

    const cidrV6 = parseSmartInput('2001:0db8:0000::1/48');
    expect(cidrV6.kind).toBe('cidr');
    expect(formatCidrBlock(cidrV6.primaryCidr)).toBe('2001:db8::/48');

    const withMask = parseSmartInput('192.168.10.1 255.255.252.0');
    expect(withMask.kind).toBe('ip-mask');
    expect(formatCidrBlock(withMask.primaryCidr)).toBe('192.168.8.0/22');

    const withWild = parseSmartInput('172.16.5.1 0.0.3.255');
    expect(withWild.kind).toBe('ip-wildcard');
    expect(formatCidrBlock(withWild.primaryCidr)).toBe('172.16.4.0/22');

    const range = parseSmartInput('10.0.0.0 - 10.0.0.3');
    expect(range.kind).toBe('range');
    expect(range.cidrs.map(formatCidrBlock)).toEqual(['10.0.0.0/30']);

    const single = parseSmartInput('8.8.8.8');
    expect(single.kind).toBe('single-ip');
    expect(single.primaryCidr.prefix).toBe(32);
  });

  it('批量清洗混合注释、错误行与多格式脏文本', () => {
    const text = `
# 纯注释行应跳过
// 双斜杠注释也应跳过
10.10.1.0/24  # 核心管理网
192.168.1.5 255.255.255.0   办公网 VLAN10
bad-invalid-line  无法解析行
2001:db8:abcd::1/64  IPv6 业务区
`;
    const rows = parseBatchDirtyText(text);
    expect(rows.length).toBe(4);
    expect(rows[0]!.ok).toBe(true);
    expect(rows[0]!.label).toContain('核心管理网');
    expect(rows[1]!.ok).toBe(true);
    expect(formatCidrBlock(rows[1]!.cidr!)).toBe('192.168.1.0/24');
    expect(rows[2]!.ok).toBe(false);
    expect(rows[2]!.lineNumber).toBe(6);
    expect(rows[3]!.ok).toBe(true);
    expect(formatCidrBlock(rows[3]!.cidr!)).toBe('2001:db8:abcd::/64');
  });
});
