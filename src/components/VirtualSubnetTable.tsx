import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  analyzeIpv4,
  analyzeIpv6,
  formatBigIntCount,
  parseIpv4,
  parseIpv6,
  type FixedSubnetSpace,
  type HostCountMode,
} from '@/core';
import { CopyableValue } from './CopyableValue';

interface VirtualSubnetTableProps {
  space: FixedSubnetSpace;
  hostMode: HostCountMode;
  onExportSlice: (startIndex: bigint, count: number) => void;
}

const ROW_HEIGHT = 42;
const VIEWPORT_HEIGHT = 500;
const VISIBLE_ROWS = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + 2;
const MAX_VIRTUAL_SCROLL_HEIGHT = 800_000;

/**
 * 面向 BigInt 超大规模子网空间的 O(1) 虚拟滚动表格
 * 即使面对 IPv6 /32 -> /64 的 42.9 亿个子网，内存占用恒为 O(1)，瞬时跳转零卡顿
 */
export function VirtualSubnetTable({
  space,
  hostMode,
  onExportSlice,
}: VirtualSubnetTableProps) {
  const [startIndex, setStartIndex] = useState<bigint>(0n);
  const [jumpInput, setJumpInput] = useState('0');
  const [locateInput, setLocateInput] = useState('');
  const [highlightIndex, setHighlightIndex] = useState<bigint | null>(null);
  const [locateMsg, setLocateMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const syncingRef = useRef(false);

  // 当父网段或目标前缀变化时重置滚动位置
  useEffect(() => {
    setStartIndex(0n);
    setJumpInput('0');
    setHighlightIndex(null);
    setLocateMsg(null);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [space.parent.network, space.parent.prefix, space.targetPrefix]);

  const maxStartIndex = useMemo(() => {
    const visibleBig = BigInt(Math.max(1, Math.floor(VIEWPORT_HEIGHT / ROW_HEIGHT)));
    return space.totalCount > visibleBig ? space.totalCount - visibleBig : 0n;
  }, [space.totalCount]);

  // 小规模使用真实像素高度；大规模映射到有界虚拟滚动条
  const useBoundedScale = useMemo(() => {
    const natural = space.totalCount * BigInt(ROW_HEIGHT);
    return natural > BigInt(MAX_VIRTUAL_SCROLL_HEIGHT);
  }, [space.totalCount]);

  const virtualTotalHeight = useMemo(() => {
    if (!useBoundedScale) {
      return Number(space.totalCount) * ROW_HEIGHT;
    }
    return MAX_VIRTUAL_SCROLL_HEIGHT;
  }, [useBoundedScale, space.totalCount]);

  const maxScrollTop = Math.max(0, virtualTotalHeight - VIEWPORT_HEIGHT);

  const syncScrollBarToIndex = (idx: bigint) => {
    const el = scrollRef.current;
    if (!el || maxStartIndex === 0n) return;
    syncingRef.current = true;
    if (!useBoundedScale) {
      el.scrollTop = Number(idx) * ROW_HEIGHT;
    } else {
      const ratio = (idx * 1_000_000n) / maxStartIndex;
      el.scrollTop = (Number(ratio) / 1_000_000) * maxScrollTop;
    }
    window.requestAnimationFrame(() => {
      syncingRef.current = false;
    });
  };

  const handleScroll = () => {
    if (syncingRef.current) return;
    const el = scrollRef.current;
    if (!el || maxStartIndex === 0n) return;
    if (!useBoundedScale) {
      const idx = BigInt(Math.floor(el.scrollTop / ROW_HEIGHT));
      const clamped = idx > maxStartIndex ? maxStartIndex : idx;
      setStartIndex(clamped);
      setJumpInput(clamped.toString());
    } else {
      const ratio = maxScrollTop > 0 ? el.scrollTop / maxScrollTop : 0;
      const scaled = BigInt(Math.round(ratio * 1_000_000));
      const idx = (maxStartIndex * scaled) / 1_000_000n;
      setStartIndex(idx);
      setJumpInput(idx.toString());
    }
  };

  const jumpToIndex = (rawIdx: bigint) => {
    const clamped = rawIdx < 0n ? 0n : rawIdx > maxStartIndex ? maxStartIndex : rawIdx;
    setStartIndex(clamped);
    setJumpInput(clamped.toString());
    syncScrollBarToIndex(clamped);
  };

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const cleaned = jumpInput.replace(/[,\s_]/g, '');
      const idx = BigInt(cleaned);
      if (idx < 0n || idx >= space.totalCount) {
        setLocateMsg({
          text: `索引越界：有效范围 0 ~ ${(space.totalCount - 1n).toString()}`,
          ok: false,
        });
        return;
      }
      setHighlightIndex(idx);
      jumpToIndex(idx);
      setLocateMsg({ text: `已定位至子网 #${formatBigIntCount(idx)}`, ok: true });
    } catch {
      setLocateMsg({ text: '请输入合法的非负整数索引', ok: false });
    }
  };

  const handleLocateIp = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = locateInput.trim();
    if (!raw) return;
    try {
      const ipVal = space.parent.version === 4 ? parseIpv4(raw) : parseIpv6(raw).value;
      const hit = space.locateIp(ipVal);
      if (!hit) {
        setLocateMsg({ text: `地址 ${raw} 不属于当前父网段`, ok: false });
        setHighlightIndex(null);
        return;
      }
      setHighlightIndex(hit.index);
      jumpToIndex(hit.index);
      setLocateMsg({
        text: `已定位：${raw} 属于子网 #${formatBigIntCount(hit.index)}`,
        ok: true,
      });
    } catch (err) {
      setLocateMsg({
        text: err instanceof Error ? err.message : 'IP 格式无效',
        ok: false,
      });
    }
  };

  const rows = useMemo(() => {
    return space.slice(startIndex, VISIBLE_ROWS).map(({ index, block }) => {
      const detail =
        block.version === 4
          ? analyzeIpv4(block.network, block.prefix, hostMode)
          : analyzeIpv6(block.network, block.prefix, hostMode);
      return { index, detail };
    });
  }, [space, startIndex, hostMode]);

  return (
    <div className="space-y-3">
      {/* 控制工具栏：索引跳转、IP 定位、翻页、导出 */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleJumpSubmit} className="flex items-center gap-1.5">
            <label className="text-xs text-slate-500 dark:text-slate-400">跳转索引</label>
            <input
              type="text"
              value={jumpInput}
              onChange={(e) => setJumpInput(e.target.value)}
              className="w-28 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              placeholder="0"
            />
            <button
              type="submit"
              className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              跳转
            </button>
          </form>

          <form onSubmit={handleLocateIp} className="flex items-center gap-1.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={locateInput}
                onChange={(e) => setLocateInput(e.target.value)}
                placeholder={
                  space.parent.version === 4 ? '输入 IP 瞬时定位子网' : '如 2001:db8:f:4240::1'
                }
                className="w-52 rounded-md border border-slate-300 bg-slate-50 py-1 pl-7 pr-2 font-mono text-xs text-slate-900 focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
            <button
              type="submit"
              className="rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-cyan-500 cursor-pointer"
            >
              定位 IP
            </button>
          </form>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => jumpToIndex(startIndex - 10n)}
            disabled={startIndex === 0n}
            className="inline-flex items-center rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            上页
          </button>
          <button
            type="button"
            onClick={() => jumpToIndex(startIndex + 10n)}
            disabled={startIndex >= maxStartIndex}
            className="inline-flex items-center rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
          >
            下页
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onExportSlice(startIndex, Math.min(256, Number(space.totalCount - startIndex > 256n ? 256n : space.totalCount - startIndex)))}
            className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1 text-xs font-medium text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            导出当前区间
          </button>
        </div>
      </div>

      {locateMsg && (
        <div
          className={`rounded-lg border px-3 py-1.5 text-xs ${
            locateMsg.ok
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {locateMsg.text}
        </div>
      )}

      {/* 虚拟滚动表格 */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
        {/* 表头 */}
        <div className="grid grid-cols-12 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
          <div className="col-span-2">索引 #</div>
          <div className="col-span-3">子网 CIDR</div>
          <div className="col-span-4">可用主机范围 / 末地址</div>
          <div className="col-span-3 text-right">
            {space.parent.version === 4 ? '掩码 / 可用数' : '总地址数'}
          </div>
        </div>

        {/* 滚动体 */}
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          style={{ height: VIEWPORT_HEIGHT }}
          className="relative overflow-y-auto"
        >
          <div style={{ height: virtualTotalHeight, position: 'relative' }}>
            <div
              className="sticky left-0 right-0 top-0"
              style={{ width: '100%' }}
            >
              {rows.map(({ index, detail }) => {
                const isHit = highlightIndex === index;
                return (
                  <div
                    key={index.toString()}
                    style={{ height: ROW_HEIGHT }}
                    className={`grid grid-cols-12 items-center border-b border-slate-100 px-3 text-xs transition-colors dark:border-slate-800/70 ${
                      isHit
                        ? 'bg-cyan-500/15 ring-1 ring-inset ring-cyan-500/50'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="col-span-2 font-mono text-slate-500 dark:text-slate-400 truncate">
                      #{formatBigIntCount(index)}
                    </div>
                    <div className="col-span-3 min-w-0">
                      <CopyableValue
                        value={detail.cidr}
                        className="font-semibold text-cyan-700 dark:text-cyan-300"
                      />
                    </div>
                    <div className="col-span-4 min-w-0 font-mono text-slate-600 dark:text-slate-300 truncate">
                      {detail.firstUsable && detail.lastUsable
                        ? `${detail.firstUsable} – ${detail.lastUsable}`
                        : '无可用主机（传统 /31）'}
                    </div>
                    <div className="col-span-3 text-right font-mono text-slate-600 dark:text-slate-300 truncate">
                      {detail.version === 4
                        ? `${detail.mask} · ${formatBigIntCount(detail.usableHosts)}`
                        : formatBigIntCount(detail.totalAddresses, true)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
          <span>
            当前窗口：#{formatBigIntCount(startIndex)} ~ #
            {formatBigIntCount(
              startIndex + BigInt(rows.length > 0 ? rows.length - 1 : 0)
            )}{' '}
            / 共 {formatBigIntCount(space.totalCount, true)} 个子网
          </span>
          <span>
            {useBoundedScale
              ? '已启用 O(1) 有界虚拟滚动引擎（零内存展开）'
              : '精确像素虚拟列表'}
          </span>
        </div>
      </div>
    </div>
  );
}
