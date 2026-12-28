import { Layers } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { VirtualSubnetTable } from '@/components/VirtualSubnetTable';
import {
  blockToExportItem,
  createFixedSubnetSpace,
  createIpv6Block,
  formatBigIntCount,
  formatCidrBlock,
  parseIpv6,
} from '@/core';
import { useApp } from '@/context/AppContext';

export function FixedSubnetPage() {
  const { targetCidr, setTargetCidr, hostMode, openExportModal, notify } = useApp();
  const maxBits = targetCidr.version === 4 ? 32 : 128;

  const defaultTargetPrefix = useMemo(() => {
    if (targetCidr.version === 4) {
      return Math.min(32, targetCidr.prefix + 2);
    }
    if (targetCidr.prefix < 64) return 64;
    return Math.min(128, targetCidr.prefix + 4);
  }, [targetCidr.version, targetCidr.prefix]);

  const [targetPrefix, setTargetPrefix] = useState<number>(defaultTargetPrefix);

  useEffect(() => {
    setTargetPrefix((prev) => {
      if (prev < targetCidr.prefix || prev > maxBits) {
        return defaultTargetPrefix;
      }
      return prev;
    });
  }, [targetCidr.prefix, maxBits, defaultTargetPrefix]);

  const safeTargetPrefix = Math.min(maxBits, Math.max(targetCidr.prefix, targetPrefix));

  const space = useMemo(() => {
    return createFixedSubnetSpace(targetCidr, safeTargetPrefix);
  }, [targetCidr, safeTargetPrefix]);

  const hostsPerSubnet = useMemo(() => {
    const hBits = maxBits - safeTargetPrefix;
    if (targetCidr.version === 4) {
      if (safeTargetPrefix === 32) return 1n;
      if (safeTargetPrefix === 31) return hostMode === 'rfc' ? 2n : 0n;
      return (1n << BigInt(hBits)) - 2n;
    }
    return 1n << BigInt(hBits);
  }, [targetCidr.version, maxBits, safeTargetPrefix, hostMode]);

  const handleMinCountChange = (valStr: string) => {
    const num = Number(valStr);
    if (!Number.isFinite(num) || num < 1) return;
    const neededBits = Math.ceil(Math.log2(num));
    const nextPrefix = Math.min(maxBits, targetCidr.prefix + neededBits);
    setTargetPrefix(nextPrefix);
  };

  const handleDemoV6Large = () => {
    const blk = createIpv6Block(parseIpv6('2001:db8::').value, 32);
    setTargetCidr(blk, true, '2001:db8::/32', 'IPv6 /32 超大示例');
    setTargetPrefix(64);
    notify('已载入 2001:db8::/32 → /64（共 42.9 亿个子网，O(1) 实时访问）', 'info');
  };

  const handleExportSlice = (startIndex: bigint, count: number) => {
    const items = space.slice(startIndex, count).map(({ index, block }) =>
      blockToExportItem(block, hostMode, { label: `Subnet-${index.toString()}` })
    );
    openExportModal(
      items,
      `导出定长拆分（#${formatBigIntCount(startIndex)} 起，共 ${items.length} 条）`,
      formatCidrBlock(targetCidr)
    );
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-400">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                定长等分拆分（O(1) 虚拟列表）
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                父网段 <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-400">{formatCidrBlock(targetCidr)}</span>
                {' · '}按数学公式瞬时计算任意索引，支持几十亿级 IPv6 子网零卡顿定位
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDemoV6Large}
            className="rounded-lg border border-purple-500/40 bg-purple-500/10 px-3 py-1.5 text-xs font-medium text-purple-700 hover:bg-purple-500/20 dark:text-purple-300 cursor-pointer"
          >
            一键体验：IPv6 /32 → /64（42.9 亿子网）
          </button>
        </div>

        {/* 参数控制区 */}
        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-100 pt-4 md:grid-cols-3 dark:border-slate-800">
          <div className="md:col-span-2 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                目标子网前缀：
                <span className="ml-1 font-mono text-sm font-bold text-cyan-600 dark:text-cyan-400">
                  /{safeTargetPrefix}
                </span>
                <span className="ml-2 text-slate-400">
                  （借位 {space.borrowedBits} bit）
                </span>
              </span>
              <span className="font-mono text-xs text-slate-500">
                /{targetCidr.prefix} ~ /{maxBits}
              </span>
            </div>
            <input
              type="range"
              min={targetCidr.prefix}
              max={maxBits}
              value={safeTargetPrefix}
              onChange={(e) => setTargetPrefix(Number(e.target.value))}
              className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cyan-500 dark:bg-slate-800"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
              或输入最少需要的子网数量
              <input
                type="number"
                min={1}
                placeholder="例如：16"
                onChange={(e) => handleMinCountChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>
        </div>

        {/* 摘要指标 */}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatBox label="总子网数量" value={formatBigIntCount(space.totalCount, true)} accent />
          <StatBox label="每子网步长（总地址）" value={formatBigIntCount(space.step, true)} />
          <StatBox label="每子网可用主机" value={formatBigIntCount(hostsPerSubnet, true)} />
          <StatBox label="新增借位" value={`${space.borrowedBits} bit`} />
        </div>
      </div>

      <VirtualSubnetTable
        space={space}
        hostMode={hostMode}
        onExportSlice={handleExportSlice}
      />
    </div>
  );
}

function StatBox({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
      <div
        className={`mt-0.5 truncate font-mono text-sm font-bold ${
          accent ? 'text-cyan-700 dark:text-cyan-300' : 'text-slate-900 dark:text-slate-100'
        }`}
      >
        {value}
      </div>
    </div>
  );
}
