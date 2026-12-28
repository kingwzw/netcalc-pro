import { describe, expect, it } from 'vitest';
import {
  detectConflicts,
  excludeSubnets,
  formatCidrBlock,
  rangeToCidrs,
  summarizeCidrs,
} from '../governance';
import { createIpv4Block, parseIpv4 } from '../ipv4';
import { parseIpv6 } from '../ipv6';

describe('路由与地址治理引擎', () => {
  it('IP 范围转最少 CIDR（IPv4 & IPv6）', () => {
    const v4 = rangeToCidrs(4, parseIpv4('10.0.0.1'), parseIpv4('10.0.0.6'));
    expect(v4.map(formatCidrBlock)).toEqual([
      '10.0.0.1/32',
      '10.0.0.2/31',
      '10.0.0.4/31',
      '10.0.0.6/32',
    ]);

    const v6 = rangeToCidrs(6, parseIpv6('2001:db8::').value, parseIpv6('2001:db8::3').value);
    expect(v6.map(formatCidrBlock)).toEqual(['2001:db8::/126']);
  });

  it('超网聚合保证语义严格等价且输出最小包围超网', () => {
    const blocks = [
      createIpv4Block(parseIpv4('10.20.0.0'), 24),
      createIpv4Block(parseIpv4('10.20.1.0'), 24),
      createIpv4Block(parseIpv4('10.20.2.0'), 24),
      createIpv4Block(parseIpv4('10.20.3.0'), 24),
      createIpv4Block(parseIpv4('10.20.4.0'), 24),
    ];
    const sum = summarizeCidrs(4, blocks);
    expect(sum.exactCidrs.map(formatCidrBlock)).toEqual(['10.20.0.0/22', '10.20.4.0/24']);
    expect(sum.exactAddressCount).toBe(1280n);
    expect(formatCidrBlock(sum.enclosingSupernet)).toBe('10.20.0.0/21');
    expect(sum.extraAddresses).toBe(768n);
  });

  it('精确检测重复、父子包含与边界重叠冲突', () => {
    const items = [
      { id: '1', block: createIpv4Block(parseIpv4('10.0.0.0'), 22) },
      { id: '2', block: createIpv4Block(parseIpv4('10.0.1.0'), 24) },
      { id: '3', block: createIpv4Block(parseIpv4('10.0.1.0'), 24) },
    ];
    const conflicts = detectConflicts(4, items);
    const types = conflicts.map((c) => c.type).sort();
    expect(types).toEqual(['contains', 'contains', 'duplicate']);
  });

  it('地址池差集排除运算', () => {
    const pools = [createIpv4Block(parseIpv4('192.168.0.0'), 24)];
    const exclusions = [createIpv4Block(parseIpv4('192.168.0.0'), 25)];
    const remaining = excludeSubnets(4, pools, exclusions);
    expect(remaining.map(formatCidrBlock)).toEqual(['192.168.0.128/25']);

    const empty = excludeSubnets(4, pools, pools);
    expect(empty).toEqual([]);
  });
});
