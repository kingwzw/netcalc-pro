/**
 * IPv4 32-bit BigInt 核心计算引擎
 * 零第三方依赖，严格校验八进制前导零与连续掩码
 */

import type {
  CidrBlock,
  HostCountMode,
  InputIpRole,
  SpecialRangeInfo,
  SubnetDetail,
} from './types';

export const IPV4_BITS = 32;
export const IPV4_MAX = 0xffffffffn;

/** 严格解析 IPv4 地址（拒绝前导零如 010，防止八进制歧义） */
export function parseIpv4(raw: string): bigint {
  const s = raw.trim();
  const parts = s.split('.');
  if (parts.length !== 4) {
    throw new Error(`无效的 IPv4 地址「${raw}」：必须是 4 段点分十进制`);
  }

  let result = 0n;
  for (let i = 0; i < 4; i++) {
    const part = parts[i];
    if (part === undefined || !/^\d+$/.test(part)) {
      throw new Error(`无效的 IPv4 段「${part ?? ''}」：只允许 0-255 的十进制数字`);
    }
    if (part.length > 1 && part.startsWith('0')) {
      throw new Error(`无效的 IPv4 段「${part}」：不允许前导零（避免八进制歧义）`);
    }
    const num = Number(part);
    if (num < 0 || num > 255) {
      throw new Error(`无效的 IPv4 段「${part}」：取值范围必须是 0-255`);
    }
    result = (result << 8n) | BigInt(num);
  }
  return result;
}

/** 尝试解析 IPv4 地址，失败返回 null */
export function tryParseIpv4(raw: string): bigint | null {
  try {
    return parseIpv4(raw);
  } catch {
    return null;
  }
}

/** 将 32-bit BigInt 格式化为点分十进制 IPv4 */
export function formatIpv4(value: bigint): string {
  const v = value & IPV4_MAX;
  const o1 = (v >> 24n) & 0xffn;
  const o2 = (v >> 16n) & 0xffn;
  const o3 = (v >> 8n) & 0xffn;
  const o4 = v & 0xffn;
  return `${o1}.${o2}.${o3}.${o4}`;
}

/** 校验 IPv4 前缀长度 */
export function assertIpv4Prefix(prefix: number): void {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > IPV4_BITS) {
    throw new Error(`无效的 IPv4 前缀长度 /${prefix}：必须在 0 到 32 之间`);
  }
}

/** 前缀长度转 32-bit 子网掩码 */
export function prefixToMaskV4(prefix: number): bigint {
  assertIpv4Prefix(prefix);
  if (prefix === 0) return 0n;
  return (IPV4_MAX << BigInt(IPV4_BITS - prefix)) & IPV4_MAX;
}

/** 前缀长度转 32-bit 反掩码（通配符掩码） */
export function prefixToWildcardV4(prefix: number): bigint {
  return (~prefixToMaskV4(prefix)) & IPV4_MAX;
}

/**
 * 将点分十进制掩码或反掩码（wildcard）转换为前缀长度
 * 严格校验连续 1/0 比特位，拒绝非连续掩码
 */
export function maskToPrefixV4(maskStr: string): { prefix: number; isWildcard: boolean } {
  const val = parseIpv4(maskStr);
  const bin = val.toString(2).padStart(32, '0');

  if (/^1*0*$/.test(bin)) {
    const idx = bin.indexOf('0');
    return { prefix: idx === -1 ? 32 : idx, isWildcard: false };
  }

  if (/^0*1*$/.test(bin)) {
    const idx = bin.indexOf('1');
    const hostBits = idx === -1 ? 0 : 32 - idx;
    return { prefix: 32 - hostBits, isWildcard: true };
  }

  throw new Error(`非连续的 IPv4 掩码或反掩码「${maskStr}」（二进制：${bin}）`);
}

/** 构建对齐的 IPv4 CIDR 块 */
export function createIpv4Block(ip: bigint, prefix: number): CidrBlock {
  assertIpv4Prefix(prefix);
  const normalizedIp = ip & IPV4_MAX;
  const mask = prefixToMaskV4(prefix);
  const wildcard = (~mask) & IPV4_MAX;
  const network = normalizedIp & mask;
  const broadcast = network | wildcard;
  return {
    version: 4,
    ip: normalizedIp,
    network,
    broadcast,
    prefix,
  };
}

/** 转为 4 组 8-bit 二进制字符串 */
export function ipv4ToBinaryOctets(value: bigint): string[] {
  const v = value & IPV4_MAX;
  return [
    ((v >> 24n) & 0xffn).toString(2).padStart(8, '0'),
    ((v >> 16n) & 0xffn).toString(2).padStart(8, '0'),
    ((v >> 8n) & 0xffn).toString(2).padStart(8, '0'),
    (v & 0xffn).toString(2).padStart(8, '0'),
  ];
}

/** 转为十六进制表示 */
export function ipv4ToHex(value: bigint): string {
  return `0x${(value & IPV4_MAX).toString(16).padStart(8, '0')}`;
}

/** 计算 in-addr.arpa 反向 DNS 区域（按字节边界对齐） */
export function ipv4ToReverseDns(network: bigint, prefix: number): string {
  const v = network & IPV4_MAX;
  const octets = [
    Number((v >> 24n) & 0xffn),
    Number((v >> 16n) & 0xffn),
    Number((v >> 8n) & 0xffn),
    Number(v & 0xffn),
  ];
  if (prefix === 32) {
    return `${octets[3]}.${octets[2]}.${octets[1]}.${octets[0]}.in-addr.arpa`;
  }
  if (prefix >= 24) {
    return `${octets[2]}.${octets[1]}.${octets[0]}.in-addr.arpa`;
  }
  if (prefix >= 16) {
    return `${octets[1]}.${octets[0]}.in-addr.arpa`;
  }
  if (prefix >= 8) {
    return `${octets[0]}.in-addr.arpa`;
  }
  return 'in-addr.arpa';
}

interface V4SpecialRule {
  id: string;
  start: string;
  endPrefix: number;
  label: string;
  rfc: string;
  description: string;
  tone: SpecialRangeInfo['tone'];
  routableOnInternet: boolean;
}

const V4_SPECIAL_RULES: V4SpecialRule[] = [
  {
    id: 'default-route',
    start: '0.0.0.0',
    endPrefix: 32,
    label: '未指定 / 默认路由',
    rfc: 'RFC 1122 / RFC 791',
    description: '用于表示本机未指定地址或路由表中的默认出口（0.0.0.0/0）。',
    tone: 'neutral',
    routableOnInternet: false,
  },
  {
    id: 'this-network',
    start: '0.0.0.0',
    endPrefix: 8,
    label: '本网络（This Network）',
    rfc: 'RFC 1122',
    description: '仅用于指代当前主机所在的本地网络，不可作为公网路由。',
    tone: 'neutral',
    routableOnInternet: false,
  },
  {
    id: 'rfc1918-10',
    start: '10.0.0.0',
    endPrefix: 8,
    label: '私有网络 A 类',
    rfc: 'RFC 1918',
    description: '企业内网、数据中心与云 VPC 最常用的大段私有地址空间。',
    tone: 'success',
    routableOnInternet: false,
  },
  {
    id: 'cgnat',
    start: '100.64.0.0',
    endPrefix: 10,
    label: '运营商级 NAT（CGNAT）',
    rfc: 'RFC 6598',
    description: '专为运营商共享地址空间与容器/Overlay 网络预留，公网不可路由。',
    tone: 'warning',
    routableOnInternet: false,
  },
  {
    id: 'loopback',
    start: '127.0.0.0',
    endPrefix: 8,
    label: '本地环回（Loopback）',
    rfc: 'RFC 1122',
    description: '用于本机进程间回环通信，数据报不会离开操作系统协议栈。',
    tone: 'purple',
    routableOnInternet: false,
  },
  {
    id: 'link-local',
    start: '169.254.0.0',
    endPrefix: 16,
    label: '链路本地（APIPA）',
    rfc: 'RFC 3927',
    description: 'DHCP 失效时的自动私有配置及云平台元数据服务（169.254.169.254）。',
    tone: 'warning',
    routableOnInternet: false,
  },
  {
    id: 'rfc1918-172',
    start: '172.16.0.0',
    endPrefix: 12,
    label: '私有网络 B 类',
    rfc: 'RFC 1918',
    description: '企业分支、Docker 默认桥接网段与混合云常用私有地址段。',
    tone: 'success',
    routableOnInternet: false,
  },
  {
    id: 'ietf-protocol',
    start: '192.0.0.0',
    endPrefix: 24,
    label: 'IETF 协议指派',
    rfc: 'RFC 6890',
    description: '保留给 IETF 协议规范使用，如 DS-Lite 与 IPv4-only 测试。',
    tone: 'neutral',
    routableOnInternet: false,
  },
  {
    id: 'test-net-1',
    start: '192.0.2.0',
    endPrefix: 24,
    label: '文档示例（TEST-NET-1）',
    rfc: 'RFC 5737',
    description: '专用于文档、教材与示例代码展示，禁止用于生产公网路由。',
    tone: 'purple',
    routableOnInternet: false,
  },
  {
    id: 'rfc1918-192',
    start: '192.168.0.0',
    endPrefix: 16,
    label: '私有网络 C 类',
    rfc: 'RFC 1918',
    description: '中小型办公网络、家庭路由器与实验环境最常见的私有地址段。',
    tone: 'success',
    routableOnInternet: false,
  },
  {
    id: 'benchmarking',
    start: '198.18.0.0',
    endPrefix: 15,
    label: '基准性能测试段',
    rfc: 'RFC 2544',
    description: '用于网络设备互联吞吐量与时延基准测试，公网不可路由。',
    tone: 'warning',
    routableOnInternet: false,
  },
  {
    id: 'test-net-2',
    start: '198.51.100.0',
    endPrefix: 24,
    label: '文档示例（TEST-NET-2）',
    rfc: 'RFC 5737',
    description: '专用于文档与配置示例展示。',
    tone: 'purple',
    routableOnInternet: false,
  },
  {
    id: 'test-net-3',
    start: '203.0.113.0',
    endPrefix: 24,
    label: '文档示例（TEST-NET-3）',
    rfc: 'RFC 5737',
    description: '专用于文档与配置示例展示。',
    tone: 'purple',
    routableOnInternet: false,
  },
  {
    id: 'multicast',
    start: '224.0.0.0',
    endPrefix: 4,
    label: '组播地址（D 类）',
    rfc: 'RFC 5771',
    description: '用于一对多组播通信（如 OSPF 224.0.0.5/6、VRRP 224.0.0.18）。',
    tone: 'purple',
    routableOnInternet: false,
  },
  {
    id: 'limited-broadcast',
    start: '255.255.255.255',
    endPrefix: 32,
    label: '受限广播地址',
    rfc: 'RFC 919',
    description: '二层广播域内所有主机的目标地址，路由器不转发。',
    tone: 'warning',
    routableOnInternet: false,
  },
  {
    id: 'class-e',
    start: '240.0.0.0',
    endPrefix: 4,
    label: '实验保留（E 类）',
    rfc: 'RFC 1112',
    description: '历史上保留用于未来研究与实验，绝大多数公网路由器默认丢弃。',
    tone: 'neutral',
    routableOnInternet: false,
  },
];

const COMPILED_V4_RULES = V4_SPECIAL_RULES.map((r) => {
  const block = createIpv4Block(parseIpv4(r.start), r.endPrefix);
  return { ...r, network: block.network, broadcast: block.broadcast };
});

/** 识别 IPv4 特殊网段分类 */
export function classifyIpv4(network: bigint, prefix: number): SpecialRangeInfo {
  const block = createIpv4Block(network, prefix);
  if (prefix === 0) {
    return {
      id: 'global-default',
      label: '全部 IPv4 地址空间 / 默认路由',
      rfc: 'RFC 791',
      description: '覆盖整个 32 位 IPv4 地址空间（0.0.0.0 – 255.255.255.255）。',
      tone: 'info',
      routableOnInternet: true,
    };
  }

  for (const rule of COMPILED_V4_RULES) {
    if (block.network >= rule.network && block.broadcast <= rule.broadcast) {
      return {
        id: rule.id,
        label: rule.label,
        rfc: rule.rfc,
        description: rule.description,
        tone: rule.tone,
        routableOnInternet: rule.routableOnInternet,
      };
    }
  }

  return {
    id: 'global-unicast',
    label: '公网单播地址（Global Unicast）',
    rfc: 'RFC 791 / IANA',
    description: '全球可路由的 IPv4 单播地址空间（若跨私有/特殊段则仅部分可路由）。',
    tone: 'info',
    routableOnInternet: true,
  };
}

/** 完整分析 IPv4 网段 */
export function analyzeIpv4(
  ip: bigint,
  prefix: number,
  mode: HostCountMode = 'rfc'
): SubnetDetail {
  const block = createIpv4Block(ip, prefix);
  const mask = prefixToMaskV4(prefix);
  const wildcard = (~mask) & IPV4_MAX;
  const hostBits = IPV4_BITS - prefix;
  const totalAddresses = 1n << BigInt(hostBits);
  const notes: string[] = [];

  let usableHosts: bigint;
  let firstUsable: bigint | null;
  let lastUsable: bigint | null;

  if (prefix === 32) {
    usableHosts = 1n;
    firstUsable = block.network;
    lastUsable = block.network;
    notes.push('/32 为单个主机路由，通常用于 Loopback 接口、主机 ACL 或路由精准指派。');
  } else if (prefix === 31) {
    if (mode === 'rfc') {
      usableHosts = 2n;
      firstUsable = block.network;
      lastUsable = block.broadcast;
      notes.push('依据 RFC 3021，/31 专用于点对点（P2P）链路，两端地址均可配置给接口，无网络/广播损耗。');
    } else {
      usableHosts = 0n;
      firstUsable = null;
      lastUsable = null;
      notes.push('当前为传统教材口径（2^h - 2），/31 可用主机计为 0。切换「现代 RFC」可启用 RFC 3021（2 个可用）。');
    }
  } else {
    usableHosts = totalAddresses - 2n;
    firstUsable = block.network + 1n;
    lastUsable = block.broadcast - 1n;
    if (mode === 'classic' && prefix === 0) {
      notes.push('默认路由 0.0.0.0/0 在路由表匹配任意 IPv4 地址。');
    }
  }

  let inputIpRole: InputIpRole;
  let inputIpRoleLabel: string;
  if (prefix === 32) {
    inputIpRole = 'host';
    inputIpRoleLabel = '单主机地址';
  } else if (prefix === 31 && mode === 'rfc') {
    inputIpRole = 'p2p';
    inputIpRoleLabel = block.ip === block.network ? 'P2P 对端地址 A' : 'P2P 对端地址 B';
  } else if (block.ip === block.network) {
    inputIpRole = 'network';
    inputIpRoleLabel = '网络地址';
  } else if (block.ip === block.broadcast) {
    inputIpRole = 'broadcast';
    inputIpRoleLabel = '广播地址';
  } else {
    inputIpRole = 'usable';
    inputIpRoleLabel = '可用主机地址';
  }

  const special = classifyIpv4(block.network, prefix);
  const netStr = formatIpv4(block.network);

  return {
    version: 4,
    mode,
    inputIp: formatIpv4(block.ip),
    cidr: `${netStr}/${prefix}`,
    network: netStr,
    broadcast: formatIpv4(block.broadcast),
    firstUsable: firstUsable !== null ? formatIpv4(firstUsable) : null,
    lastUsable: lastUsable !== null ? formatIpv4(lastUsable) : null,
    mask: formatIpv4(mask),
    wildcard: formatIpv4(wildcard),
    prefix,
    hostBits,
    totalAddresses,
    usableHosts,
    inputIpRole,
    inputIpRoleLabel,
    hostOffset: block.ip - block.network,
    special,
    reverseDns: ipv4ToReverseDns(block.network, prefix),
    hex: ipv4ToHex(block.ip),
    notes,
    block,
  };
}
