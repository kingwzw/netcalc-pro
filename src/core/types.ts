/**
 * NetCalc Pro 核心引擎统一数据类型定义
 * 全部位运算与地址计算基于原生 BigInt，无外部 IP 依赖
 */

export type IpVersion = 4 | 6;

/**
 * 可用主机数计算口径
 * - rfc: 现代工程 RFC 标准（IPv4 /31 按 RFC 3021 计 2，IPv6 /127 按 RFC 6164 计 2）
 * - classic: 传统教材口径（IPv4 除 /32 外统一 2^h - 2）
 */
export type HostCountMode = 'rfc' | 'classic';

/** 基础 CIDR 网段结构 */
export interface CidrBlock {
  version: IpVersion;
  /** 原始输入 IP（可能带有主机位） */
  ip: bigint;
  /** 对齐后的网络地址 */
  network: bigint;
  /** 网段末地址（IPv4 中为广播地址） */
  broadcast: bigint;
  /** 前缀长度（IPv4: 0-32, IPv6: 0-128） */
  prefix: number;
}

/** RFC 特殊地址段分类信息 */
export interface SpecialRangeInfo {
  id: string;
  label: string;
  rfc: string;
  description: string;
  tone: 'info' | 'success' | 'warning' | 'purple' | 'neutral';
  routableOnInternet: boolean;
  /** IPv6 组播 Scope 等附加元数据 */
  extra?: string;
}

/** 输入 IP 在子网内扮演的角色 */
export type InputIpRole = 'network' | 'broadcast' | 'usable' | 'p2p' | 'host' | 'anycast';

/** 完整子网分析结果 */
export interface SubnetDetail {
  version: IpVersion;
  mode: HostCountMode;
  /** 原始输入 IP 字符串（IPv6 为规范压缩） */
  inputIp: string;
  /** 规范化 CIDR（网络地址/前缀） */
  cidr: string;
  /** 网络地址 */
  network: string;
  /** 末地址 / 广播地址 */
  broadcast: string;
  /** 首个可用地址（经典 /31 等情况为 null） */
  firstUsable: string | null;
  /** 最后一个可用地址 */
  lastUsable: string | null;
  /** 子网掩码（IPv4 点分十进制，IPv6 展开十六进制） */
  mask: string;
  /** 反掩码 / 通配符（主要用于 IPv4 ACL / OSPF） */
  wildcard: string;
  /** 前缀长度 */
  prefix: number;
  /** 主机位长度 */
  hostBits: number;
  /** 总地址数 */
  totalAddresses: bigint;
  /** 可用主机数 */
  usableHosts: bigint;
  /** 输入 IP 在网段内的角色 */
  inputIpRole: InputIpRole;
  /** 输入 IP 在网段内的角色中文说明 */
  inputIpRoleLabel: string;
  /** 输入 IP 相对网络地址的偏移量 */
  hostOffset: bigint;
  /** RFC 特殊地址分类 */
  special: SpecialRangeInfo;
  /** 反向 DNS（IPv4: in-addr.arpa；IPv6: 完整 ip6.arpa） */
  reverseDns: string;
  /** IPv6 子网委托反向域（按 4-bit nibble 对齐） */
  subnetReverseDns?: string;
  /** IPv6 全展开 39 字符形式 */
  expanded?: string;
  /** IPv6 原始输入的 zone id（如 eth0） */
  zone?: string;
  /** IPv6 /64 子网数量（当 prefix <= 64 时提供） */
  slash64Count?: bigint;
  /** 十六进制表示 */
  hex: string;
  /** 附加说明（如 RFC 3021 / Subnet-Router Anycast） */
  notes: string[];
  /** 原始 BigInt 块信息 */
  block: CidrBlock;
}

/** 万能智能输入解析结果 */
export interface SmartParseResult {
  kind: 'cidr' | 'ip-mask' | 'ip-wildcard' | 'range' | 'single-ip';
  version: IpVersion;
  primaryCidr: CidrBlock;
  /** 当输入为 IP 范围时包含拆分出的全部最优 CIDR */
  cidrs: CidrBlock[];
  raw: string;
  /** 可选提示（如单 IP 自动补主机前缀、剥离了 zone 等） */
  warning?: string;
  /** 格式化说明标签 */
  badgeLabel: string;
}

/** 定长等分 O(1) 虚拟访问器 */
export interface FixedSubnetSpace {
  parent: CidrBlock;
  targetPrefix: number;
  borrowedBits: number;
  totalCount: bigint;
  step: bigint;
  /** 按索引 O(1) 获取子网 */
  getAt: (index: bigint) => CidrBlock;
  /** 按 IP O(1) 反查所属子网与索引 */
  locateIp: (ip: bigint) => { index: bigint; block: CidrBlock } | null;
  /** 提取连续切片 */
  slice: (startIndex: bigint, count: number) => Array<{ index: bigint; block: CidrBlock }>;
}

/** VLSM 需求条目 */
export interface VlsmRequirement {
  id: string;
  name: string;
  /** IPv4 / 按主机数模式：所需可用主机数 */
  hostCount?: number;
  /** IPv6 场景：直接指定所需前缀长度（如 56、64） */
  targetPrefix?: number;
  /** 增长预留百分比（0-500） */
  growthPercent?: number;
  vlan?: string;
  color?: string;
}

/** VLSM 分配条目 */
export interface VlsmAllocation {
  requirement: VlsmRequirement;
  /** 计入增长预留后的实际需求主机数（IPv4） */
  effectiveHosts: bigint;
  block: CidrBlock | null;
  assignedPrefix: number;
  totalAddresses: bigint;
  usableHosts: bigint;
  /** 利用率（0-100），IPv6 按前缀指定时为 null */
  efficiency: number | null;
  overflow: boolean;
}

/** VLSM 规划结果 */
export interface VlsmPlanResult {
  parent: CidrBlock;
  mode: HostCountMode;
  allocations: VlsmAllocation[];
  /** 未分配剩余空闲块（最优 CIDR 列表） */
  remainingBlocks: CidrBlock[];
  totalSpace: bigint;
  allocatedSpace: bigint;
  remainingSpace: bigint;
  utilizationPercent: number;
  hasOverflow: boolean;
}

/** 交互式子网二叉树节点 */
export interface SubnetTreeNode {
  id: string;
  version: IpVersion;
  network: bigint;
  prefix: number;
  label: string;
  vlan: string;
  note: string;
  color: string;
  children?: [SubnetTreeNode, SubnetTreeNode];
}

/** 路由冲突检测项 */
export interface ConflictItem {
  id: string;
  type: 'duplicate' | 'contains' | 'overlap';
  left: { id: string; label?: string; block: CidrBlock };
  right: { id: string; label?: string; block: CidrBlock };
  description: string;
}

/** 超网聚合结果 */
export interface GovernanceSummaryResult {
  version: IpVersion;
  inputCount: number;
  /** 语义完全等价的最简汇总 CIDR 列表 */
  exactCidrs: CidrBlock[];
  /** 最小公共包围超网 */
  enclosingSupernet: CidrBlock;
  /** 输入集合合并去重后的总地址数 */
  exactAddressCount: bigint;
  /** 包围超网总地址数 */
  enclosingAddressCount: bigint;
  /** 包围超网额外多覆盖的地址数 */
  extraAddresses: bigint;
  /** 压缩比例（百分比，正值代表减少） */
  reductionPercent: number;
  /** 包围超网精准度（百分比） */
  enclosingPrecisionPercent: number;
}

/** 批量脏文本解析单行结果 */
export interface BatchParsedRow {
  ok: boolean;
  lineNumber: number;
  rawLine: string;
  label: string;
  cidr?: CidrBlock;
  /** 当该行包含 IP 范围时记录所有拆分出的 CIDR */
  allCidrs?: CidrBlock[];
  kind?: SmartParseResult['kind'];
  error?: string;
}

/** 通用导出子网条目 */
export interface ExportSubnetItem {
  cidr: string;
  version: IpVersion;
  network: string;
  broadcast: string;
  firstUsable: string | null;
  lastUsable: string | null;
  mask: string;
  wildcard: string;
  prefix: number;
  totalAddresses: bigint;
  usableHosts: bigint;
  label: string;
  vlan?: string;
  note?: string;
}

/** 支持的导出格式 */
export type ExportFormat =
  | 'csv'
  | 'json'
  | 'markdown'
  | 'plain'
  | 'cisco-ios'
  | 'huawei-vrp'
  | 'h3c-comware'
  | 'terraform-aws'
  | 'terraform-alicloud'
  | 'linux-iproute2'
  | 'linux-netplan'
  | 'linux-nftables';

/** 导出配置生成参数 */
export interface ExportOptions {
  startVlan: number;
  gatewayPosition: 'first' | 'last';
  aclNumber: number;
  vpcCidr: string;
  region: string;
  interfacePrefix: string;
  projectName: string;
}

/** 格式化 BigInt 整数（带千分位），可选大数幂次/科学计数简写 */
export function formatBigIntCount(n: bigint, compact = false): string {
  const isNeg = n < 0n;
  const abs = isNeg ? -n : n;
  const str = abs.toString();

  if (compact && str.length > 12) {
    // 检查是否为精确的 2^k
    if (abs > 0n && (abs & (abs - 1n)) === 0n) {
      const exp = abs.toString(2).length - 1;
      return `${isNeg ? '-' : ''}2^${exp} (≈ ${formatScientific(abs)})`;
    }
    return `${isNeg ? '-' : ''}≈ ${formatScientific(abs)}`;
  }

  const withCommas = str.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return isNeg ? `-${withCommas}` : withCommas;
}

function formatScientific(abs: bigint): string {
  const s = abs.toString();
  if (s.length <= 4) return s;
  const lead = s[0] ?? '0';
  const frac = s.slice(1, 3);
  return `${lead}.${frac}×10^${s.length - 1}`;
}

/** 计算两个 BigInt 的百分比（保留两位小数，不溢出） */
export function bigIntPercent(part: bigint, total: bigint): number {
  if (total <= 0n) return 0;
  if (part >= total) return 100;
  const scaled = (part * 10000n) / total;
  return Number(scaled) / 100;
}

/** 计算 BigInt 的整数二进制位宽（0n 返回 0） */
export function bitLength(n: bigint): number {
  if (n <= 0n) return 0;
  return n.toString(2).length;
}

/** 计算 BigInt 的尾部连续 0 位个数（用于贪心对齐计算） */
export function trailingZeroBits(n: bigint, maxBits: number): number {
  if (n === 0n) return maxBits;
  let count = 0;
  let v = n;
  while ((v & 1n) === 0n && count < maxBits) {
    v >>= 1n;
    count++;
  }
  return count;
}
