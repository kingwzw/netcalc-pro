import {
  Download,
  GitBranch,
  Merge,
  RotateCcw,
  SplitSquareHorizontal,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { CopyableValue } from '@/components/CopyableValue';
import {
  analyzeIpv4,
  analyzeIpv6,
  blockToExportItem,
  createIpv4Block,
  createIpv6Block,
  createRootTree,
  formatBigIntCount,
  formatCidrBlock,
  getTreeLeafInfos,
  joinTreeNode,
  splitTreeNode,
  splitTreeNodeToPrefix,
  updateTreeNodeMeta,
  type SubnetTreeNode,
} from '@/core';
import { useApp } from '@/context/AppContext';

/** 将包含 __bi 标记的 JSON 还原回含 BigInt 的子树 */
function reviveBigInt(raw: string): SubnetTreeNode | null {
  try {
    return JSON.parse(raw, (_k, v) => {
      if (v && typeof v === 'object' && '__bi' in v && typeof v.__bi === 'string') {
        return BigInt(v.__bi);
      }
      return v;
    }) as SubnetTreeNode;
  } catch {
    return null;
  }
}

export function SubnetTreePage() {
  const {
    targetCidr,
    hostMode,
    pendingTreeFromVlsm,
    setPendingTreeFromVlsm,
    treeSnapshotRef,
    restoredTreeJson,
    setRestoredTreeJson,
    openExportModal,
    notify,
  } = useApp();

  const [root, setRoot] = useState<SubnetTreeNode>(() =>
    createRootTree(targetCidr, '主地址池')
  );

  // 接收来自 VLSM 一键转入的树
  useEffect(() => {
    if (!pendingTreeFromVlsm) return;
    setRoot(pendingTreeFromVlsm);
    setPendingTreeFromVlsm(null);
  }, [pendingTreeFromVlsm, setPendingTreeFromVlsm]);

  // 接收来自 URL 分享链接还原的树
  useEffect(() => {
    if (!restoredTreeJson) return;
    const revived = reviveBigInt(restoredTreeJson);
    if (revived) setRoot(revived);
    setRestoredTreeJson(null);
  }, [restoredTreeJson, setRestoredTreeJson]);

  // 实时同步快照供 URL 分享
  useEffect(() => {
    treeSnapshotRef.current = root;
  }, [root, treeSnapshotRef]);

  const leafInfos = useMemo(() => getTreeLeafInfos(root), [root]);

  const maxBits = root.version === 4 ? 32 : 128;
  const totalSpace = 1n << BigInt(maxBits - root.prefix);

  const handleReset = () => {
    setRoot(createRootTree(targetCidr, '主地址池'));
    notify(`已按当前主网段 ${formatCidrBlock(targetCidr)} 重置子网树`, 'info');
  };

  const handleSplit = (nodeId: string) => {
    setRoot((prev) => splitTreeNode(prev, nodeId));
  };

  const handleJoin = (nodeId: string) => {
    setRoot((prev) => joinTreeNode(prev, nodeId));
  };

  const handleQuickExpand = (prefixDelta: number) => {
    try {
      const targetP = Math.min(maxBits, root.prefix + prefixDelta);
      const fresh = createRootTree(
        root.version === 4
          ? createIpv4Block(root.network, root.prefix)
          : createIpv6Block(root.network, root.prefix),
        '主地址池'
      );
      setRoot(splitTreeNodeToPrefix(fresh, fresh.id, targetP, 128));
      notify(`已均分为 ${1 << (targetP - root.prefix)} 个 /${targetP} 子网`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : '展开超出安全上限', 'warning');
    }
  };

  const handleExport = () => {
    const items = leafInfos.map(({ node }) => {
      const blk =
        node.version === 4
          ? createIpv4Block(node.network, node.prefix)
          : createIpv6Block(node.network, node.prefix);
      return blockToExportItem(blk, hostMode, {
        label: node.label || undefined,
        vlan: node.vlan || undefined,
        note: node.note || undefined,
      });
    });
    const rootCidrStr = formatCidrBlock(
      root.version === 4
        ? createIpv4Block(root.network, root.prefix)
        : createIpv6Block(root.network, root.prefix)
    );
    openExportModal(items, `导出子网树规划（共 ${items.length} 条）`, rootCidrStr);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400">
              <GitBranch className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                交互式子网树（Split / Join）
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                当前根节点{' '}
                <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                  {formatCidrBlock(
                    root.version === 4
                      ? createIpv4Block(root.network, root.prefix)
                      : createIpv6Block(root.network, root.prefix)
                  )}
                </span>{' '}
                · 共 {leafInfos.length} 个子网叶子 · 可直接编辑名称 / VLAN / 备注
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[2, 3, 4].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleQuickExpand(d)}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                均分 {1 << d} 段
              </button>
            ))}
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              按主网段重置
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              导出全部
            </button>
          </div>
        </div>

        {/* 占用比例色带 */}
        <div className="mt-4 flex h-4 w-full overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-800">
          {leafInfos.map(({ node }) => {
            const size = 1n << BigInt(maxBits - node.prefix);
            const pct = Number((size * 10000n) / totalSpace) / 100;
            return (
              <div
                key={node.id}
                title={`${node.label || '未命名'} · /${node.prefix} (${pct}%)`}
                style={{
                  width: `${Math.max(pct, 0.25)}%`,
                  backgroundColor: node.label === '未分配空闲' ? '#475569' : node.color,
                }}
                className="h-full border-r border-white/25"
              />
            );
          })}
        </div>
      </div>

      {/* 交互式表树 */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5 font-semibold">子网 CIDR（含树层级）</th>
                <th className="px-3 py-2.5 font-semibold">可用范围 / 掩码</th>
                <th className="px-3 py-2.5 font-semibold text-right">可用数</th>
                <th className="px-3 py-2.5 font-semibold">名称</th>
                <th className="px-3 py-2.5 font-semibold">VLAN</th>
                <th className="px-3 py-2.5 font-semibold">备注</th>
                <th className="px-3 py-2.5 font-semibold text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
              {leafInfos.map(({ node, parentId, depth }) => {
                const detail =
                  node.version === 4
                    ? analyzeIpv4(node.network, node.prefix, hostMode)
                    : analyzeIpv6(node.network, node.prefix, hostMode);

                return (
                  <tr
                    key={node.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/35"
                  >
                    <td className="px-3 py-2 whitespace-nowrap">
                      <div
                        className="flex items-center gap-2"
                        style={{ paddingLeft: `${Math.min(depth, 8) * 14}px` }}
                      >
                        <span
                          className="h-5 w-1 rounded-full shrink-0"
                          style={{ backgroundColor: node.color }}
                        />
                        <CopyableValue
                          value={detail.cidr}
                          className="font-semibold text-cyan-700 dark:text-cyan-300"
                        />
                      </div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {detail.firstUsable && detail.lastUsable
                        ? `${detail.firstUsable} – ${detail.lastUsable}`
                        : '无可用主机'}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {formatBigIntCount(detail.usableHosts, true)}
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={node.label}
                        onChange={(e) =>
                          setRoot((prev) =>
                            updateTreeNodeMeta(prev, node.id, { label: e.target.value })
                          )
                        }
                        placeholder="如：办公区"
                        className="w-32 rounded border border-transparent bg-slate-100/70 px-2 py-1 text-xs focus:border-cyan-500 focus:bg-white focus:outline-none dark:bg-slate-950/60 dark:focus:bg-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={node.vlan}
                        onChange={(e) =>
                          setRoot((prev) =>
                            updateTreeNodeMeta(prev, node.id, { vlan: e.target.value })
                          )
                        }
                        placeholder="VLAN"
                        className="w-16 rounded border border-transparent bg-slate-100/70 px-2 py-1 font-mono text-xs focus:border-cyan-500 focus:bg-white focus:outline-none dark:bg-slate-950/60 dark:focus:bg-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="text"
                        value={node.note}
                        onChange={(e) =>
                          setRoot((prev) =>
                            updateTreeNodeMeta(prev, node.id, { note: e.target.value })
                          )
                        }
                        placeholder="备注说明"
                        className="w-36 rounded border border-transparent bg-slate-100/70 px-2 py-1 text-xs focus:border-cyan-500 focus:bg-white focus:outline-none dark:bg-slate-950/60 dark:focus:bg-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleSplit(node.id)}
                          disabled={node.prefix >= maxBits}
                          className="inline-flex items-center gap-1 rounded-md bg-cyan-500/12 px-2 py-1 text-[11px] font-semibold text-cyan-700 hover:bg-cyan-500/25 disabled:opacity-30 dark:text-cyan-300 cursor-pointer"
                        >
                          <SplitSquareHorizontal className="h-3 w-3" />
                          Split
                        </button>
                        {parentId && (
                          <button
                            type="button"
                            onClick={() => handleJoin(node.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-amber-500/12 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-500/25 dark:text-amber-300 cursor-pointer"
                          >
                            <Merge className="h-3 w-3" />
                            Join
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
