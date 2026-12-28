import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Layers,
  MinusCircle,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CopyableValue } from '@/components/CopyableValue';
import {
  GOVERNANCE_CONFLICT_SAMPLE,
  GOVERNANCE_EXCLUDE_BLOCK_SAMPLE,
  GOVERNANCE_EXCLUDE_POOL_SAMPLE,
  GOVERNANCE_SUMMARY_SAMPLE,
  blockToExportItem,
  detectConflicts,
  excludeSubnets,
  formatBigIntCount,
  formatCidrBlock,
  parseCidrListFromText,
  parseIpv4,
  parseIpv6,
  rangeToCidrs,
  summarizeCidrs,
  type CidrBlock,
} from '@/core';
import { useApp } from '@/context/AppContext';

type GovTab = 'summary' | 'conflict' | 'range' | 'exclude';

export function GovernancePage() {
  const { hostMode, openExportModal } = useApp();
  const [subTab, setSubTab] = useState<GovTab>('summary');

  // 超网聚合
  const [summaryText, setSummaryText] = useState(GOVERNANCE_SUMMARY_SAMPLE);
  // 冲突检测
  const [conflictText, setConflictText] = useState(GOVERNANCE_CONFLICT_SAMPLE);
  // 范围转 CIDR
  const [rangeStart, setRangeStart] = useState('10.0.0.1');
  const [rangeEnd, setRangeEnd] = useState('10.0.2.200');
  // 地址池排除
  const [poolText, setPoolText] = useState(GOVERNANCE_EXCLUDE_POOL_SAMPLE);
  const [exclText, setExclText] = useState(GOVERNANCE_EXCLUDE_BLOCK_SAMPLE);

  const summaryResult = useMemo(() => {
    const { items, errors } = parseCidrListFromText(summaryText);
    if (items.length === 0) return { ok: false as const, error: '请输入至少一条有效网段', errors };
    const versions = new Set(items.map((i) => i.block.version));
    if (versions.size > 1) {
      return { ok: false as const, error: '请勿混用 IPv4 与 IPv6，请分组聚合', errors };
    }
    const ver = items[0]!.block.version;
    return {
      ok: true as const,
      data: summarizeCidrs(ver, items.map((i) => i.block)),
      errors,
    };
  }, [summaryText]);

  const conflictResult = useMemo(() => {
    const { items, errors } = parseCidrListFromText(conflictText);
    const v4Items = items.filter((i) => i.block.version === 4);
    const v6Items = items.filter((i) => i.block.version === 6);
    const conflicts = [
      ...detectConflicts(4, v4Items),
      ...detectConflicts(6, v6Items),
    ];
    // 计算 IPv4 区间条坐标
    let v4Min = 0n;
    let v4Span = 1n;
    if (v4Items.length > 0) {
      v4Min = v4Items.reduce((m, it) => (it.block.network < m ? it.block.network : m), v4Items[0]!.block.network);
      const v4Max = v4Items.reduce((m, it) => (it.block.broadcast > m ? it.block.broadcast : m), v4Items[0]!.block.broadcast);
      v4Span = v4Max - v4Min + 1n;
    }
    return { items, v4Items, conflicts, errors, v4Min, v4Span };
  }, [conflictText]);

  const rangeResult = useMemo(() => {
    const s = rangeStart.trim();
    const e = rangeEnd.trim();
    if (!s || !e) return null;
    try {
      const sIsV6 = s.includes(':');
      const eIsV6 = e.includes(':');
      if (sIsV6 !== eIsV6) {
        return { ok: false as const, error: '起止地址协议版本必须一致' };
      }
      const startVal = sIsV6 ? parseIpv6(s).value : parseIpv4(s);
      const endVal = eIsV6 ? parseIpv6(e).value : parseIpv4(e);
      const cidrs = rangeToCidrs(sIsV6 ? 6 : 4, startVal, endVal);
      return { ok: true as const, cidrs, count: endVal - startVal + 1n };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : '范围无效' };
    }
  }, [rangeStart, rangeEnd]);

  const excludeResult = useMemo(() => {
    const pParsed = parseCidrListFromText(poolText);
    const eParsed = parseCidrListFromText(exclText);
    if (pParsed.items.length === 0) {
      return { ok: false as const, error: '请输入至少一条总地址池网段' };
    }
    const ver = pParsed.items[0]!.block.version;
    const remaining = excludeSubnets(
      ver,
      pParsed.items.map((i) => i.block),
      eParsed.items.map((i) => i.block)
    );
    const totalLeft = remaining.reduce((acc, b) => acc + (b.broadcast - b.network + 1n), 0n);
    return { ok: true as const, ver, remaining, totalLeft };
  }, [poolText, exclText]);

  const exportBlocks = (blocks: CidrBlock[], title: string) => {
    const items = blocks.map((b, i) => blockToExportItem(b, hostMode, { label: `Route-${i + 1}` }));
    openExportModal(items, title);
  };

  const tabs: Array<{ id: GovTab; label: string; icon: typeof Layers }> = [
    { id: 'summary', label: '超网聚合汇总', icon: Layers },
    { id: 'conflict', label: '冲突 / 重叠检测', icon: ShieldAlert },
    { id: 'range', label: 'IP 范围转 CIDR', icon: ArrowRight },
    { id: 'exclude', label: '地址池排除 / 差集', icon: MinusCircle },
  ];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              高级路由与地址治理
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              精确等价路由汇总 · O(n log n) 冲突扫描 · 任意 IP 范围最优 CIDR · 地址池差集运算
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-950">
            {tabs.map((t) => {
              const Icon = t.icon;
              const active = subTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSubTab(t.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-cyan-700 shadow-xs dark:bg-slate-800 dark:text-cyan-300'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 子功能 1：超网聚合 */}
      {subTab === 'summary' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                输入待汇总网段（每行一条，支持 # 注释与备注）
              </span>
              <button
                type="button"
                onClick={() => setSummaryText(GOVERNANCE_SUMMARY_SAMPLE)}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-600 hover:underline cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                填入样例
              </button>
            </div>
            <textarea
              value={summaryText}
              onChange={(e) => setSummaryText(e.target.value)}
              rows={12}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
            {summaryResult.ok ? (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <MiniStat
                    label="路由条目"
                    value={`${summaryResult.data.inputCount} → ${summaryResult.data.exactCidrs.length}`}
                    sub={`压缩 ${summaryResult.data.reductionPercent}%`}
                  />
                  <MiniStat
                    label="精确覆盖地址"
                    value={formatBigIntCount(summaryResult.data.exactAddressCount, true)}
                  />
                  <MiniStat
                    label="包围超网精准度"
                    value={`${summaryResult.data.enclosingPrecisionPercent}%`}
                    sub={
                      summaryResult.data.extraAddresses > 0n
                        ? `多出 ${formatBigIntCount(summaryResult.data.extraAddresses, true)}`
                        : '无额外溢出'
                    }
                  />
                </div>

                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      精确等价最简汇总（零地址溢出）
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        exportBlocks(summaryResult.data.exactCidrs, '导出精确汇总路由')
                      }
                      className="inline-flex items-center gap-1 rounded-md bg-cyan-500/10 px-2 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300 cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      导出
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {summaryResult.data.exactCidrs.map((b, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs"
                      >
                        <CopyableValue
                          value={formatCidrBlock(b)}
                          className="font-semibold text-emerald-700 dark:text-emerald-300"
                          showIcon={false}
                        />
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
                  <div className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                    最小公共包围超网（Single Supernet）
                  </div>
                  <div className="mt-1 flex items-center justify-between">
                    <CopyableValue
                      value={formatCidrBlock(summaryResult.data.enclosingSupernet)}
                      className="text-sm font-bold text-amber-700 dark:text-amber-200"
                    />
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      总计 {formatBigIntCount(summaryResult.data.enclosingAddressCount, true)} 地址
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                {summaryResult.error}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 子功能 2：冲突检测 */}
      {subTab === 'conflict' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70 lg:col-span-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                粘贴待排查网段列表
              </span>
              <button
                type="button"
                onClick={() => setConflictText(GOVERNANCE_CONFLICT_SAMPLE)}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-600 hover:underline cursor-pointer"
              >
                <Sparkles className="h-3 w-3" />
                填入冲突样例
              </button>
            </div>
            <textarea
              value={conflictText}
              onChange={(e) => setConflictText(e.target.value)}
              rows={13}
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70 lg:col-span-7">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                检测报告（已分析 {conflictResult.items.length} 条有效网段）
              </div>
              {conflictResult.conflicts.length === 0 ? (
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  零冲突
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  发现 {conflictResult.conflicts.length} 处冲突
                </span>
              )}
            </div>

            {conflictResult.conflicts.length > 0 && (
              <div className="max-h-60 space-y-2 overflow-y-auto pr-1">
                {conflictResult.conflicts.map((c) => {
                  const badge =
                    c.type === 'duplicate'
                      ? { label: '完全重复', cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30' }
                      : c.type === 'contains'
                      ? { label: '包含关系', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30' }
                      : { label: '边界重叠', cls: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30' };
                  return (
                    <div
                      key={c.id}
                      className={`rounded-xl border p-2.5 text-xs ${badge.cls}`}
                    >
                      <div className="flex flex-wrap items-center gap-2 font-semibold">
                        <span className="rounded bg-white/60 px-1.5 py-0.5 text-[10px] dark:bg-slate-950/60">
                          {badge.label}
                        </span>
                        <span className="font-mono">{formatCidrBlock(c.left.block)}</span>
                        <span className="opacity-60">↔</span>
                        <span className="font-mono">{formatCidrBlock(c.right.block)}</span>
                      </div>
                      <div className="mt-1 text-[11px] opacity-85">
                        {c.left.label} 与 {c.right.label} · {c.description}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 可视化区间分布条 */}
            {conflictResult.v4Items.length > 0 && (
              <div className="space-y-1.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="text-[11px] font-semibold text-slate-400">
                  IPv4 地址空间相对分布示意
                </div>
                <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                  {conflictResult.v4Items.map((it) => {
                    const leftPct =
                      Number(((it.block.network - conflictResult.v4Min) * 10000n) / conflictResult.v4Span) / 100;
                    const widthPct = Math.max(
                      1.2,
                      Number(((it.block.broadcast - it.block.network + 1n) * 10000n) / conflictResult.v4Span) / 100
                    );
                    const hasConflict = conflictResult.conflicts.some(
                      (c) => c.left.id === it.id || c.right.id === it.id
                    );
                    return (
                      <div key={it.id} className="grid grid-cols-12 items-center gap-2 text-[11px]">
                        <div className="col-span-4 truncate font-mono text-slate-600 dark:text-slate-300">
                          {formatCidrBlock(it.block)}
                        </div>
                        <div className="relative col-span-8 h-3 rounded bg-slate-200 dark:bg-slate-800 overflow-hidden">
                          <div
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            className={`absolute top-0 h-full rounded ${
                              hasConflict ? 'bg-rose-500/80' : 'bg-cyan-500/75'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 子功能 3：IP 范围转 CIDR */}
      {subTab === 'range' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
              起始 IP 地址（IPv4 或 IPv6）
              <input
                type="text"
                value={rangeStart}
                onChange={(e) => setRangeStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="text-xs font-medium text-slate-700 dark:text-slate-200">
              结束 IP 地址（同协议版本）
              <input
                type="text"
                value={rangeEnd}
                onChange={(e) => setRangeEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          {rangeResult?.ok ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  精确分解为 {rangeResult.cidrs.length} 条最少标准 CIDR（共覆盖 {formatBigIntCount(rangeResult.count, true)} 地址）
                </span>
                <button
                  type="button"
                  onClick={() => exportBlocks(rangeResult.cidrs, '导出 IP 范围拆分 CIDR')}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  导出配置
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {rangeResult.cidrs.map((c, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center rounded-lg border border-cyan-500/35 bg-cyan-500/10 px-3 py-1.5 text-xs"
                  >
                    <CopyableValue
                      value={formatCidrBlock(c)}
                      className="font-semibold text-cyan-700 dark:text-cyan-300"
                      showIcon={false}
                    />
                  </span>
                ))}
              </div>
            </div>
          ) : rangeResult ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
              {rangeResult.error}
            </div>
          ) : null}
        </div>
      )}

      {/* 子功能 4：地址池排除 / 差集 */}
      {subTab === 'exclude' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              总地址池（Base Pools）
              <textarea
                value={poolText}
                onChange={(e) => setPoolText(e.target.value)}
                rows={4}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              需要排除 / 已占用的网段（Exclusions）
              <textarea
                value={exclText}
                onChange={(e) => setExclText(e.target.value)}
                rows={6}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-slate-50 p-2.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          </div>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
            {excludeResult.ok ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    剩余可用空间（{excludeResult.remaining.length} 条最优 CIDR · 共 {formatBigIntCount(excludeResult.totalLeft, true)} 地址）
                  </span>
                  {excludeResult.remaining.length > 0 && (
                    <button
                      type="button"
                      onClick={() => exportBlocks(excludeResult.remaining, '导出排除后剩余地址池')}
                      className="inline-flex items-center gap-1 rounded-md bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300 cursor-pointer"
                    >
                      <Download className="h-3 w-3" />
                      导出
                    </button>
                  )}
                </div>
                {excludeResult.remaining.length === 0 ? (
                  <div className="text-xs text-slate-400">总地址池已全部被排除，无剩余可用空间</div>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {excludeResult.remaining.map((b, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-xs"
                      >
                        <CopyableValue
                          value={formatCidrBlock(b)}
                          className="font-semibold text-emerald-700 dark:text-emerald-300"
                          showIcon={false}
                        />
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                {excludeResult.error}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function MiniStat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60">
      <div className="text-[10px] text-slate-400">{label}</div>
      <div className="mt-0.5 truncate font-mono text-sm font-bold text-slate-900 dark:text-white">
        {value}
      </div>
      {sub && <div className="text-[10px] text-slate-400 truncate">{sub}</div>}
    </div>
  );
}
