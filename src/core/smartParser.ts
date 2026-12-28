/**
 * 万能智能解析器与批量脏文本清洗引擎
 * 自动识别 IPv4/IPv6 CIDR、IP+掩码/反掩码、IP 范围、单 IP 及带注释混合文本
 */

import { formatCidrBlock, rangeToCidrs } from './governance';
import {
  createIpv4Block,
  maskToPrefixV4,
  parseIpv4,
  tryParseIpv4,
} from './ipv4';
import { createIpv6Block, parseIpv6, tryParseIpv6 } from './ipv6';
import type { BatchParsedRow, CidrBlock, SmartParseResult } from './types';

/** 判断单个地址字符串所属协议版本并解析 */
function parseBareIp(raw: string): { version: 4 | 6; value: bigint; zone?: string } {
  const trimmed = raw.trim();
  if (trimmed.includes(':')) {
    const parsed = parseIpv6(trimmed);
    return { version: 6, value: parsed.value, zone: parsed.zone };
  }
  return { version: 4, value: parseIpv4(trimmed) };
}

/** 万能单框智能解析 */
export function parseSmartInput(rawInput: string): SmartParseResult {
  const raw = rawInput.trim();
  if (!raw) {
    throw new Error('请输入 IP 地址、CIDR、IP + 掩码或 IP 范围');
  }

  // 1. 识别 IP 范围（a - b 或 a ~ b）
  const rangeMatch = raw.match(/^([^\s~-]+)\s*[-~]\s*([^\s~-]+)$/);
  if (rangeMatch && rangeMatch[1] && rangeMatch[2]) {
    const leftRaw = rangeMatch[1];
    const rightRaw = rangeMatch[2];
    const left = parseBareIp(leftRaw);
    const right = parseBareIp(rightRaw);

    if (left.version !== right.version) {
      throw new Error('IP 范围两端必须同为 IPv4 或同为 IPv6');
    }

    const cidrs = rangeToCidrs(left.version, left.value, right.value);
    const primaryCidr = cidrs[0]!;
    return {
      kind: 'range',
      version: left.version,
      primaryCidr,
      cidrs,
      raw,
      badgeLabel: `IPv${left.version} 范围 → ${cidrs.length} 条 CIDR`,
      warning:
        cidrs.length > 1
          ? `该范围已精确拆分为 ${cidrs.length} 条标准 CIDR，当前主视图展示首段 ${formatCidrBlock(primaryCidr)}`
          : undefined,
    };
  }

  // 2. 识别斜杠格式：IP/prefix 或 IP/mask
  if (raw.includes('/')) {
    const slashParts = raw.split('/');
    if (slashParts.length !== 2) {
      throw new Error(`无效的 CIDR 格式「${raw}」`);
    }
    const ipPart = slashParts[0]!.trim();
    const tailPart = slashParts[1]!.trim();

    if (/^\d+$/.test(tailPart)) {
      const prefix = Number(tailPart);
      if (ipPart.includes(':')) {
        const { value, zone } = parseIpv6(ipPart);
        const block = createIpv6Block(value, prefix);
        return {
          kind: 'cidr',
          version: 6,
          primaryCidr: block,
          cidrs: [block],
          raw,
          badgeLabel: `IPv6 CIDR /${prefix}`,
          warning: zone ? `已自动剥离接口 Zone ID「%${zone}」` : undefined,
        };
      } else {
        const value = parseIpv4(ipPart);
        const block = createIpv4Block(value, prefix);
        return {
          kind: 'cidr',
          version: 4,
          primaryCidr: block,
          cidrs: [block],
          raw,
          badgeLabel: `IPv4 CIDR /${prefix}`,
        };
      }
    }

    // IP/点分十进制掩码或反掩码（仅 IPv4）
    if (tailPart.includes('.')) {
      const value = parseIpv4(ipPart);
      const { prefix, isWildcard } = maskToPrefixV4(tailPart);
      const block = createIpv4Block(value, prefix);
      return {
        kind: isWildcard ? 'ip-wildcard' : 'ip-mask',
        version: 4,
        primaryCidr: block,
        cidrs: [block],
        raw,
        badgeLabel: isWildcard ? `IPv4 + 反掩码 → /${prefix}` : `IPv4 + 掩码 → /${prefix}`,
      };
    }

    throw new Error(`无效的前缀或掩码「${tailPart}」`);
  }

  // 3. 识别空格分隔格式：IP mask 或 IP wildcard（含 "mask"、"wildcard" 关键字容错）
  const tokens = raw.split(/\s+/).filter(Boolean);
  if (tokens.length === 2) {
    const first = tokens[0]!;
    const second = tokens[1]!;
    const v4Ip = tryParseIpv4(first);
    if (v4Ip !== null && second.includes('.')) {
      const { prefix, isWildcard } = maskToPrefixV4(second);
      const block = createIpv4Block(v4Ip, prefix);
      return {
        kind: isWildcard ? 'ip-wildcard' : 'ip-mask',
        version: 4,
        primaryCidr: block,
        cidrs: [block],
        raw,
        badgeLabel: isWildcard ? `IPv4 + 反掩码 → /${prefix}` : `IPv4 + 掩码 → /${prefix}`,
      };
    }
    throw new Error(`无法识别的复合格式「${raw}」`);
  }

  // 4. 裸 IP 地址
  if (raw.includes(':')) {
    const { value, zone } = parseIpv6(raw);
    const block = createIpv6Block(value, 128);
    return {
      kind: 'single-ip',
      version: 6,
      primaryCidr: block,
      cidrs: [block],
      raw,
      badgeLabel: 'IPv6 单地址 (/128)',
      warning: zone
        ? `检测到单地址且已剥离 Zone「%${zone}」，按 /128 解析；如需局域网前缀请补 /64`
        : '检测到单 IPv6 地址，已按 /128 主机地址解析；可拖动滑块切换为 /64',
    };
  }

  const v4 = tryParseIpv4(raw);
  if (v4 !== null) {
    const block = createIpv4Block(v4, 32);
    return {
      kind: 'single-ip',
      version: 4,
      primaryCidr: block,
      cidrs: [block],
      raw,
      badgeLabel: 'IPv4 单地址 (/32)',
      warning: '检测到单 IPv4 地址，已按 /32 主机地址解析；可拖动滑块切换为 /24',
    };
  }

  throw new Error(`无法识别的地址格式「${raw}」`);
}

// 行内匹配正则：依次尝试范围、IPv4 CIDR、IPv6 CIDR、IPv4+掩码、裸 IPv4、裸 IPv6
const TOKEN_V4 = '(?:\\d{1,3}\\.){3}\\d{1,3}';
const TOKEN_V6 = '[0-9a-fA-F:]*:[0-9a-fA-F:]*[0-9a-fA-F:.]*';

const LINE_PATTERNS: RegExp[] = [
  new RegExp(`(${TOKEN_V4}\\s*[-~]\\s*${TOKEN_V4})`),
  new RegExp(`(${TOKEN_V6}\\s*[-~]\\s*${TOKEN_V6})`),
  new RegExp(`(${TOKEN_V4}\\s*/\\s*\\d{1,2})`),
  new RegExp(`(${TOKEN_V4}\\s*/\\s*${TOKEN_V4})`),
  new RegExp(`(${TOKEN_V4}\\s+${TOKEN_V4})`),
  new RegExp(`(${TOKEN_V6}\\s*/\\s*\\d{1,3})`),
  new RegExp(`\\b(${TOKEN_V4})\\b`),
  new RegExp(`(${TOKEN_V6})`),
];

function cleanExtractedLabel(rawLine: string, matchedText: string): string {
  const withoutMatch = rawLine.replace(matchedText, ' ');
  return withoutMatch
    .replace(/^\s*(?:[#;,|\t/-]|\/\/)+\s*/g, '')
    .replace(/\s*(?:[#;,|\t/]|\/\/)+\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * 批量脏文本清洗与解析：
 * 自动跳过空行及纯注释行（#、//、! 开头），从混杂日志/表格/注释中提取网段并保留备注
 */
export function parseBatchDirtyText(text: string): BatchParsedRow[] {
  const lines = text.split(/\r?\n/);
  const rows: BatchParsedRow[] = [];

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i] ?? '';
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // 跳过纯注释行
    if (trimmed.startsWith('#') || trimmed.startsWith('//') || trimmed.startsWith('!')) {
      continue;
    }

    let matchedParsed: SmartParseResult | null = null;
    let matchedToken = '';
    let lastError = '未找到可识别的 IP / CIDR / 范围';

    for (const pattern of LINE_PATTERNS) {
      const m = trimmed.match(pattern);
      if (!m || !m[1]) continue;
      const candidate = m[1].trim();
      // 过滤掉诸如 "12:34:56" 时间戳的误匹配
      if (candidate.includes(':') && tryParseIpv6(candidate) === null && !candidate.includes('/') && !candidate.includes('-') && !candidate.includes('~')) {
        continue;
      }
      try {
        matchedParsed = parseSmartInput(candidate);
        matchedToken = m[1];
        break;
      } catch (err) {
        lastError = err instanceof Error ? err.message : String(err);
      }
    }

    if (matchedParsed) {
      rows.push({
        ok: true,
        lineNumber: i + 1,
        rawLine: trimmed,
        label: cleanExtractedLabel(trimmed, matchedToken),
        cidr: matchedParsed.primaryCidr,
        allCidrs: matchedParsed.cidrs,
        kind: matchedParsed.kind,
      });
    } else {
      rows.push({
        ok: false,
        lineNumber: i + 1,
        rawLine: trimmed,
        label: '',
        error: lastError,
      });
    }
  }

  return rows;
}

/** 快捷将多行网段文本解析为有效 CidrBlock 列表（保留备注） */
export function parseCidrListFromText(text: string): {
  items: Array<{ id: string; label: string; block: CidrBlock; lineNumber: number }>;
  errors: Array<{ lineNumber: number; rawLine: string; error: string }>;
} {
  const rows = parseBatchDirtyText(text);
  const items: Array<{ id: string; label: string; block: CidrBlock; lineNumber: number }> = [];
  const errors: Array<{ lineNumber: number; rawLine: string; error: string }> = [];

  for (const row of rows) {
    if (row.ok && row.allCidrs && row.allCidrs.length > 0) {
      row.allCidrs.forEach((block, idx) => {
        items.push({
          id: `L${row.lineNumber}_${idx}`,
          label: row.label || `第 ${row.lineNumber} 行`,
          block,
          lineNumber: row.lineNumber,
        });
      });
    } else {
      errors.push({
        lineNumber: row.lineNumber,
        rawLine: row.rawLine,
        error: row.error ?? '解析失败',
      });
    }
  }

  return { items, errors };
}
