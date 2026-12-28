import { Check, Copy, Download, FileCode2, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CopyableValue } from '@/components/CopyableValue';
import {
  BATCH_DIRTY_TEXT_SAMPLE,
  DEFAULT_EXPORT_OPTIONS,
  EXPORT_FORMAT_LIST,
  blockToExportItem,
  exportSubnets,
  formatBigIntCount,
  parseBatchDirtyText,
  type ExportFormat,
  type ExportOptions,
} from '@/core';
import { useApp } from '@/context/AppContext';

export function BatchExportPage() {
  const { hostMode, copyText, notify } = useApp();
  const [rawText, setRawText] = useState(BATCH_DIRTY_TEXT_SAMPLE);
  const [format, setFormat] = useState<ExportFormat>('cisco-ios');
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [copied, setCopied] = useState(false);

  const parsedRows = useMemo(() => parseBatchDirtyText(rawText), [rawText]);
  const okCount = parsedRows.filter((r) => r.ok).length;
  const errCount = parsedRows.length - okCount;

  const exportItems = useMemo(() => {
    const out = [];
    for (const row of parsedRows) {
      if (row.ok && row.allCidrs) {
        for (const blk of row.allCidrs) {
          out.push(blockToExportItem(blk, hostMode, { label: row.label }));
        }
      }
    }
    return out;
  }, [parsedRows, hostMode]);

  const meta = useMemo(
    () => EXPORT_FORMAT_LIST.find((f) => f.id === format) ?? EXPORT_FORMAT_LIST[0]!,
    [format]
  );

  const output = useMemo(
    () => exportSubnets(exportItems, format, options),
    [exportItems, format, options]
  );

  const handleCopy = () => {
    void copyText(output, meta.label);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1200);
  };

  const handleDownload = () => {
    const blob = new Blob([output], { type: meta.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netcalc-batch-${format}.${meta.extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(`已下载 netcalc-batch-${format}.${meta.extension}`, 'success');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <FileCode2 className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-white">
                批量清洗计算与多厂商配置导出
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                粘贴含注释、表格分隔符、掩码/反掩码、IP 范围的混合脏文本，自动清洗并实时生成 12 种格式配置
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRawText(BATCH_DIRTY_TEXT_SAMPLE)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 cursor-pointer"
          >
            <Sparkles className="h-3.5 w-3.5" />
            重置脏文本样例
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* 左侧：输入与清洗明细 */}
        <div className="space-y-4 xl:col-span-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200">
                混合文本输入区
              </span>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="text-emerald-600 dark:text-emerald-400">有效 {okCount} 行</span>
                {errCount > 0 && <span className="text-rose-500">异常 {errCount} 行</span>}
              </div>
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              rows={9}
              placeholder="每行粘贴 CIDR、IP + 掩码、反掩码、范围或混杂注释文本..."
              className="w-full rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900/70">
            <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-400">
              清洗与展开结果（共 {exportItems.length} 条标准网段）
            </div>
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
              {parsedRows.map((row) =>
                row.ok ? (
                  <div
                    key={row.lineNumber}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[10px] text-slate-400">L{row.lineNumber}</span>
                      <span className="rounded bg-emerald-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {row.allCidrs && row.allCidrs.length > 1
                          ? `拆出 ${row.allCidrs.length} 段`
                          : row.kind}
                      </span>
                      <CopyableValue
                        value={
                          row.allCidrs && row.allCidrs.length > 0
                            ? row.allCidrs.map((c) => blockToExportItem(c, hostMode).cidr).join(', ')
                            : ''
                        }
                        display={row.label || '无备注'}
                        className="font-sans text-slate-700 dark:text-slate-200 truncate"
                        showIcon={false}
                      />
                    </div>
                    <div className="font-mono text-[11px] text-cyan-700 dark:text-cyan-300">
                      {row.allCidrs?.map((c) => {
                        const item = blockToExportItem(c, hostMode);
                        return `${item.cidr} (${formatBigIntCount(item.usableHosts, true)})`;
                      }).join(', ')}
                    </div>
                  </div>
                ) : (
                  <div
                    key={row.lineNumber}
                    className="flex items-center justify-between gap-2 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
                  >
                    <span className="font-mono truncate">
                      L{row.lineNumber}: {row.rawLine}
                    </span>
                    <span className="shrink-0 text-[11px]">{row.error}</span>
                  </div>
                )
              )}
            </div>
          </div>
        </div>

        {/* 右侧：实时配置预览 */}
        <div className="flex min-h-[540px] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 xl:col-span-6 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2.5">
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormat)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs font-medium text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              {(['通用数据', '网络厂商', '云基础设施', 'Linux 网络'] as const).map((grp) => (
                <optgroup key={grp} label={grp}>
                  {EXPORT_FORMAT_LIST.filter((f) => f.group === grp).map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} (.{f.extension})
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                复制
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-cyan-500 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                下载 .{meta.extension}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 border-b border-slate-800/80 bg-slate-900/60 px-3 py-2 text-[11px] text-slate-300">
            <label className="flex items-center gap-1">
              起始 VLAN
              <input
                type="number"
                min={1}
                max={4094}
                value={options.startVlan}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, startVlan: Number(e.target.value) || 10 }))
                }
                className="w-14 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-xs"
              />
            </label>
            <label className="flex items-center gap-1">
              网关
              <select
                value={options.gatewayPosition}
                onChange={(e) =>
                  setOptions((o) => ({
                    ...o,
                    gatewayPosition: e.target.value as 'first' | 'last',
                  }))
                }
                className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs"
              >
                <option value="first">首可用</option>
                <option value="last">末可用</option>
              </select>
            </label>
            <label className="flex items-center gap-1">
              ACL
              <input
                type="number"
                value={options.aclNumber}
                onChange={(e) =>
                  setOptions((o) => ({ ...o, aclNumber: Number(e.target.value) || 100 }))
                }
                className="w-16 rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono text-xs"
              />
            </label>
          </div>

          <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200 selection:bg-cyan-500/30">
            {output || '# 暂无有效网段可导出'}
          </pre>
        </div>
      </div>
    </div>
  );
}
