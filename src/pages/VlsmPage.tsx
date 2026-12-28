import {
  AlertTriangle,
  Download,
  GitBranch,
  Network,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CopyableValue } from '@/components/CopyableValue';
import {
  VLSM_PRESETS,
  bigIntPercent,
  blockToExportItem,
  buildTreeFromVlsm,
  formatBigIntCount,
  formatCidrBlock,
  parseSmartInput,
  planVlsm,
  type CidrBlock,
  type VlsmRequirement,
} from '@/core';
import { useApp } from '@/context/AppContext';

const COLOR_POOL = ['#06b6d4', '#10b981', '#6366f1', '#f59e0b', '#ec4899', '#8b5cf6', '#14b8a6', '#3b82f6'];

export function VlsmPage() {
  const {
    hostMode,
    setActiveTab,
    setTargetCidr,
    setPendingTreeFromVlsm,
    openExportModal,
    vlsmSnapshotRef,
    restoredVlsmJson,
    setRestoredVlsmJson,
    notify,
  } = useApp();

  const [parentInput, setParentInput] = useState(VLSM_PRESETS[0]!.parentCidr);
  const [requirements, setRequirements] = useState<VlsmRequirement[]>(VLSM_PRESETS[0]!.requirements);

  // 从分享链接还原 VLSM 快照
  useEffect(() => {
    if (!restoredVlsmJson) return;
    try {
      const parsed = JSON.parse(restoredVlsmJson) as {
        parentCidr: string;
        requirements: VlsmRequirement[];
      };
      if (parsed.parentCidr && Array.isArray(parsed.requirements)) {
        setParentInput(parsed.parentCidr);
        setRequirements(parsed.requirements);
      }
    } catch {
      // ignore
    } finally {
      setRestoredVlsmJson(null);
    }
  }, [restoredVlsmJson, setRestoredVlsmJson]);

  // 同步快照供 URL 分享使用
  useEffect(() => {
    vlsmSnapshotRef.current = { parentCidr: parentInput, requirements };
  }, [parentInput, requirements, vlsmSnapshotRef]);

  const parsedParent = useMemo<{ ok: true; block: CidrBlock } | { ok: false; error: string }>(() => {
    try {
      return { ok: true, block: parseSmartInput(parentInput).primaryCidr };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '父网段格式无效' };
    }
  }, [parentInput]);

  const plan = useMemo(() => {
    if (!parsedParent.ok) return null;
    return planVlsm(parsedParent.block, requirements, hostMode);
  }, [parsedParent, requirements, hostMode]);

  const loadPreset = (presetId: string) => {
    const preset = VLSM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setParentInput(preset.parentCidr);
    setRequirements(preset.requirements.map((r) => ({ ...r })));
    try {
      setTargetCidr(parseSmartInput(preset.parentCidr).primaryCidr);
    } catch {
      // ignore
    }
    notify(`已载入预设「${preset.name}」`, 'success');
  };

  const addRequirement = () => {
    const isV6 = parsedParent.ok && parsedParent.block.version === 6;
    const idx = requirements.length;
    setRequirements((prev) => [
      ...prev,
      {
        id: `r_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: `新业务子网-${idx + 1}`,
        hostCount: isV6 ? undefined : 60,
        targetPrefix: isV6 ? Math.min(128, (parsedParent.ok ? parsedParent.block.prefix : 48) + 8) : undefined,
        growthPercent: 0,
        vlan: String(100 + idx * 10),
        color: COLOR_POOL[idx % COLOR_POOL.length],
      },
    ]);
  };

  const updateReq = (id: string, patch: Partial<VlsmRequirement>) => {
    setRequirements((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeReq = (id: string) => {
    setRequirements((prev) => prev.filter((r) => r.id !== id));
  };

  const handleSendToTree = () => {
    if (!plan) return;
    const root = buildTreeFromVlsm(plan.parent, plan.allocations);
    setTargetCidr(plan.parent);
    setPendingTreeFromVlsm(root);
    setActiveTab('tree');
    notify('已将 VLSM 结果转为交互式子网树，可继续 Split / Join 微调', 'success');
  };

  const handleExport = () => {
    if (!plan) return;
    const items = plan.allocations
      .filter((a) => !a.overflow && a.block !== null)
      .map((a) =>
        blockToExportItem(a.block!, hostMode, {
          label: a.requirement.name,
          vlan: a.requirement.vlan,
          note: `VLSM 需求 ${a.effectiveHosts.toString()}`,
        })
      );
    openExportModal(items, '导出 VLSM 规划配置', formatCidrBlock(plan.parent));
  };

  const isV6 = parsedParent.ok && parsedParent.block.version === 6;

  return (
    <div className="space-y-4">
      {/* 顶部配置与预设 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <Network className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                VLSM 变长子网最优规划
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Largest-First 自然边界对齐 · 支持增长预留 % · 自动汇总剩余空闲碎片
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSendToTree}
              disabled={!plan}
              className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-500/20 disabled:opacity-40 dark:text-indigo-300 cursor-pointer"
            >
              <GitBranch className="h-3.5 w-3.5" />
              转入子网树微调
            </button>
            <button
              type="button"
              onClick={handleExport}
              disabled={!plan}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              导出配置
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
          <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
            总地址池（Parent CIDR）
            <input
              type="text"
              value={parentInput}
              onChange={(e) => setParentInput(e.target.value)}
              className="mt-1 block w-60 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 font-mono text-xs focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
              <Sparkles className="h-3 w-3" />
              实战预设：
            </span>
            {VLSM_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => loadPreset(p.id)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-cyan-500/40 hover:bg-cyan-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
              >
                {p.name}
              </button>
            ))}
          </div>
        </div>

        {!parsedParent.ok && (
          <div className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
            {parsedParent.error}
          </div>
        )}
      </div>

      {/* 空间占用可视化进度条 */}
      {plan && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              地址空间分布（已分配 {plan.utilizationPercent}% · 剩余 {formatBigIntCount(plan.remainingSpace, true)} 地址）
            </span>
            {plan.hasOverflow && (
              <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 font-medium text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-3.5 w-3.5" />
                存在超出总地址池的需求！
              </span>
            )}
          </div>
          <div className="flex h-5 w-full overflow-hidden rounded-lg bg-slate-200/80 dark:bg-slate-800">
            {plan.allocations
              .filter((a) => !a.overflow && a.block !== null)
              .map((a, idx) => {
                const pct = bigIntPercent(a.totalAddresses, plan.totalSpace);
                if (pct < 0.2) return null;
                return (
                  <div
                    key={a.requirement.id}
                    title={`${a.requirement.name} (${formatCidrBlock(a.block!)}) · ${pct}%`}
                    style={{
                      width: `${pct}%`,
                      backgroundColor: a.requirement.color ?? COLOR_POOL[idx % COLOR_POOL.length],
                    }}
                    className="h-full border-r border-white/25 transition-all"
                  />
                );
              })}
          </div>
        </div>
      )}

      {/* 需求编辑与分配结果 */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* 左侧：需求编辑 */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              子网需求清单 ({requirements.length})
            </h2>
            <button
              type="button"
              onClick={addRequirement}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              添加需求
            </button>
          </div>
          <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
            {requirements.map((req, idx) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-950/60"
              >
                <span
                  className="h-3 w-3 shrink-0 rounded-full"
                  style={{ backgroundColor: req.color ?? COLOR_POOL[idx % COLOR_POOL.length] }}
                />
                <input
                  type="text"
                  value={req.name}
                  onChange={(e) => updateReq(req.id, { name: e.target.value })}
                  className="min-w-[110px] flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  placeholder="业务名称"
                />
                {isV6 ? (
                  <label className="flex items-center gap-1 text-[11px] text-slate-500">
                    /
                    <input
                      type="number"
                      min={parsedParent.ok ? parsedParent.block.prefix : 0}
                      max={128}
                      value={req.targetPrefix ?? 64}
                      onChange={(e) =>
                        updateReq(req.id, { targetPrefix: Number(e.target.value) || 64 })
                      }
                      className="w-14 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                    />
                  </label>
                ) : (
                  <>
                    <input
                      type="number"
                      min={1}
                      value={req.hostCount ?? 0}
                      onChange={(e) =>
                        updateReq(req.id, { hostCount: Number(e.target.value) || 0 })
                      }
                      className="w-20 rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      title="所需可用主机数"
                      placeholder="主机数"
                    />
                    <label className="flex items-center gap-0.5 text-[11px] text-slate-500" title="增长预留百分比">
                      +
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={req.growthPercent ?? 0}
                        onChange={(e) =>
                          updateReq(req.id, { growthPercent: Number(e.target.value) || 0 })
                        }
                        className="w-12 rounded border border-slate-300 bg-white px-1 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                      />
                      %
                    </label>
                  </>
                )}
                <input
                  type="text"
                  value={req.vlan ?? ''}
                  onChange={(e) => updateReq(req.id, { vlan: e.target.value })}
                  className="w-14 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                  placeholder="VLAN"
                />
                <button
                  type="button"
                  onClick={() => removeReq(req.id)}
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 右侧：分配结果表 + 剩余碎片 */}
        <div className="space-y-4 xl:col-span-7">
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">业务 / VLAN</th>
                    <th className="px-3 py-2.5 font-semibold">分配 CIDR</th>
                    <th className="px-3 py-2.5 font-semibold text-right">实际需求</th>
                    <th className="px-3 py-2.5 font-semibold text-right">可用容量</th>
                    <th className="px-3 py-2.5 font-semibold text-right">利用率</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {plan?.allocations.map((a) => (
                    <tr
                      key={a.requirement.id}
                      className={a.overflow ? 'bg-rose-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'}
                    >
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: a.requirement.color ?? '#06b6d4' }}
                          />
                          <span className="font-medium text-slate-800 dark:text-slate-100">
                            {a.requirement.name}
                          </span>
                          {a.requirement.vlan && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-500 dark:bg-slate-800">
                              V{a.requirement.vlan}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        {a.overflow || !a.block ? (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            空间不足 (需 /{a.assignedPrefix})
                          </span>
                        ) : (
                          <CopyableValue
                            value={formatCidrBlock(a.block)}
                            className="font-semibold text-cyan-700 dark:text-cyan-300"
                          />
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                        {isV6 && a.requirement.targetPrefix !== undefined
                          ? `/${a.requirement.targetPrefix}`
                          : formatBigIntCount(a.effectiveHosts)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-slate-600 dark:text-slate-300">
                        {formatBigIntCount(a.usableHosts, true)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        {a.efficiency === null ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <span
                            className={
                              a.efficiency >= 70
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : a.efficiency >= 40
                                ? 'text-amber-600 dark:text-amber-400'
                                : 'text-rose-500'
                            }
                          >
                            {a.efficiency}%
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* 剩余空闲 CIDR 碎片汇总 */}
          {plan && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  剩余空闲地址块（{plan.remainingBlocks.length} 段最优聚合 CIDR）
                </span>
                <span className="font-mono text-slate-400">
                  合计 {formatBigIntCount(plan.remainingSpace, true)} 地址
                </span>
              </div>
              {plan.remainingBlocks.length === 0 ? (
                <div className="text-xs text-slate-400">地址池已 100% 分配完毕</div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {plan.remainingBlocks.map((b, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                    >
                      <CopyableValue
                        value={formatCidrBlock(b)}
                        className="text-slate-600 dark:text-slate-300"
                        showIcon={false}
                      />
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
