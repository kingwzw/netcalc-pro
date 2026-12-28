/**
 * 高级路由与地址治理引擎
 * 涵盖：IP 范围转最少 CIDR、超网聚合、冲突/重叠/包含检测、地址池排除/差集
 */

import { IPV4_BITS, IPV4_MAX, createIpv4Block, formatIpv4 } from './ipv4';
import { IPV6_BITS, IPV6_MAX, createIpv6Block, formatIpv6Compressed } from './ipv6';
import {
  bigIntPercent,
  bitLength,
  trailingZeroBits,
  type CidrBlock,
  type ConflictItem,
  type GovernanceSummaryResult,
  type IpVersion,
} from './types';

interface ClosedRange {
  start: bigint;
  end: bigint;
}

function getBits(version: IpVersion): number {
  return version === 4 ? IPV4_BITS : IPV6_BITS;
}

function getMax(version: IpVersion): bigint {
  return version === 4 ? IPV4_MAX : IPV6_MAX;
}

function makeBlock(version: IpVersion, network: bigint, prefix: number): CidrBlock {
  return version === 4 ? createIpv4Block(network, prefix) : createIpv6Block(network, prefix);
}

/** 将 CidrBlock 格式化为标准字符串 */
export function formatCidrBlock(block: CidrBlock): string {
  const net = block.version === 4 ? formatIpv4(block.network) : formatIpv6Compressed(block.network);
  return `${net}/${block.prefix}`;
}

/** 格式化单个 IP */
export function formatIp(version: IpVersion, value: bigint): string {
  return version === 4 ? formatIpv4(value) : formatIpv6Compressed(value);
}

/**
 * 将任意闭区间 [start, end] 分解为最少数量的标准 CIDR 块
 * 贪心策略：每一步取当前起始地址对齐的最大块且不超过 end
 */
export function rangeToCidrs(version: IpVersion, start: bigint, end: bigint): CidrBlock[] {
  const bits = getBits(version);
  const max = getMax(version);

  if (start < 0n || end > max) {
    throw new Error(`地址超出 IPv${version} 合法范围`);
  }
  if (start > end) {
    throw new Error('起始 IP 地址不能大于结束 IP 地址');
  }

  const result: CidrBlock[] = [];
  let cur = start;

  while (cur <= end) {
    const tz = trailingZeroBits(cur, bits);
    const remaining = end - cur + 1n;
    // remaining 至少为 1n，最大允许 2^maxSpan <= remaining，即 bitLength - 1
    const maxSpan = bitLength(remaining) - 1;
    const k = Math.min(tz, maxSpan);
    const prefix = bits - k;
    const blockSize = 1n << BigInt(k);

    result.push(makeBlock(version, cur, prefix));

    // 防止在最大地址（2^bits - 1）处发生无意义越界，直接判断是否到达 end
    if (cur + blockSize - 1n >= end) {
      break;
    }
    cur += blockSize;
  }

  return result;
}

/** 合并重叠或相邻的闭区间 */
function mergeRanges(ranges: ClosedRange[]): ClosedRange[] {
  if (ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => {
    if (a.start !== b.start) return a.start < b.start ? -1 : 1;
    if (a.end !== b.end) return a.end < b.end ? -1 : 1;
    return 0;
  });

  const merged: ClosedRange[] = [];
  const first = sorted[0]!;
  let curStart = first.start;
  let curEnd = first.end;

  for (let i = 1; i < sorted.length; i++) {
    const r = sorted[i]!;
    if (r.start <= curEnd + 1n) {
      if (r.end > curEnd) curEnd = r.end;
    } else {
      merged.push({ start: curStart, end: curEnd });
      curStart = r.start;
      curEnd = r.end;
    }
  }
  merged.push({ start: curStart, end: curEnd });
  return merged;
}

/** 计算两个地址的最长公共前缀长度 */
function longestCommonPrefix(version: IpVersion, a: bigint, b: bigint): number {
  const bits = getBits(version);
  const diff = a ^ b;
  if (diff === 0n) return bits;
  return bits - bitLength(diff);
}

/**
 * 超网聚合：
 * 1. exactCidrs: 与输入地址集合严格等价的最简汇总 CIDR 列表
 * 2. enclosingSupernet: 最小公共包围超网（可能包含额外未输入地址）
 */
export function summarizeCidrs(
  version: IpVersion,
  blocks: CidrBlock[]
): GovernanceSummaryResult {
  if (blocks.length === 0) {
    throw new Error('请至少提供一个有效的网段用于汇总');
  }
  for (const b of blocks) {
    if (b.version !== version) {
      throw new Error('超网聚合不支持混用 IPv4 与 IPv6，请分组处理');
    }
  }

  const merged = mergeRanges(blocks.map((b) => ({ start: b.network, end: b.broadcast })));
  const exactCidrs: CidrBlock[] = [];
  let exactAddressCount = 0n;

  for (const r of merged) {
    exactAddressCount += r.end - r.start + 1n;
    exactCidrs.push(...rangeToCidrs(version, r.start, r.end));
  }

  const globalStart = merged[0]!.start;
  const globalEnd = merged[merged.length - 1]!.end;
  const lcp = longestCommonPrefix(version, globalStart, globalEnd);
  const enclosingSupernet = makeBlock(version, globalStart, lcp);
  const enclosingAddressCount = enclosingSupernet.broadcast - enclosingSupernet.network + 1n;
  const extraAddresses = enclosingAddressCount - exactAddressCount;

  const reductionPercent =
    blocks.length > 0
      ? Number((((blocks.length - exactCidrs.length) / blocks.length) * 100).toFixed(1))
      : 0;

  return {
    version,
    inputCount: blocks.length,
    exactCidrs,
    enclosingSupernet,
    exactAddressCount,
    enclosingAddressCount,
    extraAddresses,
    reductionPercent,
    enclosingPrecisionPercent: bigIntPercent(exactAddressCount, enclosingAddressCount),
  };
}

/**
 * 网段冲突 / 包含 / 重复检测
 * 时间复杂度 O(n log n + k)，k 为冲突对数
 */
export function detectConflicts(
  version: IpVersion,
  items: Array<{ id: string; label?: string; block: CidrBlock }>
): ConflictItem[] {
  const filtered = items.filter((item) => item.block.version === version);
  const sorted = [...filtered].sort((a, b) => {
    if (a.block.network !== b.block.network) {
      return a.block.network < b.block.network ? -1 : 1;
    }
    // 同起点时，大网段（broadcast 更大）排在前面
    if (a.block.broadcast !== b.block.broadcast) {
      return a.block.broadcast > b.block.broadcast ? -1 : 1;
    }
    return a.id.localeCompare(b.id);
  });

  const conflicts: ConflictItem[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i]!;
    for (let j = i + 1; j < sorted.length; j++) {
      const b = sorted[j]!;
      // 由于已按 network 升序排列，一旦 b.network > a.broadcast，后续必无交集
      if (b.block.network > a.block.broadcast) {
        break;
      }

      const aStr = formatCidrBlock(a.block);
      const bStr = formatCidrBlock(b.block);

      if (a.block.network === b.block.network && a.block.broadcast === b.block.broadcast) {
        conflicts.push({
          id: `${a.id}__${b.id}`,
          type: 'duplicate',
          left: a,
          right: b,
          description: `完全重复网段：${aStr} 与 ${bStr} 覆盖完全相同的地址范围`,
        });
      } else if (a.block.network <= b.block.network && a.block.broadcast >= b.block.broadcast) {
        conflicts.push({
          id: `${a.id}__${b.id}`,
          type: 'contains',
          left: a,
          right: b,
          description: `包含关系：父网段 ${aStr} 完全包含了子网段 ${bStr}`,
        });
      } else {
        conflicts.push({
          id: `${a.id}__${b.id}`,
          type: 'overlap',
          left: a,
          right: b,
          description: `边界重叠：${aStr} 与 ${bStr} 存在部分地址重叠`,
        });
      }
    }
  }

  return conflicts;
}

/**
 * 地址池排除 / 差集运算：pools \ exclusions
 * 返回剩余空间的最优 CIDR 列表
 */
export function excludeSubnets(
  version: IpVersion,
  pools: CidrBlock[],
  exclusions: CidrBlock[]
): CidrBlock[] {
  const poolRanges = mergeRanges(
    pools.filter((p) => p.version === version).map((p) => ({ start: p.network, end: p.broadcast }))
  );
  if (poolRanges.length === 0) return [];

  const exclRanges = mergeRanges(
    exclusions
      .filter((e) => e.version === version)
      .map((e) => ({ start: e.network, end: e.broadcast }))
  );

  if (exclRanges.length === 0) {
    return poolRanges.flatMap((r) => rangeToCidrs(version, r.start, r.end));
  }

  const remaining: ClosedRange[] = [];
  let eIdx = 0;

  for (const pool of poolRanges) {
    let curStart = pool.start;

    while (eIdx < exclRanges.length && exclRanges[eIdx]!.end < curStart) {
      eIdx++;
    }

    let k = eIdx;
    while (k < exclRanges.length && exclRanges[k]!.start <= pool.end) {
      const ex = exclRanges[k]!;
      if (ex.start > curStart) {
        remaining.push({ start: curStart, end: ex.start - 1n });
      }
      if (ex.end >= pool.end) {
        curStart = pool.end + 1n;
        break;
      }
      curStart = ex.end + 1n;
      k++;
    }

    if (curStart <= pool.end) {
      remaining.push({ start: curStart, end: pool.end });
    }
  }

  return remaining.flatMap((r) => rangeToCidrs(version, r.start, r.end));
}
