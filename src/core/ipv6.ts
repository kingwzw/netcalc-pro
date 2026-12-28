/**
 * IPv6 128-bit BigInt 核心计算引擎
 * 严格遵循 RFC 5952 压缩规范与 RFC 6164 /127 点对点标准
 */

import { formatIpv4, parseIpv4 } from './ipv4';
import type {
  CidrBlock,
  HostCountMode,
  InputIpRole,
  SpecialRangeInfo,
  SubnetDetail,
} from './types';

export const IPV6_BITS = 128;
export const IPV6_MAX = (1n << 128n) - 1n;

/** 校验 IPv6 前缀长度 */
export function assertIpv6Prefix(prefix: number): void {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > IPV6_BITS) {
    throw new Error(`无效的 IPv6 前缀长度 /${prefix}：必须在 0 到 128 之间`);
  }
}

/** 前缀长度转 128-bit 掩码 */
export function prefixToMaskV6(prefix: number): bigint {
  assertIpv6Prefix(prefix);
  if (prefix === 0) return 0n;
  return (IPV6_MAX << BigInt(IPV6_BITS - prefix)) & IPV6_MAX;
}

/** 前缀长度转 128-bit 反掩码 */
export function prefixToWildcardV6(prefix: number): bigint {
  return (~prefixToMaskV6(prefix)) & IPV6_MAX;
}

/** 解析 IPv6 文本（支持 :: 压缩、末尾内嵌 IPv4、%zone 剥离） */
export function parseIpv6(raw: string): { value: bigint; zone?: string } {
  let s = raw.trim();
  if (!s) {
    throw new Error('IPv6 地址不能为空');
  }

  // 剥离方括号 [2001:db8::1]
  if (s.startsWith('[') && s.endsWith(']')) {
    s = s.slice(1, -1);
  }

  // 剥离可选 zone id（如 fe80::1%eth0）
  let zone: string | undefined;
  const zoneIdx = s.indexOf('%');
  if (zoneIdx !== -1) {
    zone = s.slice(zoneIdx + 1);
    s = s.slice(0, zoneIdx);
    if (!zone) {
      throw new Error(`无效的 IPv6 Zone ID「${raw}」`);
    }
  }

  // 检测并转换末尾内嵌 IPv4（如 ::ffff:192.0.2.128）
  const lastColon = s.lastIndexOf(':');
  if (s.includes('.')) {
    if (lastColon === -1) {
      throw new Error(`无效的 IPv6 地址「${raw}」`);
    }
    const ipv4Tail = s.slice(lastColon + 1);
    const v4Val = parseIpv4(ipv4Tail);
    const high = ((v4Val >> 16n) & 0xffffn).toString(16);
    const low = (v4Val & 0xffffn).toString(16);
    s = `${s.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const doubleColonParts = s.split('::');
  if (doubleColonParts.length > 2) {
    throw new Error(`无效的 IPv6 地址「${raw}」：最多只允许出现一次 "::"`);
  }

  let groups: string[];
  if (doubleColonParts.length === 2) {
    const leftRaw = doubleColonParts[0] ?? '';
    const rightRaw = doubleColonParts[1] ?? '';
    const left = leftRaw === '' ? [] : leftRaw.split(':');
    const right = rightRaw === '' ? [] : rightRaw.split(':');
    const missing = 8 - left.length - right.length;
    if (missing < 1) {
      throw new Error(`无效的 IPv6 地址「${raw}」：组数超出或 "::" 无可压缩的零组`);
    }
    groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  } else {
    groups = s.split(':');
    if (groups.length !== 8) {
      throw new Error(`无效的 IPv6 地址「${raw}」：完整格式必须包含 8 组 16 位十六进制`);
    }
  }

  let value = 0n;
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) {
      throw new Error(`无效的 IPv6 分组「${g}」：每组必须是 1-4 位十六进制字符`);
    }
    value = (value << 16n) | BigInt(parseInt(g, 16));
  }

  return zone ? { value, zone } : { value };
}

/** 尝试解析 IPv6，失败返回 null */
export function tryParseIpv6(raw: string): { value: bigint; zone?: string } | null {
  try {
    return parseIpv6(raw);
  } catch {
    return null;
  }
}

/** 提取 8 组 16-bit 数值 */
export function ipv6ToHextets(value: bigint): number[] {
  const v = value & IPV6_MAX;
  const groups: number[] = new Array<number>(8);
  for (let i = 0; i < 8; i++) {
    const shift = BigInt((7 - i) * 16);
    groups[i] = Number((v >> shift) & 0xffffn);
  }
  return groups;
}

/** 全展开 39 字符小写格式 */
export function formatIpv6Expanded(value: bigint): string {
  return ipv6ToHextets(value)
    .map((h) => h.toString(16).padStart(4, '0'))
    .join(':');
}

/**
 * 严格遵循 RFC 5952 的规范压缩格式：
 * - 小写、去除每组前导零
 * - 仅压缩长度 >= 2 的最长连续 0 组
 * - 等长时压缩最左侧
 */
export function formatIpv6Compressed(value: bigint): string {
  const hextets = ipv6ToHextets(value);
  let bestStart = -1;
  let bestLen = 0;
  let curStart = -1;
  let curLen = 0;

  for (let i = 0; i < 8; i++) {
    if (hextets[i] === 0) {
      if (curStart === -1) {
        curStart = i;
        curLen = 1;
      } else {
        curLen++;
      }
      if (curLen > bestLen) {
        bestStart = curStart;
        bestLen = curLen;
      }
    } else {
      curStart = -1;
      curLen = 0;
    }
  }

  // RFC 5952 第 4.2.2 节：单个 16 位全零字段不得压缩为 "::"
  if (bestLen < 2) {
    return hextets.map((h) => h.toString(16)).join(':');
  }

  const left = hextets
    .slice(0, bestStart)
    .map((h) => h.toString(16))
    .join(':');
  const right = hextets
    .slice(bestStart + bestLen)
    .map((h) => h.toString(16))
    .join(':');

  return `${left}::${right}`;
}

/** 转为 IPv4-Mapped 点分混合形式（仅当处于 ::ffff:0:0/96 时使用） */
export function formatIpv6MappedIpv4(value: bigint): string | null {
  const v = value & IPV6_MAX;
  if ((v >> 32n) === 0xffffn) {
    return `::ffff:${formatIpv4(v & 0xffffffffn)}`;
  }
  return null;
}

/** 构建对齐的 IPv6 CIDR 块 */
export function createIpv6Block(ip: bigint, prefix: number): CidrBlock {
  assertIpv6Prefix(prefix);
  const normalizedIp = ip & IPV6_MAX;
  const mask = prefixToMaskV6(prefix);
  const wildcard = (~mask) & IPV6_MAX;
  const network = normalizedIp & mask;
  const broadcast = network | wildcard;
  return {
    version: 6,
    ip: normalizedIp,
    network,
    broadcast,
    prefix,
  };
}

/** 转为 8 组 16-bit 二进制串 */
export function ipv6ToBinaryGroups(value: bigint): string[] {
  return ipv6ToHextets(value).map((h) => h.toString(2).padStart(16, '0'));
}

/** 计算 ip6.arpa 反向解析域 */
export function ipv6ToReverseDns(
  value: bigint,
  prefix: number
): { fullArpa: string; subnetArpa: string } {
  const hex32 = (value & IPV6_MAX).toString(16).padStart(32, '0');
  const reversed = hex32.split('').reverse();
  const fullArpa = `${reversed.join('.')}.ip6.arpa`;

  const nibbles = Math.floor(prefix / 4);
  if (nibbles === 0) {
    return { fullArpa, subnetArpa: 'ip6.arpa' };
  }
  const subnetReversed = hex32.slice(0, nibbles).split('').reverse();
  return {
    fullArpa,
    subnetArpa: `${subnetReversed.join('.')}.ip6.arpa`,
  };
}

const MULTICAST_SCOPES: Record<number, string> = {
  0x1: 'Interface-Local（接口本地）',
  0x2: 'Link-Local（链路本地）',
  0x3: 'Realm-Local（域本地）',
  0x4: 'Admin-Local（管理本地）',
  0x5: 'Site-Local（站点本地）',
  0x8: 'Organization-Local（组织本地）',
  0xe: 'Global（全球范围）',
};

function matchV6Prefix(network: bigint, broadcast: bigint, baseStr: string, basePrefix: number): boolean {
  const base = createIpv6Block(parseIpv6(baseStr).value, basePrefix);
  return network >= base.network && broadcast <= base.broadcast;
}

/** 识别 IPv6 特殊前缀分类 */
export function classifyIpv6(network: bigint, prefix: number): SpecialRangeInfo {
  const block = createIpv6Block(network, prefix);
  const { network: net, broadcast: end } = block;

  if (prefix === 0) {
    return {
      id: 'v6-default',
      label: '全部 IPv6 地址空间 / 默认路由',
      rfc: 'RFC 4291',
      description: '覆盖整个 128 位 IPv6 地址空间（2^128 个地址）。',
      tone: 'info',
      routableOnInternet: true,
    };
  }
  if (matchV6Prefix(net, end, '::', 128)) {
    return {
      id: 'v6-unspecified',
      label: '未指定地址（Unspecified）',
      rfc: 'RFC 4291',
      description: '表示地址缺失或未分配，常用作启动阶段源地址。',
      tone: 'neutral',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, '::1', 128)) {
    return {
      id: 'v6-loopback',
      label: '本地环回（Loopback）',
      rfc: 'RFC 4291',
      description: '等同于 IPv4 的 127.0.0.1，仅用于本机通信。',
      tone: 'purple',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, '::ffff:0:0', 96)) {
    return {
      id: 'v6-ipv4-mapped',
      label: 'IPv4 映射地址（IPv4-Mapped）',
      rfc: 'RFC 4291',
      description: '双栈套接字中用于将 IPv4 地址表示为 IPv6 形式（::ffff:a.b.c.d）。',
      tone: 'warning',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, '64:ff9b::', 96)) {
    return {
      id: 'v6-nat64',
      label: 'NAT64 知名转换前缀',
      rfc: 'RFC 6052',
      description: '用于 IPv6-only 网络经由 NAT64 网关访问 IPv4 服务。',
      tone: 'warning',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, '100::', 64)) {
    return {
      id: 'v6-discard',
      label: '丢弃专用前缀（Discard-Only）',
      rfc: 'RFC 6666',
      description: '用于黑洞路由与流量丢弃标记。',
      tone: 'neutral',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, '2001:db8::', 32)) {
    return {
      id: 'v6-doc',
      label: '文档示例前缀（Documentation）',
      rfc: 'RFC 3849',
      description: '专用于技术文档、配置示例与教学场景，不可公网路由。',
      tone: 'purple',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, '2001:2::', 48)) {
    return {
      id: 'v6-benchmark',
      label: '基准性能测试前缀',
      rfc: 'RFC 5180',
      description: '保留用于网络设备基准测试。',
      tone: 'warning',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, '2001::', 32)) {
    return {
      id: 'v6-teredo',
      label: 'Teredo 隧道前缀',
      rfc: 'RFC 4380',
      description: '历史上用于穿越 NAT 的 IPv6 过渡隧道机制。',
      tone: 'warning',
      routableOnInternet: true,
    };
  }
  if (matchV6Prefix(net, end, '2002::', 16)) {
    return {
      id: 'v6-6to4',
      label: '6to4 过渡前缀',
      rfc: 'RFC 3056',
      description: '将 32 位公网 IPv4 地址直接嵌入第 17-48 位（2002:xxxx:xxxx::/48）。',
      tone: 'warning',
      routableOnInternet: true,
    };
  }
  if (matchV6Prefix(net, end, 'fc00::', 7)) {
    const isFd = matchV6Prefix(net, end, 'fd00::', 8);
    return {
      id: isFd ? 'v6-ula-fd' : 'v6-ula-fc',
      label: isFd ? '唯一本地地址（ULA · fd00::/8）' : '唯一本地地址（ULA · fc00::/7）',
      rfc: 'RFC 4193',
      description: isFd
        ? 'L=1 本地随机分配的私有 IPv6 前缀，推荐用于企业内网与容器网络。'
        : 'IPv6 私有地址空间，仅在站点内部可路由；其中 fc00::/8 暂未开放分配。',
      tone: 'success',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, 'fe80::', 10)) {
    return {
      id: 'v6-link-local',
      label: '链路本地地址（Link-Local）',
      rfc: 'RFC 4291',
      description: '仅在当前二层链路内有效，不可被路由器转发（常用于 NDP 与路由协议下一跳）。',
      tone: 'warning',
      routableOnInternet: false,
    };
  }
  if (matchV6Prefix(net, end, 'ff00::', 8)) {
    const secondByte = Number((net >> 112n) & 0xffn);
    const flags = (secondByte >> 4) & 0x0f;
    const scope = secondByte & 0x0f;
    const scopeLabel = MULTICAST_SCOPES[scope] ?? `保留 Scope (0x${scope.toString(16)})`;
    return {
      id: 'v6-multicast',
      label: '组播地址（Multicast）',
      rfc: 'RFC 4291 / RFC 7346',
      description: 'IPv6 已取消广播机制，全面采用组播（如 ff02::1 所有节点、ff02::2 所有路由器）。',
      tone: 'purple',
      routableOnInternet: scope === 0xe,
      extra: `Flags: 0x${flags.toString(16)} (${flags === 0 ? '永久/Well-known' : '临时/扩展'}) · Scope: ${scopeLabel}`,
    };
  }
  if (matchV6Prefix(net, end, '2000::', 3)) {
    return {
      id: 'v6-gua',
      label: '全球单播地址（GUA）',
      rfc: 'RFC 3587 / IANA',
      description: '由 RIR（APNIC/RIPE/ARIN 等）分配的全球公网可路由 IPv6 单播地址。',
      tone: 'info',
      routableOnInternet: true,
    };
  }

  return {
    id: 'v6-reserved',
    label: 'IANA 保留 / 未分配空间',
    rfc: 'IANA IPv6 Registry',
    description: '当前尚未作为公网全球单播地址开放分配的保留区间。',
    tone: 'neutral',
    routableOnInternet: false,
  };
}

/** 完整分析 IPv6 网段 */
export function analyzeIpv6(
  ip: bigint,
  prefix: number,
  mode: HostCountMode = 'rfc',
  zone?: string
): SubnetDetail {
  const block = createIpv6Block(ip, prefix);
  const mask = prefixToMaskV6(prefix);
  const wildcard = (~mask) & IPV6_MAX;
  const hostBits = IPV6_BITS - prefix;
  const totalAddresses = 1n << BigInt(hostBits);
  const notes: string[] = [];

  if (prefix === 128) {
    notes.push('/128 为单个 IPv6 主机地址，常用于 Loopback 接口或 BGP/OSPF 节点标识。');
  } else if (prefix === 127) {
    if (mode === 'rfc') {
      notes.push('依据 RFC 6164，/127 推荐用于路由器间点对点链路，两端地址均可使用。');
    } else {
      notes.push('IPv6 无广播地址；按 RFC 6164，/127 实际可配置 2 个点对点地址。');
    }
  } else {
    notes.push('IPv6 没有广播地址（已由组播替代）；全 0 接口 ID 保留用于 Subnet-Router Anycast（RFC 4291）。');
    if (prefix === 64) {
      notes.push('/64 为标准局域网子网长度，完整兼容 SLAAC 无状态地址自动配置。');
    }
    if (prefix < 64) {
      notes.push('此站点/聚合前缀可按标准边界等分为海量 /64 子网。');
    }
  }

  let inputIpRole: InputIpRole;
  let inputIpRoleLabel: string;
  if (prefix === 128) {
    inputIpRole = 'host';
    inputIpRoleLabel = '单主机地址';
  } else if (prefix === 127) {
    inputIpRole = 'p2p';
    inputIpRoleLabel = block.ip === block.network ? 'P2P 对端地址 A' : 'P2P 对端地址 B';
  } else if (block.ip === block.network) {
    inputIpRole = 'anycast';
    inputIpRoleLabel = '网络前缀 / 子网路由器任播';
  } else {
    inputIpRole = 'usable';
    inputIpRoleLabel = '单播接口地址';
  }

  const netStr = formatIpv6Compressed(block.network);
  const { fullArpa, subnetArpa } = ipv6ToReverseDns(block.network, prefix);
  const special = classifyIpv6(block.network, prefix);
  const mapped = formatIpv6MappedIpv4(block.ip);
  if (mapped) {
    notes.push(`IPv4 混合表示形式：${mapped}`);
  }

  return {
    version: 6,
    mode,
    inputIp: formatIpv6Compressed(block.ip),
    cidr: `${netStr}/${prefix}`,
    network: netStr,
    broadcast: formatIpv6Compressed(block.broadcast),
    firstUsable: netStr,
    lastUsable: formatIpv6Compressed(block.broadcast),
    mask: formatIpv6Expanded(mask),
    wildcard: formatIpv6Expanded(wildcard),
    prefix,
    hostBits,
    totalAddresses,
    usableHosts: totalAddresses,
    inputIpRole,
    inputIpRoleLabel,
    hostOffset: block.ip - block.network,
    special,
    reverseDns: fullArpa,
    subnetReverseDns: subnetArpa,
    expanded: formatIpv6Expanded(block.ip),
    zone,
    slash64Count: prefix <= 64 ? 1n << BigInt(64 - prefix) : undefined,
    hex: `0x${block.ip.toString(16).padStart(32, '0')}`,
    notes,
    block,
  };
}
