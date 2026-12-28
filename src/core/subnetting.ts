/**
 * 子网划分核心引擎
 * 1. 定长等分 O(1) 虚拟访问器（支持 IPv6 /32 -> /64 几十亿子网瞬时计算）
 * 2. VLSM 变长需求最优分配（Largest-First 自然边界对齐、增长预留、碎片回收）
 * 3. 交互式子网二叉树（Split / Join / 批量展开 / VLSM 一键转树）
 */

import { excludeSubnets } from './governance';
import { IPV4_BITS, createIpv4Block } from './ipv4';
import { IPV6_BITS, createIpv6Block } from './ipv6';
import {
  bigIntPercent,
  bitLength,
  type CidrBlock,
  type FixedSubnetSpace,
  type HostCountMode,
  type SubnetTreeNode,
  type VlsmAllocation,
  type VlsmPlanResult,
  type VlsmRequirement,
} from './types';

function maxBits(version: 4 | 6): number {
  return version === 4 ? IPV4_BITS : IPV6_BITS;
}

function makeBlock(version: 4 | 6, network: bigint, prefix: number): CidrBlock {
  return version === 4 ? createIpv4Block(network, prefix) : createIpv6Block(network, prefix);
}

/** 1. 创建定长等分 O(1) 虚拟子网空间 */
export function createFixedSubnetSpace(parent: CidrBlock, targetPrefix: number): FixedSubnetSpace {
  const bits = maxBits(parent.version);
  if (!Number.isInteger(targetPrefix) || targetPrefix < parent.prefix || targetPrefix > bits) {
    throw new Error(
      `目标前缀 /${targetPrefix} 必须在父前缀 /${parent.prefix} 与 /${bits} 之间`
    );
  }

  const borrowedBits = targetPrefix - parent.prefix;
  const totalCount = 1n << BigInt(borrowedBits);
  const step = 1n << BigInt(bits - targetPrefix);

  const getAt = (index: bigint): CidrBlock => {
    if (index < 0n || index >= totalCount) {
      throw new Error(`子网索引 ${index.toString()} 越界（有效范围 0 ~ ${(totalCount - 1n).toString()}）`);
    }
    const network = parent.network + index * step;
    return makeBlock(parent.version, network, targetPrefix);
  };

  const locateIp = (ip: bigint): { index: bigint; block: CidrBlock } | null => {
    if (ip < parent.network || ip > parent.broadcast) {
      return null;
    }
    const index = (ip - parent.network) / step;
    return { index, block: getAt(index) };
  };

  const slice = (startIndex: bigint, count: number): Array<{ index: bigint; block: CidrBlock }> => {
    if (count <= 0 || startIndex >= totalCount) return [];
    const safeStart = startIndex < 0n ? 0n : startIndex;
    const maxEnd = safeStart + BigInt(count);
    const end = maxEnd > totalCount ? totalCount : maxEnd;
    const out: Array<{ index: bigint; block: CidrBlock }> = [];
    for (let idx = safeStart; idx < end; idx += 1n) {
      out.push({ index: idx, block: getAt(idx) });
    }
    return out;
  };

  return {
    parent,
    targetPrefix,
    borrowedBits,
    totalCount,
    step,
    getAt,
    locateIp,
    slice,
  };
}

/** 计算给定可用主机数所需的最小 IPv4 前缀 */
function requiredPrefixForIpv4(hosts: bigint, mode: HostCountMode): number {
  if (hosts <= 0n) return 32;
  if (hosts === 1n) return 32;
  if (hosts === 2n && mode === 'rfc') return 31;
  // 需要 hosts + 2 个地址（扣除网络与广播）
  const neededTotal = hosts + 2n;
  const hostBits = bitLength(neededTotal - 1n);
  return Math.max(0, 32 - hostBits);
}

/** 计算给定地址数所需的最小 IPv6 前缀 */
function requiredPrefixForIpv6(hosts: bigint): number {
  if (hosts <= 1n) return 128;
  const hostBits = bitLength(hosts - 1n);
  return Math.max(0, 128 - hostBits);
}

/** 计算单前缀的可用主机数 */
function usableHostsOfPrefix(version: 4 | 6, prefix: number, mode: HostCountMode): bigint {
  if (version === 4) {
    if (prefix === 32) return 1n;
    if (prefix === 31) return mode === 'rfc' ? 2n : 0n;
    return (1n << BigInt(32 - prefix)) - 2n;
  }
  return 1n << BigInt(128 - prefix);
}

/** 2. VLSM 变长需求最优分配（Largest-First 自然边界对齐） */
export function planVlsm(
  parent: CidrBlock,
  requirements: VlsmRequirement[],
  mode: HostCountMode = 'rfc'
): VlsmPlanResult {
  const bits = maxBits(parent.version);

  // 计算每条需求的目标前缀
  const enriched = requirements.map((req, originalIndex) => {
    const growth = Math.max(0, req.growthPercent ?? 0);
    let effectiveHosts = 0n;
    let assignedPrefix: number;

    if (parent.version === 6 && req.targetPrefix !== undefined) {
      assignedPrefix = Math.min(bits, Math.max(parent.prefix, Math.floor(req.targetPrefix)));
      effectiveHosts = 1n << BigInt(bits - assignedPrefix);
    } else {
      const baseHosts = Math.max(0, Math.floor(req.hostCount ?? 0));
      const grown = Math.ceil(baseHosts * (1 + growth / 100));
      effectiveHosts = BigInt(grown);
      assignedPrefix =
        parent.version === 4
          ? requiredPrefixForIpv4(effectiveHosts, mode)
          : requiredPrefixForIpv6(effectiveHosts);
    }

    return { req, originalIndex, effectiveHosts, assignedPrefix };
  });

  // 按块大小降序（prefix 升序）排列，同大小保持原始顺序
  enriched.sort((a, b) => {
    if (a.assignedPrefix !== b.assignedPrefix) {
      return a.assignedPrefix - b.assignedPrefix;
    }
    return a.originalIndex - b.originalIndex;
  });

  const allocations: VlsmAllocation[] = [];
  const usedBlocks: CidrBlock[] = [];
  let cursor = parent.network;
  let allocatedSpace = 0n;
  let hasOverflow = false;

  for (const item of enriched) {
    const blockSize = 1n << BigInt(bits - item.assignedPrefix);
    const totalAddresses = blockSize;
    const usableHosts = usableHostsOfPrefix(parent.version, item.assignedPrefix, mode);

    // 显式向上对齐到该块大小的自然 CIDR 边界
    const remainder = cursor % blockSize;
    if (remainder !== 0n) {
      cursor += blockSize - remainder;
    }

    const overflow = item.assignedPrefix < parent.prefix || cursor + blockSize - 1n > parent.broadcast;
    if (overflow) {
      hasOverflow = true;
      allocations.push({
        requirement: item.req,
        effectiveHosts: item.effectiveHosts,
        block: null,
        assignedPrefix: item.assignedPrefix,
        totalAddresses,
        usableHosts,
        efficiency:
          parent.version === 6 && item.req.targetPrefix !== undefined
            ? null
            : bigIntPercent(item.effectiveHosts, usableHosts),
        overflow: true,
      });
      continue;
    }

    const block = makeBlock(parent.version, cursor, item.assignedPrefix);
    usedBlocks.push(block);
    allocatedSpace += blockSize;
    cursor += blockSize;

    allocations.push({
      requirement: item.req,
      effectiveHosts: item.effectiveHosts,
      block,
      assignedPrefix: item.assignedPrefix,
      totalAddresses,
      usableHosts,
      efficiency:
        parent.version === 6 && item.req.targetPrefix !== undefined
          ? null
          : bigIntPercent(item.effectiveHosts, usableHosts),
      overflow: false,
    });
  }

  const remainingBlocks = excludeSubnets(parent.version, [parent], usedBlocks);
  const totalSpace = parent.broadcast - parent.network + 1n;
  const remainingSpace = totalSpace - allocatedSpace;

  return {
    parent,
    mode,
    allocations,
    remainingBlocks,
    totalSpace,
    allocatedSpace,
    remainingSpace,
    utilizationPercent: bigIntPercent(allocatedSpace, totalSpace),
    hasOverflow,
  };
}

// ======================= 3. 交互式子网二叉树 =======================

const NODE_COLORS = [
  '#06b6d4', // cyan
  '#10b981', // emerald
  '#6366f1', // indigo
  '#f59e0b', // amber
  '#ec4899', // pink
  '#8b5cf6', // violet
  '#14b8a6', // teal
  '#3b82f6', // blue
];

function makeNodeId(version: 4 | 6, network: bigint, prefix: number): string {
  return `v${version}_${network.toString(16)}_${prefix}`;
}

/** 创建子网树根节点 */
export function createRootTree(parent: CidrBlock, label = '主地址池'): SubnetTreeNode {
  return {
    id: makeNodeId(parent.version, parent.network, parent.prefix),
    version: parent.version,
    network: parent.network,
    prefix: parent.prefix,
    label,
    vlan: '',
    note: '',
    color: NODE_COLORS[0]!,
  };
}

/** 递归拆分指定叶子节点（一分为二，prefix + 1） */
export function splitTreeNode(root: SubnetTreeNode, nodeId: string): SubnetTreeNode {
  const bits = maxBits(root.version);
  if (root.id === nodeId) {
    if (root.children || root.prefix >= bits) return root;
    const childPrefix = root.prefix + 1;
    const halfSize = 1n << BigInt(bits - childPrefix);
    const leftNet = root.network;
    const rightNet = root.network + halfSize;
    const baseIdx = Math.abs(Number((leftNet >> BigInt(Math.max(0, bits - childPrefix))) % BigInt(NODE_COLORS.length)));

    return {
      ...root,
      children: [
        {
          id: makeNodeId(root.version, leftNet, childPrefix),
          version: root.version,
          network: leftNet,
          prefix: childPrefix,
          label: root.label && root.label !== '主地址池' ? `${root.label}-A` : '',
          vlan: root.vlan,
          note: '',
          color: NODE_COLORS[baseIdx % NODE_COLORS.length]!,
        },
        {
          id: makeNodeId(root.version, rightNet, childPrefix),
          version: root.version,
          network: rightNet,
          prefix: childPrefix,
          label: root.label && root.label !== '主地址池' ? `${root.label}-B` : '',
          vlan: '',
          note: '',
          color: NODE_COLORS[(baseIdx + 1) % NODE_COLORS.length]!,
        },
      ],
    };
  }

  if (!root.children) return root;
  const [left, right] = root.children;
  const nextLeft = splitTreeNode(left, nodeId);
  const nextRight = splitTreeNode(right, nodeId);
  if (nextLeft === left && nextRight === right) return root;
  return { ...root, children: [nextLeft, nextRight] };
}

/** 合并指定父节点的子树回叶子节点 */
export function joinTreeNode(root: SubnetTreeNode, nodeId: string): SubnetTreeNode {
  if (root.id === nodeId) {
    if (!root.children) return root;
    return {
      ...root,
      children: undefined,
    };
  }
  if (!root.children) return root;
  const [left, right] = root.children;
  // 若目标 id 是当前节点的任一直接子节点，则执行同级合并（还原当前父节点）
  if (left.id === nodeId || right.id === nodeId) {
    return {
      ...root,
      children: undefined,
    };
  }
  const nextLeft = joinTreeNode(left, nodeId);
  const nextRight = joinTreeNode(right, nodeId);
  if (nextLeft === left && nextRight === right) return root;
  return { ...root, children: [nextLeft, nextRight] };
}

/** 将目标节点递归拆分为指定前缀（附安全叶子数上限） */
export function splitTreeNodeToPrefix(
  root: SubnetTreeNode,
  nodeId: string,
  targetPrefix: number,
  maxLeaves = 256
): SubnetTreeNode {
  const expandSubtree = (node: SubnetTreeNode): SubnetTreeNode => {
    if (node.prefix >= targetPrefix) return node;
    const split = splitTreeNode(node, node.id);
    if (!split.children) return split;
    return {
      ...split,
      children: [expandSubtree(split.children[0]), expandSubtree(split.children[1])],
    };
  };

  const findAndExpand = (node: SubnetTreeNode): SubnetTreeNode => {
    if (node.id === nodeId) {
      if (targetPrefix <= node.prefix) return node;
      const diff = targetPrefix - node.prefix;
      if (diff > 10 || (1 << diff) > maxLeaves) {
        throw new Error(`单次展开最多支持 ${maxLeaves} 个子网（请减少借位深度）`);
      }
      return expandSubtree(node);
    }
    if (!node.children) return node;
    const [left, right] = node.children;
    const nextLeft = findAndExpand(left);
    const nextRight = findAndExpand(right);
    if (nextLeft === left && nextRight === right) return node;
    return { ...node, children: [nextLeft, nextRight] };
  };

  return findAndExpand(root);
}

/** 更新任意节点的元数据（名称、VLAN、备注、颜色） */
export function updateTreeNodeMeta(
  root: SubnetTreeNode,
  nodeId: string,
  patch: Partial<Pick<SubnetTreeNode, 'label' | 'vlan' | 'note' | 'color'>>
): SubnetTreeNode {
  if (root.id === nodeId) {
    return { ...root, ...patch };
  }
  if (!root.children) return root;
  const [left, right] = root.children;
  const nextLeft = updateTreeNodeMeta(left, nodeId, patch);
  const nextRight = updateTreeNodeMeta(right, nodeId, patch);
  if (nextLeft === left && nextRight === right) return root;
  return { ...root, children: [nextLeft, nextRight] };
}

/** 按地址升序扁平化所有叶子节点 */
export function flattenTreeLeaves(root: SubnetTreeNode): SubnetTreeNode[] {
  if (!root.children) return [root];
  return [...flattenTreeLeaves(root.children[0]), ...flattenTreeLeaves(root.children[1])];
}

/** 查询节点在树中的深度及是否可合并（用于 UI 显示 Join 按钮） */
export function getTreeLeafInfos(
  root: SubnetTreeNode
): Array<{ node: SubnetTreeNode; parentId: string | null; depth: number; siblingId: string | null }> {
  const out: Array<{
    node: SubnetTreeNode;
    parentId: string | null;
    depth: number;
    siblingId: string | null;
  }> = [];

  const walk = (
    node: SubnetTreeNode,
    parentId: string | null,
    depth: number,
    siblingId: string | null
  ) => {
    if (!node.children) {
      out.push({ node, parentId, depth, siblingId });
      return;
    }
    const [left, right] = node.children;
    walk(left, node.id, depth + 1, right.id);
    walk(right, node.id, depth + 1, left.id);
  };

  walk(root, null, 0, null);
  return out;
}

/** 从 VLSM 分配结果精确构建可继续 Split/Join 的子网二叉树 */
export function buildTreeFromVlsm(
  parent: CidrBlock,
  allocations: VlsmAllocation[]
): SubnetTreeNode {
  const validAllocs = allocations.filter((a) => !a.overflow && a.block !== null);
  const bits = maxBits(parent.version);

  const buildNode = (network: bigint, prefix: number): SubnetTreeNode => {
    const size = 1n << BigInt(bits - prefix);
    const end = network + size - 1n;

    // 精确匹配某条已分配子网
    const exact = validAllocs.find(
      (a) => a.block!.network === network && a.block!.prefix === prefix
    );
    if (exact) {
      const idx = validAllocs.indexOf(exact);
      return {
        id: makeNodeId(parent.version, network, prefix),
        version: parent.version,
        network,
        prefix,
        label: exact.requirement.name,
        vlan: exact.requirement.vlan ?? '',
        note: `VLSM 自动分配（需求 ${exact.effectiveHosts.toString()}）`,
        color: exact.requirement.color ?? NODE_COLORS[idx % NODE_COLORS.length]!,
      };
    }

    // 检查是否有已分配块落在此区间内
    const hasInner = validAllocs.some(
      (a) => a.block!.network >= network && a.block!.broadcast <= end
    );
    if (!hasInner || prefix >= bits) {
      return {
        id: makeNodeId(parent.version, network, prefix),
        version: parent.version,
        network,
        prefix,
        label: '未分配空闲',
        vlan: '',
        note: '',
        color: '#64748b',
      };
    }

    const childPrefix = prefix + 1;
    const half = 1n << BigInt(bits - childPrefix);
    return {
      id: makeNodeId(parent.version, network, prefix),
      version: parent.version,
      network,
      prefix,
      label: '',
      vlan: '',
      note: '',
      color: '#475569',
      children: [buildNode(network, childPrefix), buildNode(network + half, childPrefix)],
    };
  };

  return buildNode(parent.network, parent.prefix);
}
