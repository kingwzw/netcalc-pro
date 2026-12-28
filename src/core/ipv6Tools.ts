/**
 * IPv6 专项工具箱引擎
 * 涵盖：MAC <-> EUI-64 双向计算、RFC 4193 ULA 随机生成、
 * IPv4-Mapped / NAT64 (RFC 6052) / 6to4 双向转换
 */

import { formatIpv4, parseIpv4, tryParseIpv4 } from './ipv4';
import {
  createIpv6Block,
  formatIpv6Compressed,
  formatIpv6Expanded,
  parseIpv6,
} from './ipv6';

export interface Eui64Result {
  normalizedMac: string;
  ciscoMac: string;
  interfaceIdHex: string;
  interfaceIdCompressed: string;
  firstByteOriginalHex: string;
  firstByteOriginalBin: string;
  firstByteFlippedHex: string;
  firstByteFlippedBin: string;
  fullIpv6: string;
  compressedIpv6: string;
  linkLocalIpv6: string;
}

/** 清洗并解析 48-bit MAC 地址（支持 :、-、. 分隔） */
export function parseMacAddress(raw: string): number[] {
  const cleaned = raw.trim().replace(/[:\-.]/g, '').toLowerCase();
  if (!/^[0-9a-f]{12}$/.test(cleaned)) {
    throw new Error(`无效的 MAC 地址「${raw}」：必须是 12 位十六进制字符（如 AA:BB:CC:DD:EE:FF）`);
  }
  const bytes: number[] = [];
  for (let i = 0; i < 12; i += 2) {
    bytes.push(parseInt(cleaned.slice(i, i + 2), 16));
  }
  return bytes;
}

function formatMacColon(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join(':');
}

function formatMacCisco(bytes: number[]): string {
  const h = bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 4)}.${h.slice(4, 8)}.${h.slice(8, 12)}`;
}

/** MAC 地址转 EUI-64 接口 ID 及 IPv6 地址 */
export function macToEui64(macInput: string, prefixInput = 'fe80::/64'): Eui64Result {
  const bytes = parseMacAddress(macInput);
  const b0 = bytes[0]!;
  const flipped = b0 ^ 0x02;

  const iidBytes = [flipped, bytes[1]!, bytes[2]!, 0xff, 0xfe, bytes[3]!, bytes[4]!, bytes[5]!];
  let iidVal = 0n;
  for (const byte of iidBytes) {
    iidVal = (iidVal << 8n) | BigInt(byte);
  }

  // 解析目标前缀（默认 fe80::/64）
  const pRaw = prefixInput.trim() || 'fe80::/64';
  const [addrPart, prefixLenStr] = pRaw.split('/');
  const prefixVal = parseIpv6(addrPart ?? 'fe80::').value;
  const prefixLen = prefixLenStr ? Number(prefixLenStr) : 64;
  if (Number.isNaN(prefixLen) || prefixLen < 0 || prefixLen > 64) {
    throw new Error(`EUI-64 目标前缀长度必须在 /0 ~ /64 之间（当前 /${prefixLen}）`);
  }

  const block = createIpv6Block(prefixVal, prefixLen);
  const combined = (block.network & (~0xffffffffffffffffn)) | iidVal;
  const linkLocal = (0xfe80n << 112n) | iidVal;

  const iidHexGroups = [
    iidBytes.slice(0, 2),
    iidBytes.slice(2, 4),
    iidBytes.slice(4, 6),
    iidBytes.slice(6, 8),
  ].map((g) => g.map((x) => x.toString(16).padStart(2, '0')).join(''));

  return {
    normalizedMac: formatMacColon(bytes),
    ciscoMac: formatMacCisco(bytes),
    interfaceIdHex: iidHexGroups.join(':'),
    interfaceIdCompressed: formatIpv6Compressed(iidVal),
    firstByteOriginalHex: b0.toString(16).padStart(2, '0'),
    firstByteOriginalBin: b0.toString(2).padStart(8, '0'),
    firstByteFlippedHex: flipped.toString(16).padStart(2, '0'),
    firstByteFlippedBin: flipped.toString(2).padStart(8, '0'),
    fullIpv6: formatIpv6Expanded(combined),
    compressedIpv6: formatIpv6Compressed(combined),
    linkLocalIpv6: formatIpv6Compressed(linkLocal),
  };
}

/** EUI-64 格式的 IPv6 地址逆向还原为 MAC 地址 */
export function eui64ToMac(ipv6Input: string): {
  macColon: string;
  macHyphen: string;
  macCisco: string;
  firstByteOriginalBin: string;
  firstByteRestoredBin: string;
} {
  const { value } = parseIpv6(ipv6Input);
  const iid = value & 0xffffffffffffffffn;
  const iidBytes: number[] = [];
  for (let i = 7; i >= 0; i--) {
    iidBytes.push(Number((iid >> BigInt(i * 8)) & 0xffn));
  }

  if (iidBytes[3] !== 0xff || iidBytes[4] !== 0xfe) {
    throw new Error('该 IPv6 地址的第 11-12 字节不是 ff:fe，不是标准 Modified EUI-64 格式');
  }

  const restored0 = iidBytes[0]! ^ 0x02;
  const macBytes = [restored0, iidBytes[1]!, iidBytes[2]!, iidBytes[5]!, iidBytes[6]!, iidBytes[7]!];

  return {
    macColon: formatMacColon(macBytes),
    macHyphen: macBytes.map((b) => b.toString(16).padStart(2, '0')).join('-').toUpperCase(),
    macCisco: formatMacCisco(macBytes),
    firstByteOriginalBin: iidBytes[0]!.toString(2).padStart(8, '0'),
    firstByteRestoredBin: restored0.toString(2).padStart(8, '0'),
  };
}

/** RFC 4193 ULA（Unique Local Address）随机 /48 前缀生成器 */
export interface UlaResult {
  prefix48: string;
  expandedPrefix48: string;
  globalIdHex: string;
  sampleSubnets64: string[];
}

export function generateUlaPrefix(): UlaResult {
  const bytes = new Uint8Array(5);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 5; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }

  const g1 = bytes[0]!.toString(16).padStart(2, '0');
  const g2 = `${bytes[1]!.toString(16).padStart(2, '0')}${bytes[2]!.toString(16).padStart(2, '0')}`;
  const g3 = `${bytes[3]!.toString(16).padStart(2, '0')}${bytes[4]!.toString(16).padStart(2, '0')}`;
  const globalIdHex = `${g1}${g2}${g3}`;

  const networkVal = (BigInt(`0xfd${g1}`) << 112n) | (BigInt(`0x${g2}`) << 96n) | (BigInt(`0x${g3}`) << 80n);
  const sampleSubnets64 = [0, 1, 2, 3].map((sid) => {
    const sub = networkVal | (BigInt(sid) << 64n);
    return `${formatIpv6Compressed(sub)}/64`;
  });

  return {
    prefix48: `${formatIpv6Compressed(networkVal)}/48`,
    expandedPrefix48: `${formatIpv6Expanded(networkVal)}/48`,
    globalIdHex,
    sampleSubnets64,
  };
}

/** NAT64 支持的标准前缀长度（RFC 6052） */
export type Nat64PrefixLen = 32 | 40 | 48 | 56 | 64 | 96;

function embedIpv4IntoNat64(prefixNet: bigint, prefixLen: Nat64PrefixLen, ipv4Val: bigint): bigint {
  // 提取 4 个字节 [b0, b1, b2, b3]
  const b0 = (ipv4Val >> 24n) & 0xffn;
  const b1 = (ipv4Val >> 16n) & 0xffn;
  const b2 = (ipv4Val >> 8n) & 0xffn;
  const b3 = ipv4Val & 0xffn;

  switch (prefixLen) {
    case 96:
      return prefixNet | ipv4Val;
    case 64:
      // u-bits (64..71) 为 0，后续 32 位位于 72..103
      return prefixNet | (b0 << 48n) | (b1 << 40n) | (b2 << 32n) | (b3 << 24n);
    case 56:
      // b0 -> 56..63, u(0) -> 64..71, b1..b3 -> 72..95
      return prefixNet | (b0 << 64n) | (b1 << 48n) | (b2 << 40n) | (b3 << 32n);
    case 48:
      // b0,b1 -> 48..63, u(0) -> 64..71, b2,b3 -> 72..87
      return prefixNet | (b0 << 72n) | (b1 << 64n) | (b2 << 48n) | (b3 << 40n);
    case 40:
      // b0,b1,b2 -> 40..63, u(0) -> 64..71, b3 -> 72..79
      return prefixNet | (b0 << 80n) | (b1 << 72n) | (b2 << 64n) | (b3 << 48n);
    case 32:
      return prefixNet | (ipv4Val << 64n);
  }
}

function extractIpv4FromNat64(ipv6Val: bigint, prefixLen: Nat64PrefixLen): bigint {
  switch (prefixLen) {
    case 96:
      return ipv6Val & 0xffffffffn;
    case 64:
      return (ipv6Val >> 24n) & 0xffffffffn;
    case 56: {
      const b0 = (ipv6Val >> 64n) & 0xffn;
      const b123 = (ipv6Val >> 32n) & 0xffffffn;
      return (b0 << 24n) | b123;
    }
    case 48: {
      const b01 = (ipv6Val >> 64n) & 0xffffn;
      const b23 = (ipv6Val >> 40n) & 0xffffn;
      return (b01 << 16n) | b23;
    }
    case 40: {
      const b012 = (ipv6Val >> 64n) & 0xffffffn;
      const b3 = (ipv6Val >> 48n) & 0xffn;
      return (b012 << 8n) | b3;
    }
    case 32:
      return (ipv6Val >> 64n) & 0xffffffffn;
  }
}

export interface TransitionConversionResult {
  direction: 'v4-to-v6' | 'v6-to-v4';
  ipv4: string;
  ipv4Mapped: string;
  ipv4MappedHex: string;
  nat64: string;
  nat64PrefixUsed: string;
  sixToFourPrefix: string;
  sixToFourAddress: string;
  detectedType?: 'IPv4-Mapped' | 'NAT64' | '6to4';
}

/**
 * IPv4 ↔ IPv4-Mapped / NAT64 (RFC 6052) / 6to4 双向转换
 */
export function convertIpv4Ipv6(
  input: string,
  nat64PrefixStr = '64:ff9b::/96'
): TransitionConversionResult {
  const raw = input.trim();
  if (!raw) {
    throw new Error('请输入 IPv4 或 IPv6 过渡地址');
  }

  // 解析 NAT64 前缀
  const [n64AddrRaw, n64LenRaw] = nat64PrefixStr.trim().split('/');
  const n64LenNum = n64LenRaw ? Number(n64LenRaw) : 96;
  if (![32, 40, 48, 56, 64, 96].includes(n64LenNum)) {
    throw new Error('NAT64 前缀长度仅支持 /32、/40、/48、/56、/64、/96（RFC 6052）');
  }
  const n64Len = n64LenNum as Nat64PrefixLen;
  const n64Block = createIpv6Block(parseIpv6(n64AddrRaw ?? '64:ff9b::').value, n64Len);

  // 分支 1：输入为 IPv4
  const v4Maybe = tryParseIpv4(raw);
  if (v4Maybe !== null) {
    const mappedVal = (0xffffn << 32n) | v4Maybe;
    const nat64Val = embedIpv4IntoNat64(n64Block.network, n64Len, v4Maybe);
    const sixToFourVal = (0x2002n << 112n) | (v4Maybe << 80n);

    return {
      direction: 'v4-to-v6',
      ipv4: formatIpv4(v4Maybe),
      ipv4Mapped: `::ffff:${formatIpv4(v4Maybe)}`,
      ipv4MappedHex: formatIpv6Compressed(mappedVal),
      nat64: formatIpv6Compressed(nat64Val),
      nat64PrefixUsed: `${formatIpv6Compressed(n64Block.network)}/${n64Len}`,
      sixToFourPrefix: `${formatIpv6Compressed(sixToFourVal)}/48`,
      sixToFourAddress: formatIpv6Compressed(sixToFourVal | 1n),
    };
  }

  // 分支 2：输入为 IPv6，自动识别类型并提取内嵌 IPv4
  const { value: v6Val } = parseIpv6(raw);
  let extractedV4: bigint | null = null;
  let detectedType: TransitionConversionResult['detectedType'];

  if ((v6Val >> 32n) === 0xffffn) {
    extractedV4 = v6Val & 0xffffffffn;
    detectedType = 'IPv4-Mapped';
  } else if (v6Val >= n64Block.network && v6Val <= n64Block.broadcast) {
    extractedV4 = extractIpv4FromNat64(v6Val, n64Len);
    detectedType = 'NAT64';
  } else if ((v6Val >> 112n) === 0x2002n) {
    extractedV4 = (v6Val >> 80n) & 0xffffffffn;
    detectedType = '6to4';
  }

  if (extractedV4 === null) {
    throw new Error(
      `未识别出内嵌 IPv4：请提供 IPv4-Mapped (::ffff:0:0/96)、6to4 (2002::/16) 或匹配当前 NAT64 前缀 (${formatIpv6Compressed(n64Block.network)}/${n64Len}) 的地址`
    );
  }

  const ipv4Str = formatIpv4(extractedV4);
  const mappedVal = (0xffffn << 32n) | parseIpv4(ipv4Str);
  const nat64Val = embedIpv4IntoNat64(n64Block.network, n64Len, extractedV4);
  const sixToFourVal = (0x2002n << 112n) | (extractedV4 << 80n);

  return {
    direction: 'v6-to-v4',
    detectedType,
    ipv4: ipv4Str,
    ipv4Mapped: `::ffff:${ipv4Str}`,
    ipv4MappedHex: formatIpv6Compressed(mappedVal),
    nat64: formatIpv6Compressed(nat64Val),
    nat64PrefixUsed: `${formatIpv6Compressed(n64Block.network)}/${n64Len}`,
    sixToFourPrefix: `${formatIpv6Compressed(sixToFourVal)}/48`,
    sixToFourAddress: formatIpv6Compressed(sixToFourVal | 1n),
  };
}
