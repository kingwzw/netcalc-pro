import { describe, expect, it } from 'vitest';
import { formatCidrBlock } from '../governance';
import { createIpv4Block, parseIpv4 } from '../ipv4';
import { createIpv6Block, parseIpv6 } from '../ipv6';
import {
  buildTreeFromVlsm,
  createFixedSubnetSpace,
  createRootTree,
  flattenTreeLeaves,
  joinTreeNode,
  planVlsm,
  splitTreeNode,
  splitTreeNodeToPrefix,
} from '../subnetting';

describe('子网划分核心算法（定长 O(1) / VLSM / 子网树）', () => {
  it('IPv6 /32 -> /64（42.9 亿子网）O(1) 索引与 IP 反向定位精度', () => {
    const parent = createIpv6Block(parseIpv6('2001:db8::').value, 32);
    const space = createFixedSubnetSpace(parent, 64);

    expect(space.totalCount).toBe(4294967296n);
    expect(formatCidrBlock(space.getAt(0n))).toBe('2001:db8::/64');
    expect(formatCidrBlock(space.getAt(1000000n))).toBe('2001:db8:f:4240::/64');
    expect(formatCidrBlock(space.getAt(4294967295n))).toBe('2001:db8:ffff:ffff::/64');

    const hit = space.locateIp(parseIpv6('2001:db8:f:4240::abcd').value);
    expect(hit?.index).toBe(1000000n);
    expect(formatCidrBlock(hit!.block)).toBe('2001:db8:f:4240::/64');

    expect(space.locateIp(parseIpv6('2001:db9::1').value)).toBeNull();
  });

  it('VLSM 最大优先分配、增长预留与剩余碎片回收', () => {
    const parent = createIpv4Block(parseIpv4('192.168.0.0'), 24);
    const result = planVlsm(
      parent,
      [
        { id: '1', name: 'P2P链路', hostCount: 2, vlan: '300' },
        { id: '2', name: '研发部', hostCount: 100, vlan: '10' },
        { id: '3', name: '测试部', hostCount: 50, vlan: '20' },
      ],
      'rfc'
    );

    expect(result.hasOverflow).toBe(false);
    // 按块大小降序排列：100 -> /25, 50 -> /26, 2 -> /31
    expect(result.allocations.map((a) => formatCidrBlock(a.block!))).toEqual([
      '192.168.0.0/25',
      '192.168.0.128/26',
      '192.168.0.192/31',
    ]);
    // 总已分配 128 + 64 + 2 = 194，剩余 62
    expect(result.allocatedSpace).toBe(194n);
    expect(result.remainingSpace).toBe(62n);
  });

  it('VLSM 超出容量时标记 overflow 而不崩溃', () => {
    const parent = createIpv4Block(parseIpv4('10.0.0.0'), 26);
    const res = planVlsm(
      parent,
      [
        { id: '1', name: '大网段', hostCount: 100 },
        { id: '2', name: '小网段', hostCount: 10 },
      ],
      'rfc'
    );
    expect(res.hasOverflow).toBe(true);
    expect(res.allocations[0]!.overflow).toBe(true);
    expect(res.allocations[1]!.overflow).toBe(false);
  });

  it('子网树 Split / Join / 批量展开与 VLSM 一键转树不变量', () => {
    const parent = createIpv4Block(parseIpv4('10.0.0.0'), 24);
    let tree = createRootTree(parent, '主池');
    tree = splitTreeNode(tree, tree.id);
    let leaves = flattenTreeLeaves(tree);
    expect(leaves.map((l) => l.prefix)).toEqual([25, 25]);

    tree = splitTreeNodeToPrefix(tree, leaves[0]!.id, 27);
    leaves = flattenTreeLeaves(tree);
    expect(leaves.length).toBe(5); // 4 个 /27 + 1 个 /25

    tree = joinTreeNode(tree, tree.id);
    expect(flattenTreeLeaves(tree).length).toBe(1);

    const vlsm = planVlsm(
      parent,
      [
        { id: 'a', name: 'A', hostCount: 100 },
        { id: 'b', name: 'B', hostCount: 50 },
      ],
      'rfc'
    );
    const built = buildTreeFromVlsm(parent, vlsm.allocations);
    const builtLeaves = flattenTreeLeaves(built);
    expect(builtLeaves.map((l) => l.label)).toEqual(['A', 'B', '未分配空闲']);
  });
});
