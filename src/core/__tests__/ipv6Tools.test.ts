import { describe, expect, it } from 'vitest';
import {
  EXPORT_FORMAT_LIST,
  createExportItemFromCidrStr,
  exportSubnets,
} from '../exporters';
import { convertIpv4Ipv6, eui64ToMac, generateUlaPrefix, macToEui64 } from '../ipv6Tools';

describe('IPv6 专项工具与 12 种格式导出器', () => {
  it('MAC <-> EUI-64 双向往返一致', () => {
    const eui = macToEui64('00:1A:2B:3C:4D:5E', 'fe80::/64');
    expect(eui.compressedIpv6).toBe('fe80::21a:2bff:fe3c:4d5e');

    const back = eui64ToMac(eui.compressedIpv6);
    expect(back.macColon).toBe('00:1a:2b:3c:4d:5e');
    expect(back.macCisco).toBe('001a.2b3c.4d5e');
  });

  it('RFC 4193 ULA 前缀生成格式合法', () => {
    const ula = generateUlaPrefix();
    expect(ula.prefix48).toMatch(/^fd[0-9a-f]{2}(:[0-9a-f]{0,4}){1,2}::\/48$|^fd[0-9a-f]{2}:[0-9a-f]{1,4}:[0-9a-f]{1,4}::\/48$/);
    expect(ula.sampleSubnets64.length).toBe(4);
  });

  it('IPv4-Mapped / NAT64 (/96 & /64) / 6to4 双向往返', () => {
    const r96 = convertIpv4Ipv6('192.0.2.33', '64:ff9b::/96');
    expect(r96.ipv4Mapped).toBe('::ffff:192.0.2.33');
    expect(r96.nat64).toBe('64:ff9b::c000:221');
    expect(r96.sixToFourPrefix).toBe('2002:c000:221::/48');

    const backNat = convertIpv4Ipv6(r96.nat64, '64:ff9b::/96');
    expect(backNat.ipv4).toBe('192.0.2.33');
    expect(backNat.detectedType).toBe('NAT64');

    const r64 = convertIpv4Ipv6('192.0.2.33', '2001:db8:122:344::/64');
    const back64 = convertIpv4Ipv6(r64.nat64, '2001:db8:122:344::/64');
    expect(back64.ipv4).toBe('192.0.2.33');

    const back6to4 = convertIpv4Ipv6(r96.sixToFourAddress);
    expect(back6to4.ipv4).toBe('192.0.2.33');
    expect(back6to4.detectedType).toBe('6to4');
  });

  it('全部 12 种导出格式均可正常输出且包含关键结构', () => {
    const items = [
      createExportItemFromCidrStr('10.10.1.0/24', 'rfc', '办公网'),
      createExportItemFromCidrStr('2001:db8:1::/64', 'rfc', 'IPv6业务网'),
    ];

    expect(EXPORT_FORMAT_LIST.length).toBe(12);
    for (const meta of EXPORT_FORMAT_LIST) {
      const out = exportSubnets(items, meta.id);
      expect(out.length).toBeGreaterThan(10);
    }

    expect(exportSubnets(items, 'csv').startsWith('\uFEFF')).toBe(true);
    expect(exportSubnets(items, 'cisco-ios')).toContain('interface Vlan');
    expect(exportSubnets(items, 'huawei-vrp')).toContain('interface Vlanif');
    expect(exportSubnets(items, 'h3c-comware')).toContain('interface Vlan-interface');
    expect(exportSubnets(items, 'terraform-aws')).toContain('aws_subnet');
    expect(exportSubnets(items, 'terraform-alicloud')).toContain('alicloud_vswitch');
    expect(exportSubnets(items, 'linux-netplan')).toContain('network:');
    expect(exportSubnets(items, 'linux-nftables')).toContain('table inet filter');
  });
});
