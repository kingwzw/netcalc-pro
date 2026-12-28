import {
  CheckCircle2,
  Download,
  Globe,
  Info,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { BitVisualizer } from '@/components/BitVisualizer';
import { CopyableValue } from '@/components/CopyableValue';
import {
  analyzeIpv4,
  analyzeIpv6,
  blockToExportItem,
  createIpv4Block,
  createIpv6Block,
  formatBigIntCount,
  parseIpv4,
  parseIpv6,
} from '@/core';
import { useApp } from '@/context/AppContext';

const TONE_BADGE: Record<string, string> = {
  info: 'border-cyan-500/35 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
  success: 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  warning: 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  purple: 'border-purple-500/35 bg-purple-500/10 text-purple-700 dark:text-purple-300',
  neutral: 'border-slate-400/35 bg-slate-500/10 text-slate-600 dark:text-slate-300',
};

export function InspectorPage() {
  const { targetCidr, setTargetCidr, hostMode, openExportModal } = useApp();
  const [checkIp, setCheckIp] = useState('');

  const detail = useMemo(() => {
    return targetCidr.version === 4
      ? analyzeIpv4(targetCidr.ip, targetCidr.prefix, hostMode)
      : analyzeIpv6(targetCidr.ip, targetCidr.prefix, hostMode);
  }, [targetCidr, hostMode]);

  const maxPrefix = targetCidr.version === 4 ? 32 : 128;

  const handlePrefixChange = (nextPrefix: number) => {
    const next =
      targetCidr.version === 4
        ? createIpv4Block(targetCidr.ip, nextPrefix)
        : createIpv6Block(targetCidr.ip, nextPrefix);
    setTargetCidr(next);
  };

  const handleToggleBit = (newIp: bigint) => {
    const next =
      targetCidr.version === 4
        ? createIpv4Block(newIp, targetCidr.prefix)
        : createIpv6Block(newIp, targetCidr.prefix);
    setTargetCidr(next);
  };

  const membershipResult = useMemo(() => {
    const raw = checkIp.trim();
    if (!raw) return null;
    try {
      const val =
        targetCidr.version === 4 ? parseIpv4(raw) : parseIpv6(raw).value;
      const inside = val >= targetCidr.network && val <= targetCidr.broadcast;
      return {
        ok: true as const,
        inside,
        offset: inside ? val - targetCidr.network : null,
      };
    } catch (err) {
      return {
        ok: false as const,
        error: err instanceof Error ? err.message : '地址格式无效',
      };
    }
  }, [checkIp, targetCidr]);

  const quickPresets =
    targetCidr.version === 4
      ? [
          { label: '/24 标准 C 类', p: 24 },
          { label: '/22 园区办公', p: 22 },
          { label: '/30 传统互联', p: 30 },
          { label: '/31 RFC 3021', p: 31 },
          { label: '/32 主机路由', p: 32 },
        ]
      : [
          { label: '/32 ISP 分配', p: 32 },
          { label: '/48 站点前缀', p: 48 },
          { label: '/56 家庭/分支', p: 56 },
          { label: '/64 标准子网', p: 64 },
          { label: '/127 RFC 6164', p: 127 },
          { label: '/128 主机地址', p: 128 },
        ];

  return (
    <div className="space-y-4">
      {/* 头部概览卡片 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-cyan-500/15 px-2 py-0.5 font-mono text-xs font-semibold text-cyan-700 dark:text-cyan-300">
                IPv{detail.version}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium ${
                  TONE_BADGE[detail.special.tone] ?? TONE_BADGE.neutral
                }`}
              >
                {detail.special.routableOnInternet ? (
                  <Globe className="h-3 w-3" />
                ) : (
                  <ShieldCheck className="h-3 w-3" />
                )}
                {detail.special.label} · {detail.special.rfc}
              </span>
              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                输入角色：{detail.inputIpRoleLabel}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <CopyableValue
                value={detail.cidr}
                label="CIDR"
                className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white"
              />
              <span className="text-xs text-slate-500 dark:text-slate-400">
                （单击任意数值即可复制）
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {detail.special.description}
              {detail.special.extra ? ` · ${detail.special.extra}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() =>
              openExportModal(
                [blockToExportItem(targetCidr, hostMode, { label: detail.special.label })],
                `导出网段 ${detail.cidr}`,
                detail.cidr
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            导出配置
          </button>
        </div>

        {/* 前缀滑动条 */}
        <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-200">
              前缀长度：
              <span className="ml-1 font-mono text-sm font-bold text-cyan-600 dark:text-cyan-400">
                /{targetCidr.prefix}
              </span>
              <span className="ml-2 text-slate-400">
                （网络 {targetCidr.prefix} bit · 主机 {maxPrefix - targetCidr.prefix} bit）
              </span>
            </span>
            <div className="flex flex-wrap gap-1.5">
              {quickPresets.map((q) => (
                <button
                  key={q.p}
                  type="button"
                  onClick={() => handlePrefixChange(q.p)}
                  className={`rounded-md px-2 py-0.5 font-mono text-[11px] transition-colors cursor-pointer ${
                    targetCidr.prefix === q.p
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>
          <input
            type="range"
            min={0}
            max={maxPrefix}
            value={targetCidr.prefix}
            onChange={(e) => handlePrefixChange(Number(e.target.value))}
            className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-cyan-500 dark:bg-slate-800"
          />
        </div>
      </div>

      {/* 核心属性网格 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <InfoCard label="网络地址" value={detail.network} accent="cyan" />
        <InfoCard
          label={detail.version === 4 ? '广播地址' : '网段末地址'}
          value={detail.broadcast}
          accent="amber"
        />
        <InfoCard
          label="可用主机范围"
          value={
            detail.firstUsable && detail.lastUsable
              ? `${detail.firstUsable}`
              : '无可用主机'
          }
          sub={
            detail.firstUsable && detail.lastUsable
              ? `至 ${detail.lastUsable}`
              : '传统 /31 口径'
          }
          copyOverride={
            detail.firstUsable && detail.lastUsable
              ? `${detail.firstUsable} - ${detail.lastUsable}`
              : undefined
          }
          accent="emerald"
        />
        <InfoCard
          label={
            detail.version === 4
              ? `可用主机数（${hostMode === 'rfc' ? '现代 RFC' : '传统教材'}）`
              : '总地址数（IPv6）'
          }
          value={formatBigIntCount(detail.usableHosts, true)}
          sub={
            detail.version === 4
              ? `总地址 ${formatBigIntCount(detail.totalAddresses)}`
              : detail.slash64Count !== undefined
              ? `含 ${formatBigIntCount(detail.slash64Count, true)} 个 /64`
              : `2^${detail.hostBits} 个地址`
          }
          copyOverride={detail.usableHosts.toString()}
        />
      </div>

      {/* 第二排详细参数 */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70 lg:col-span-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            详细网络参数
          </div>
          <div className="grid grid-cols-1 gap-y-2.5 gap-x-6 text-xs sm:grid-cols-2">
            <DetailRow label="输入地址" value={detail.inputIp} />
            <DetailRow label="子网掩码" value={detail.mask} />
            <DetailRow label="反掩码（Wildcard）" value={detail.wildcard} />
            <DetailRow label="十六进制" value={detail.hex} />
            <DetailRow label="子网内偏移" value={`+${formatBigIntCount(detail.hostOffset)}`} />
            <DetailRow label="反向 DNS" value={detail.reverseDns} />
            {detail.expanded && <DetailRow label="全展开格式" value={detail.expanded} span2 />}
            {detail.subnetReverseDns && detail.subnetReverseDns !== detail.reverseDns && (
              <DetailRow label="子网委托反向域" value={detail.subnetReverseDns} span2 />
            )}
          </div>
          {detail.notes.length > 0 && (
            <div className="mt-2 space-y-1 rounded-lg border border-cyan-500/20 bg-cyan-500/5 p-2.5 text-[11px] text-slate-600 dark:text-slate-300">
              {detail.notes.map((n, idx) => (
                <div key={idx} className="flex items-start gap-1.5">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-500" />
                  <span>{n}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* IP 归属校验 */}
        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              子网归属快速校验
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              输入任意同协议 IP 地址，即时判断是否落在 <span className="font-mono">{detail.cidr}</span> 内。
            </p>
            <input
              type="text"
              value={checkIp}
              onChange={(e) => setCheckIp(e.target.value)}
              placeholder={targetCidr.version === 4 ? '例如：10.10.3.200' : '例如：2001:db8::cafe'}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs focus:border-cyan-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950"
            />
            {membershipResult && membershipResult.ok && (
              <div
                className={`flex items-start gap-2 rounded-lg border p-2.5 text-xs ${
                  membershipResult.inside
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                }`}
              >
                {membershipResult.inside ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div>
                  <div className="font-semibold">
                    {membershipResult.inside ? '属于当前子网' : '不属于当前子网'}
                  </div>
                  {membershipResult.inside && membershipResult.offset !== null && (
                    <div className="mt-0.5 font-mono text-[11px] opacity-85">
                      相对网络地址偏移：+{formatBigIntCount(membershipResult.offset)}
                    </div>
                  )}
                </div>
              </div>
            )}
            {membershipResult && !membershipResult.ok && (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-2 text-xs text-amber-700 dark:text-amber-300">
                {membershipResult.error}
              </div>
            )}
          </div>
          <div className="mt-3 pt-3 border-t border-slate-100 text-[11px] text-slate-400 dark:border-slate-800">
            提示：按 <kbd className="rounded border border-slate-300 px-1 py-0.5 font-mono text-[10px] dark:border-slate-700">Ctrl+K</kbd> 随时聚焦顶部万能输入框
          </div>
        </div>
      </div>

      {/* 交互式二进制 / 十六进制位图 */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          交互式位级可视化（{detail.version === 4 ? '32-bit 二进制' : '128-bit 十六进制 / 二进制'}）
        </div>
        <BitVisualizer block={targetCidr} onToggleBit={handleToggleBit} />
      </div>
    </div>
  );
}

function InfoCard({
  label,
  value,
  sub,
  copyOverride,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  copyOverride?: string;
  accent?: 'cyan' | 'emerald' | 'amber';
}) {
  const accentColor =
    accent === 'cyan'
      ? 'text-cyan-700 dark:text-cyan-300'
      : accent === 'emerald'
      ? 'text-emerald-700 dark:text-emerald-300'
      : accent === 'amber'
      ? 'text-amber-700 dark:text-amber-300'
      : 'text-slate-900 dark:text-white';

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900/70">
      <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1">
        <CopyableValue
          value={copyOverride ?? value}
          display={value}
          label={label}
          className={`text-sm font-bold ${accentColor}`}
        />
      </div>
      {sub && <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">{sub}</div>}
    </div>
  );
}

function DetailRow({ label, value, span2 }: { label: string; value: string; span2?: boolean }) {
  return (
    <div className={`flex flex-col gap-0.5 ${span2 ? 'sm:col-span-2' : ''}`}>
      <span className="text-[11px] text-slate-400">{label}</span>
      <CopyableValue
        value={value}
        label={label}
        className="text-xs font-medium text-slate-800 dark:text-slate-100"
      />
    </div>
  );
}
