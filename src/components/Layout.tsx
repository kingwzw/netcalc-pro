import {
  Binary,
  Bookmark,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileCode2,
  GitBranch,
  History,
  Layers,
  Moon,
  Network,
  PanelLeft,
  Share2,
  ShieldAlert,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';
import { formatCidrBlock, parseSmartInput } from '@/core';
import { useApp, type NavTabId } from '@/context/AppContext';

interface NavItem {
  id: NavTabId;
  label: string;
  shortDesc: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'inspector', label: '子网查算与位图', shortDesc: '属性 · RFC · 位翻转', shortcut: 'Alt+1', icon: Binary },
  { id: 'fixed', label: '定长等分拆分', shortDesc: 'O(1) 亿级虚拟列表', shortcut: 'Alt+2', icon: Layers },
  { id: 'vlsm', label: 'VLSM 规划', shortDesc: '变长最优 · 碎片回收', shortcut: 'Alt+3', icon: Network },
  { id: 'tree', label: '交互式子网树', shortDesc: 'Split / Join · 备注', shortcut: 'Alt+4', icon: GitBranch },
  { id: 'governance', label: '路由与地址治理', shortDesc: '聚合 · 冲突 · 差集', shortcut: 'Alt+5', icon: ShieldAlert },
  { id: 'batch', label: '批量与配置导出', shortDesc: '脏文本 · 多厂商模板', shortcut: 'Alt+6', icon: FileCode2 },
  { id: 'ipv6', label: 'IPv6 专项工具', shortDesc: 'EUI-64 · ULA · NAT64', shortcut: 'Alt+7', icon: Cpu },
];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    activeTab,
    setActiveTab,
    targetCidr,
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
    shareCurrentState,
    toasts,
    notify,
  } = useApp();

  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<'history' | 'bookmarks'>('history');
  const [inputValue, setInputValue] = useState(formatCidrBlock(targetCidr));
  const [bookmarkName, setBookmarkName] = useState('');
  const [shareCopied, setShareCopied] = useState(false);

  const handleShareClick = async () => {
    await shareCurrentState();
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 1600);
  };

  // 当主网段被位图翻转、预设或 URL 分享更新时，同步顶部输入框显示
  useEffect(() => {
    setInputValue(formatCidrBlock(targetCidr));
  }, [targetCidr]);

  // 实时智能解析预检徽章
  const livePreview = useMemo(() => {
    const trimmed = inputValue.trim();
    if (!trimmed) return null;
    try {
      const res = parseSmartInput(trimmed);
      return { ok: true as const, res };
    } catch (err) {
      return { ok: false as const, message: err instanceof Error ? err.message : '无法解析' };
    }
  }, [inputValue]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = applySmartInput(inputValue);
      if (res.warning) {
        notify(res.warning, 'info');
      } else {
        notify(`已载入 ${formatCidrBlock(res.primaryCidr)}`, 'success');
      }
      if (res.kind === 'range' && res.cidrs.length > 1) {
        setActiveTab('governance');
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : '输入格式无效', 'error');
    }
  };

  const quickLoadCidr = (raw: string) => {
    setInputValue(raw);
    try {
      applySmartInput(raw);
      setDrawerOpen(false);
    } catch {
      notify('载入失败', 'error');
    }
  };

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50 text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
      {/* 左侧可折叠侧边栏 */}
      <aside
        className={`flex shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 dark:border-slate-800/90 dark:bg-[#0F172A] ${
          collapsed ? 'w-[68px]' : 'w-60'
        }`}
      >
        {/* Brand */}
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-3.5 dark:border-slate-800">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-md shadow-cyan-500/20">
                <Network className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                  NetCalc Pro
                </div>
                <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                  IPv4 / IPv6 工作台
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            title={collapsed ? '展开侧边栏' : '折叠侧边栏'}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer mx-auto"
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        {/* 导航菜单 */}
        <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                title={`${item.label} (${item.shortcut})`}
                className={`group flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-cyan-500/12 text-cyan-700 ring-1 ring-cyan-500/30 dark:bg-cyan-500/15 dark:text-cyan-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-cyan-600 dark:text-cyan-400' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200'
                  }`}
                />
                {!collapsed && (
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold">{item.label}</span>
                      <span className="font-mono text-[10px] opacity-40">{item.shortcut}</span>
                    </div>
                    <div className="truncate text-[10px] opacity-70">{item.shortDesc}</div>
                  </div>
                )}
              </button>
            );
          })}
        </nav>

        {/* 侧栏底部状态 */}
        {!collapsed && (
          <div className="border-t border-slate-200 p-3 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <div className="flex items-center justify-between">
              <span>当前主网段</span>
              <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-700 dark:text-cyan-300">
                IPv{targetCidr.version}
              </span>
            </div>
            <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
              {formatCidrBlock(targetCidr)}
            </div>
            <div className="mt-1.5 text-[10px] opacity-70">
              纯本地 128-bit BigInt 引擎 · 零数据上传
            </div>
          </div>
        )}
      </aside>

      {/* 右侧主区域 */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* 顶部万能智能栏 */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-sm dark:border-slate-800 dark:bg-[#0F172A]/90">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <PanelLeft
              onClick={() => setCollapsed((c) => !c)}
              className="h-4 w-4 shrink-0 text-slate-400 hover:text-slate-600 md:hidden cursor-pointer"
            />
            <form onSubmit={handleSubmit} className="relative flex min-w-0 max-w-2xl flex-1 items-center">
              <input
                ref={smartInputRef}
                type="text"
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="万能输入：10.10.1.5/22、192.168.1.1 255.255.252.0、10.0.0.1-10.0.0.255、2001:db8::/48 (Ctrl+K)"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 py-1.5 pl-3 pr-44 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20 dark:border-slate-700 dark:bg-slate-950/90 dark:text-slate-100"
              />
              <div className="pointer-events-none absolute right-14 hidden items-center sm:flex">
                {livePreview?.ok ? (
                  <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                    {livePreview.res.badgeLabel}
                  </span>
                ) : livePreview && !livePreview.ok ? (
                  <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-700 dark:text-rose-300">
                    格式待修正
                  </span>
                ) : null}
              </div>
              <button
                type="submit"
                className="absolute right-1.5 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-cyan-500 cursor-pointer"
              >
                计算
              </button>
            </form>
          </div>

          {/* 右侧快捷控制 */}
          <div className="flex shrink-0 items-center gap-1.5">
            {/* RFC / 传统口径切换 */}
            <div
              className="hidden items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] lg:flex dark:border-slate-700 dark:bg-slate-950"
              title="切换 /31 与 /127 可用主机数计算口径"
            >
              <button
                type="button"
                onClick={() => setHostMode('rfc')}
                className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                  hostMode === 'rfc'
                    ? 'bg-white text-cyan-700 shadow-xs dark:bg-slate-800 dark:text-cyan-300'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                现代 RFC
              </button>
              <button
                type="button"
                onClick={() => setHostMode('classic')}
                className={`rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                  hostMode === 'classic'
                    ? 'bg-white text-amber-700 shadow-xs dark:bg-slate-800 dark:text-amber-300'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                传统教材
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setDrawerTab('history');
                setDrawerOpen(true);
              }}
              title="历史记录与方案收藏"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <History className="h-3.5 w-3.5" />
              <span className="hidden xl:inline">历史</span>
            </button>

            <button
              type="button"
              onClick={() => void handleShareClick()}
              title="生成 URL 分享链接并复制"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {shareCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-500" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              <span className="hidden xl:inline">{shareCopied ? '已复制' : '分享'}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              title={theme === 'dark' ? '切换为亮色主题' : '切换为暗色主题'}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* 工作台内容滚动区 */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-5">
          <div className="mx-auto max-w-[1440px]">{children}</div>
        </main>
      </div>

      {/* 历史与收藏抽屉 */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-slate-950/50 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-sm flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDrawerTab('history')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    drawerTab === 'history'
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <History className="h-3.5 w-3.5" />
                  历史 ({history.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerTab('bookmarks')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    drawerTab === 'bookmarks'
                      ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Bookmark className="h-3.5 w-3.5" />
                  收藏 ({bookmarks.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3">
              {drawerTab === 'history' ? (
                <div className="space-y-2">
                  {history.length > 0 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={clearHistory}
                        className="inline-flex items-center gap-1 text-[11px] text-rose-500 hover:underline cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        清空历史
                      </button>
                    </div>
                  )}
                  {history.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-400">
                      暂无查询历史，在顶部输入网段回车即可自动记录
                    </p>
                  ) : (
                    history.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => quickLoadCidr(item.cidr)}
                        className="block w-full rounded-lg border border-slate-200 p-2.5 text-left hover:border-cyan-500/50 hover:bg-cyan-500/5 dark:border-slate-800 cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                            {item.cidr}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {item.badge}
                          </span>
                        </div>
                        <div className="mt-1 truncate text-[10px] text-slate-400">
                          原始输入：{item.input}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <div className="space-y-3">
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      addBookmark(bookmarkName, targetCidr);
                      setBookmarkName('');
                    }}
                    className="flex gap-1.5"
                  >
                    <input
                      type="text"
                      value={bookmarkName}
                      onChange={(e) => setBookmarkName(e.target.value)}
                      placeholder={`收藏当前 ${formatCidrBlock(targetCidr)}`}
                      className="flex-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-cyan-500 cursor-pointer"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      收藏
                    </button>
                  </form>
                  {bookmarks.length === 0 ? (
                    <p className="py-6 text-center text-xs text-slate-400">
                      暂无收藏方案
                    </p>
                  ) : (
                    bookmarks.map((bm) => (
                      <div
                        key={bm.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2.5 dark:border-slate-800"
                      >
                        <button
                          type="button"
                          onClick={() => quickLoadCidr(bm.cidr)}
                          className="min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                            {bm.name}
                          </div>
                          <div className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                            {bm.cidr}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBookmark(bm.id)}
                          className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 全局 Toast 轻提示 */}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`rounded-xl border px-3.5 py-2 text-xs font-medium shadow-lg backdrop-blur-sm ${
              t.tone === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                : t.tone === 'error'
                ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
                : t.tone === 'warning'
                ? 'border-amber-500/40 bg-amber-950/90 text-amber-100'
                : 'border-cyan-500/40 bg-slate-900/95 text-cyan-100'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
