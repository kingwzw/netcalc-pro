import { Check, Copy, Download, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  DEFAULT_EXPORT_OPTIONS,
  EXPORT_FORMAT_LIST,
  exportSubnets,
  type ExportFormat,
  type ExportOptions,
} from '@/core';
import { useApp } from '@/context/AppContext';

/** 全局多厂商配置与数据导出工作抽屉 */
export function ExportStudioModal() {
  const {
    exportModalOpen,
    exportModalTitle,
    exportModalItems,
    exportModalVpcCidr,
    closeExportModal,
    copyText,
    notify,
  } = useApp();

  const [format, setFormat] = useState<ExportFormat>('cisco-ios');
  const [options, setOptions] = useState<ExportOptions>({
    ...DEFAULT_EXPORT_OPTIONS,
    vpcCidr: exportModalVpcCidr,
  });
  const [copied, setCopied] = useState(false);

  const meta = useMemo(
    () => EXPORT_FORMAT_LIST.find((f) => f.id === format) ?? EXPORT_FORMAT_LIST[0]!,
    [format]
  );

  const output = useMemo(() => {
    if (!exportModalOpen) return '';
    return exportSubnets(exportModalItems, format, {
      ...options,
      vpcCidr: options.vpcCidr || exportModalVpcCidr,
    });
  }, [exportModalOpen, exportModalItems, format, options, exportModalVpcCidr]);

  if (!exportModalOpen) return null;

  const groups = ['通用数据', '网络厂商', '云基础设施', 'Linux 网络'] as const;

  const handleCopy = () => {
    void copyText(output, `${meta.label} 配置`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1400);
  };

  const handleDownload = () => {
    const blob = new Blob([output], { type: meta.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netcalc-${format}.${meta.extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    notify(`已下载 netcalc-${format}.${meta.extension}`, 'success');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* 头部 */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {exportModalTitle}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              共 {exportModalItems.length} 条子网 · 当前格式：{meta.label}（{meta.description}）
            </p>
          </div>
          <button
            type="button"
            onClick={closeExportModal}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 主体 */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* 左侧格式选择与参数 */}
          <div className="w-full shrink-0 overflow-y-auto border-b border-slate-200 p-4 lg:w-72 lg:border-b-0 lg:border-r dark:border-slate-800">
            <div className="space-y-4">
              {groups.map((grp) => (
                <div key={grp}>
                  <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    {grp}
                  </div>
                  <div className="space-y-1">
                    {EXPORT_FORMAT_LIST.filter((f) => f.group === grp).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFormat(f.id)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors cursor-pointer ${
                          format === f.id
                            ? 'bg-cyan-500/15 text-cyan-700 ring-1 ring-cyan-500/40 dark:text-cyan-300'
                            : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span>{f.label}</span>
                        <span className="font-mono text-[10px] opacity-60">.{f.extension}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {/* 可调生成参数 */}
              <div className="space-y-2.5 border-t border-slate-200 pt-3 dark:border-slate-800">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  配置参数
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-xs text-slate-600 dark:text-slate-300">
                    起始 VLAN
                    <input
                      type="number"
                      min={1}
                      max={4094}
                      value={options.startVlan}
                      onChange={(e) =>
                        setOptions((o) => ({ ...o, startVlan: Number(e.target.value) || 10 }))
                      }
                      className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                  <label className="text-xs text-slate-600 dark:text-slate-300">
                    ACL 编号
                    <input
                      type="number"
                      value={options.aclNumber}
                      onChange={(e) =>
                        setOptions((o) => ({ ...o, aclNumber: Number(e.target.value) || 100 }))
                      }
                      className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                    />
                  </label>
                </div>
                <label className="block text-xs text-slate-600 dark:text-slate-300">
                  网关地址位置
                  <select
                    value={options.gatewayPosition}
                    onChange={(e) =>
                      setOptions((o) => ({
                        ...o,
                        gatewayPosition: e.target.value as 'first' | 'last',
                      }))
                    }
                    className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="first">首可用地址（如 .1）</option>
                    <option value="last">末可用地址（如 .254）</option>
                  </select>
                </label>
                <label className="block text-xs text-slate-600 dark:text-slate-300">
                  云区域（Region）
                  <input
                    type="text"
                    value={options.region}
                    onChange={(e) => setOptions((o) => ({ ...o, region: e.target.value }))}
                    className="mt-1 w-full rounded border border-slate-300 bg-slate-50 px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* 右侧实时预览与操作 */}
          <div className="flex min-h-0 flex-1 flex-col bg-slate-950">
            <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2">
              <span className="font-mono text-xs text-slate-400">
                netcalc-{format}.{meta.extension}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-800 px-3 py-1 text-xs font-medium text-slate-100 hover:bg-slate-700 cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  复制代码
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-3 py-1 text-xs font-medium text-white hover:bg-cyan-500 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  下载文件
                </button>
              </div>
            </div>
            <pre className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-200 selection:bg-cyan-500/30">
              {output}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
