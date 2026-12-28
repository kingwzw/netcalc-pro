import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createIpv4Block,
  decodeShareState,
  encodeShareState,
  formatCidrBlock,
  loadBookmarks,
  loadHistory,
  parseIpv4,
  parseSmartInput,
  saveBookmarks,
  saveHistory,
  type BookmarkEntry,
  type CidrBlock,
  type ExportSubnetItem,
  type HistoryEntry,
  type HostCountMode,
  type SmartParseResult,
  type SubnetTreeNode,
  type VlsmRequirement,
} from '@/core';

export type NavTabId =
  | 'inspector'
  | 'fixed'
  | 'vlsm'
  | 'tree'
  | 'governance'
  | 'batch'
  | 'ipv6';

interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

interface AppContextValue {
  activeTab: NavTabId;
  setActiveTab: (tab: NavTabId) => void;
  targetCidr: CidrBlock;
  setTargetCidr: (block: CidrBlock, addToHistory?: boolean, rawInput?: string, badge?: string) => void;
  smartInputRef: React.RefObject<HTMLInputElement | null>;
  applySmartInput: (raw: string) => SmartParseResult;
  hostMode: HostCountMode;
  setHostMode: (mode: HostCountMode) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  history: HistoryEntry[];
  clearHistory: () => void;
  bookmarks: BookmarkEntry[];
  addBookmark: (name: string, cidr: CidrBlock, note?: string) => void;
  removeBookmark: (id: string) => void;
  copyText: (text: string, label?: string) => Promise<void>;
  notify: (message: string, tone?: ToastState['tone']) => void;
  toasts: ToastState[];
  // 跨页面协同：VLSM -> 子网树
  pendingTreeFromVlsm: SubnetTreeNode | null;
  setPendingTreeFromVlsm: (node: SubnetTreeNode | null) => void;
  // 用于分享链路的树与 VLSM 快照 getter/setter
  treeSnapshotRef: React.MutableRefObject<SubnetTreeNode | null>;
  vlsmSnapshotRef: React.MutableRefObject<{ parentCidr: string; requirements: VlsmRequirement[] } | null>;
  restoredTreeJson: string | null;
  setRestoredTreeJson: (json: string | null) => void;
  restoredVlsmJson: string | null;
  setRestoredVlsmJson: (json: string | null) => void;
  shareCurrentState: () => Promise<void>;
  // 全局导出工作抽屉
  exportModalOpen: boolean;
  exportModalTitle: string;
  exportModalItems: ExportSubnetItem[];
  exportModalVpcCidr: string;
  openExportModal: (items: ExportSubnetItem[], title?: string, vpcCidr?: string) => void;
  closeExportModal: () => void;
}

const DEFAULT_CIDR = createIpv4Block(parseIpv4('10.10.1.42'), 22);

const AppContext = createContext<AppContextValue | null>(null);

const TAB_ORDER: NavTabId[] = [
  'inspector',
  'fixed',
  'vlsm',
  'tree',
  'governance',
  'batch',
  'ipv6',
];

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [activeTab, setActiveTab] = useState<NavTabId>('inspector');
  const [targetCidr, setTargetCidrState] = useState<CidrBlock>(DEFAULT_CIDR);
  const [hostMode, setHostModeState] = useState<HostCountMode>('rfc');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('netcalc_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [bookmarks, setBookmarks] = useState<BookmarkEntry[]>(() => loadBookmarks());
  const [toasts, setToasts] = useState<ToastState[]>([]);
  const [pendingTreeFromVlsm, setPendingTreeFromVlsm] = useState<SubnetTreeNode | null>(null);
  const [restoredTreeJson, setRestoredTreeJson] = useState<string | null>(null);
  const [restoredVlsmJson, setRestoredVlsmJson] = useState<string | null>(null);

  // 导出工作抽屉状态
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportModalTitle, setExportModalTitle] = useState('配置与数据导出');
  const [exportModalItems, setExportModalItems] = useState<ExportSubnetItem[]>([]);
  const [exportModalVpcCidr, setExportModalVpcCidr] = useState('10.10.0.0/16');

  const smartInputRef = useRef<HTMLInputElement | null>(null);
  const treeSnapshotRef = useRef<SubnetTreeNode | null>(null);
  const vlsmSnapshotRef = useRef<{ parentCidr: string; requirements: VlsmRequirement[] } | null>(null);
  const toastIdRef = useRef(0);

  const notify = useCallback((message: string, tone: ToastState['tone'] = 'success') => {
    const id = ++toastIdRef.current;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2600);
  }, []);

  const copyText = useCallback(
    async (text: string, label?: string) => {
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(text);
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        notify(label ? `已复制 ${label}` : '已复制到剪贴板', 'success');
      } catch {
        notify('复制失败，请手动选中复制', 'error');
      }
    },
    [notify]
  );

  // 同步 HTML .dark 类与 localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('netcalc_theme', theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setHostMode = useCallback(
    (mode: HostCountMode) => {
      setHostModeState(mode);
      notify(
        mode === 'rfc'
          ? '已切换为现代 RFC 口径（/31=2, /127=2）'
          : '已切换为传统教材口径（IPv4 统一 2^h - 2）',
        'info'
      );
    },
    [notify]
  );

  const pushHistory = useCallback((input: string, cidr: CidrBlock, badge: string) => {
    const cidrStr = formatCidrBlock(cidr);
    setHistory((prev) => {
      const filtered = prev.filter((item) => item.cidr !== cidrStr);
      const next: HistoryEntry[] = [
        {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          input,
          cidr: cidrStr,
          version: cidr.version,
          badge,
          timestamp: Date.now(),
        },
        ...filtered,
      ].slice(0, 30);
      saveHistory(next);
      return next;
    });
  }, []);

  const setTargetCidr = useCallback(
    (block: CidrBlock, addToHistory = false, rawInput?: string, badge?: string) => {
      setTargetCidrState(block);
      if (addToHistory) {
        const label = formatCidrBlock(block);
        pushHistory(rawInput ?? label, block, badge ?? `IPv${block.version} /${block.prefix}`);
      }
    },
    [pushHistory]
  );

  const applySmartInput = useCallback(
    (raw: string): SmartParseResult => {
      const parsed = parseSmartInput(raw);
      setTargetCidrState(parsed.primaryCidr);
      pushHistory(raw.trim(), parsed.primaryCidr, parsed.badgeLabel);
      return parsed;
    },
    [pushHistory]
  );

  const clearHistory = useCallback(() => {
    setHistory([]);
    saveHistory([]);
    notify('已清空历史记录', 'info');
  }, [notify]);

  const addBookmark = useCallback(
    (name: string, cidr: CidrBlock, note?: string) => {
      const cidrStr = formatCidrBlock(cidr);
      const entry: BookmarkEntry = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: name.trim() || cidrStr,
        cidr: cidrStr,
        version: cidr.version,
        note,
        timestamp: Date.now(),
      };
      setBookmarks((prev) => {
        const next = [entry, ...prev];
        saveBookmarks(next);
        return next;
      });
      notify(`已收藏「${entry.name}」`, 'success');
    },
    [notify]
  );

  const removeBookmark = useCallback((id: string) => {
    setBookmarks((prev) => {
      const next = prev.filter((b) => b.id !== id);
      saveBookmarks(next);
      return next;
    });
  }, []);

  const openExportModal = useCallback(
    (items: ExportSubnetItem[], title = '配置与数据导出', vpcCidr?: string) => {
      setExportModalItems(items);
      setExportModalTitle(title);
      setExportModalVpcCidr(vpcCidr ?? formatCidrBlock(targetCidr));
      setExportModalOpen(true);
    },
    [targetCidr]
  );

  const closeExportModal = useCallback(() => {
    setExportModalOpen(false);
  }, []);

  // 初始化时检查 URL Hash 分享状态
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash || !hash.includes('s=')) return;
    let cancelled = false;
    void decodeShareState(hash).then((state) => {
      if (cancelled || !state) return;
      try {
        const parsed = parseSmartInput(state.targetCidr);
        setTargetCidrState(parsed.primaryCidr);
        setHostModeState(state.hostMode === 'classic' ? 'classic' : 'rfc');
        if (TAB_ORDER.includes(state.activeTab as NavTabId)) {
          setActiveTab(state.activeTab as NavTabId);
        }
        if (state.treeJson) setRestoredTreeJson(state.treeJson);
        if (state.vlsmJson) setRestoredVlsmJson(state.vlsmJson);
        notify('已从分享链接完整还原方案状态', 'info');
      } catch {
        notify('分享链接解析失败，已载入默认示例', 'warning');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [notify]);

  // 序列化 BigInt 安全辅助
  const serializeWithBigInt = (obj: unknown): string =>
    JSON.stringify(obj, (_key, val) => (typeof val === 'bigint' ? { __bi: val.toString() } : val));

  const shareCurrentState = useCallback(async () => {
    try {
      const encoded = await encodeShareState({
        version: 1,
        activeTab,
        targetCidr: formatCidrBlock(targetCidr),
        hostMode,
        treeJson: treeSnapshotRef.current ? serializeWithBigInt(treeSnapshotRef.current) : undefined,
        vlsmJson: vlsmSnapshotRef.current ? JSON.stringify(vlsmSnapshotRef.current) : undefined,
      });
      const url = `${window.location.origin}${window.location.pathname}#s=${encoded}`;
      window.history.replaceState(null, '', `#s=${encoded}`);
      await copyText(url, '分享链接');
    } catch {
      notify('生成分享链接失败', 'error');
    }
  }, [activeTab, targetCidr, hostMode, copyText, notify]);

  // 全局快捷键：Ctrl+K 聚焦万能框、Alt+1~7 切页、Escape 关闭导出抽屉
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        smartInputRef.current?.focus();
        smartInputRef.current?.select();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const idx = Number(e.key) - 1;
        if (idx >= 0 && idx < TAB_ORDER.length) {
          e.preventDefault();
          setActiveTab(TAB_ORDER[idx]!);
          return;
        }
      }
      if (e.key === 'Escape' && exportModalOpen) {
        setExportModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [exportModalOpen]);

  const value = useMemo<AppContextValue>(
    () => ({
      activeTab,
      setActiveTab,
      targetCidr,
      setTargetCidr,
      smartInputRef,
      applySmartInput,
      hostMode,
      setHostMode,
      theme,
      toggleTheme,
      history,
      clearHistory,
      bookmarks,
      addBookmark,
      removeBookmark,
      copyText,
      notify,
      toasts,
      pendingTreeFromVlsm,
      setPendingTreeFromVlsm,
      treeSnapshotRef,
      vlsmSnapshotRef,
      restoredTreeJson,
      setRestoredTreeJson,
      restoredVlsmJson,
      setRestoredVlsmJson,
      shareCurrentState,
      exportModalOpen,
      exportModalTitle,
      exportModalItems,
      exportModalVpcCidr,
      openExportModal,
      closeExportModal,
    }),
    [
      activeTab,
      targetCidr,
      setTargetCidr,
      applySmartInput,
      hostMode,
      setHostMode,
      theme,
      toggleTheme,
      history,
      clearHistory,
      bookmarks,
      addBookmark,
      removeBookmark,
      copyText,
      notify,
      toasts,
      pendingTreeFromVlsm,
      restoredTreeJson,
      restoredVlsmJson,
      shareCurrentState,
      exportModalOpen,
      exportModalTitle,
      exportModalItems,
      exportModalVpcCidr,
      openExportModal,
      closeExportModal,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp 必须在 AppProvider 内使用');
  }
  return ctx;
}
