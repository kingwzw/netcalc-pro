/**
 * URL Hash 分享状态编解码与本地历史/收藏持久化
 * 优先使用浏览器原生 CompressionStream('gzip') 压缩，兼容降级未压缩 Base64URL
 */

export interface ShareableState {
  version: 1;
  activeTab: string;
  targetCidr: string;
  hostMode: 'rfc' | 'classic';
  treeJson?: string;
  vlsmJson?: string;
}

export interface HistoryEntry {
  id: string;
  input: string;
  cidr: string;
  version: 4 | 6;
  badge: string;
  timestamp: number;
}

export interface BookmarkEntry {
  id: string;
  name: string;
  cidr: string;
  version: 4 | 6;
  note?: string;
  timestamp: number;
}

const HISTORY_KEY = 'netcalc_history_v1';
const BOOKMARK_KEY = 'netcalc_bookmarks_v1';
const MAX_HISTORY = 30;

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64url: string): Uint8Array {
  const padLen = (4 - (b64url.length % 4)) % 4;
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/** 编码状态为 URL Hash 片段内容（如 "z:..." 或 "j:..."） */
export async function encodeShareState(state: ShareableState): Promise<string> {
  const json = JSON.stringify(state);
  const rawBytes = new TextEncoder().encode(json);

  if (typeof CompressionStream !== 'undefined') {
    try {
      const cs = new CompressionStream('gzip');
      const writer = cs.writable.getWriter();
      await writer.write(rawBytes);
      await writer.close();
      const buf = await new Response(cs.readable).arrayBuffer();
      return `z:${bytesToBase64Url(new Uint8Array(buf))}`;
    } catch {
      // 降级为未压缩 JSON
    }
  }
  return `j:${bytesToBase64Url(rawBytes)}`;
}

/** 从 URL Hash 片段解码状态 */
export async function decodeShareState(encoded: string): Promise<ShareableState | null> {
  try {
    const clean = encoded.replace(/^#?s=/, '').trim();
    if (!clean) return null;

    if (clean.startsWith('z:') && typeof DecompressionStream !== 'undefined') {
      const bytes = base64UrlToBytes(clean.slice(2));
      const ds = new DecompressionStream('gzip');
      const writer = ds.writable.getWriter();
      await writer.write(bytes as unknown as BufferSource);
      await writer.close();
      const text = await new Response(ds.readable).text();
      return JSON.parse(text) as ShareableState;
    }

    if (clean.startsWith('j:')) {
      const bytes = base64UrlToBytes(clean.slice(2));
      const text = new TextDecoder().decode(bytes);
      return JSON.parse(text) as ShareableState;
    }
    return null;
  } catch {
    return null;
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveHistory(list: HistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_HISTORY)));
  } catch {
    // 忽略隐私模式配额限制
  }
}

export function loadBookmarks(): BookmarkEntry[] {
  try {
    const raw = localStorage.getItem(BOOKMARK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as BookmarkEntry[]) : [];
  } catch {
    return [];
  }
}

export function saveBookmarks(list: BookmarkEntry[]): void {
  try {
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify(list));
  } catch {
    // 忽略隐私模式配额限制
  }
}
