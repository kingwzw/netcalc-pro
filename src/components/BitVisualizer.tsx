import { useState } from 'react';
import {
  formatIpv4,
  formatIpv6Compressed,
  ipv4ToBinaryOctets,
  ipv6ToBinaryGroups,
  ipv6ToHextets,
  type CidrBlock,
} from '@/core';

interface BitVisualizerProps {
  block: CidrBlock;
  /** 可选：基准父前缀长度，用于高亮“子网借位”区间 */
  basePrefix?: number;
  /** 点击翻转比特位后的回调 */
  onToggleBit: (newIp: bigint) => void;
}

/**
 * 交互式二进制 / 十六进制位图组件
 * 支持 IPv4 (32-bit) 与 IPv6 (128-bit)，点击任意比特位直接 0↔1 翻转并实时反算
 */
export function BitVisualizer({ block, basePrefix, onToggleBit }: BitVisualizerProps) {
  const [v6ShowBinary, setV6ShowBinary] = useState(false);

  const flipBit = (bitIndexFromMsb: number, totalBits: number) => {
    const shift = BigInt(totalBits - 1 - bitIndexFromMsb);
    const nextIp = block.ip ^ (1n << shift);
    onToggleBit(nextIp);
  };

  const getRoleClass = (bitPos: number, isOne: boolean) => {
    const isNetwork = bitPos < block.prefix;
    const isBorrowed =
      basePrefix !== undefined && bitPos >= basePrefix && bitPos < block.prefix;

    if (isBorrowed) {
      return isOne
        ? 'bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 border-emerald-500/50 hover:bg-emerald-500/40'
        : 'bg-emerald-500/10 text-emerald-700/70 dark:text-emerald-400/70 border-emerald-500/30 hover:bg-emerald-500/25';
    }
    if (isNetwork) {
      return isOne
        ? 'bg-cyan-500/25 text-cyan-800 dark:text-cyan-200 border-cyan-500/50 hover:bg-cyan-500/40'
        : 'bg-cyan-500/10 text-cyan-700/70 dark:text-cyan-400/70 border-cyan-500/25 hover:bg-cyan-500/25';
    }
    return isOne
      ? 'bg-amber-500/25 text-amber-800 dark:text-amber-200 border-amber-500/50 hover:bg-amber-500/40'
      : 'bg-amber-500/10 text-amber-700/70 dark:text-amber-400/70 border-amber-500/25 hover:bg-amber-500/25';
  };

  if (block.version === 4) {
    const octets = ipv4ToBinaryOctets(block.ip);
    const decimalParts = formatIpv4(block.ip).split('.');

    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-xs bg-cyan-500/60" />
              网络位 ({block.prefix} bit)
            </span>
            {basePrefix !== undefined && basePrefix < block.prefix && (
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="h-2.5 w-2.5 rounded-xs bg-emerald-500/60" />
                子网借位 ({block.prefix - basePrefix} bit)
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
              <span className="h-2.5 w-2.5 rounded-xs bg-amber-500/60" />
              主机位 ({32 - block.prefix} bit)
            </span>
          </div>
          <span className="text-slate-500 dark:text-slate-400">
            提示：点击任意比特位翻转 0 ↔ 1 实时反算
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          {octets.map((bits, octetIdx) => (
            <div
              key={octetIdx}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-mono text-slate-500 dark:text-slate-400">
                  Octet {octetIdx + 1} · bit {octetIdx * 8 + 1}-{octetIdx * 8 + 8}
                </span>
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {decimalParts[octetIdx]}
                </span>
              </div>
              <div className="grid grid-cols-8 gap-1">
                {bits.split('').map((b, localIdx) => {
                  const globalPos = octetIdx * 8 + localIdx;
                  const isOne = b === '1';
                  return (
                    <button
                      key={globalPos}
                      type="button"
                      onClick={() => flipBit(globalPos, 32)}
                      title={`第 ${globalPos + 1} 位（点击翻转为 ${isOne ? 0 : 1}）`}
                      className={`h-8 rounded border font-mono text-xs font-semibold transition-all cursor-pointer select-none ${getRoleClass(
                        globalPos,
                        isOne
                      )}`}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
              <div className="mt-1.5 grid grid-cols-8 gap-1 text-center font-mono text-[10px] text-slate-400">
                {[128, 64, 32, 16, 8, 4, 2, 1].map((w) => (
                  <span key={w}>{w}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // IPv6 128-bit 视图
  const hextets = ipv6ToHextets(block.ip);
  const binGroups = ipv6ToBinaryGroups(block.ip);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2.5 w-2.5 rounded-xs bg-cyan-500/60" />
            前缀位 ({block.prefix} bit)
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2.5 w-2.5 rounded-xs bg-amber-500/60" />
            主机/接口位 ({128 - block.prefix} bit)
          </span>
          <span className="font-mono text-slate-500 dark:text-slate-400">
            RFC 5952：{formatIpv6Compressed(block.ip)}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setV6ShowBinary((prev) => !prev)}
          className="rounded-md border border-slate-300 px-2.5 py-1 font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 cursor-pointer"
        >
          {v6ShowBinary ? '切换紧凑十六进制视图' : '展开 128-bit 可交互二进制'}
        </button>
      </div>

      {!v6ShowBinary ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
          {hextets.map((h, gIdx) => {
            const startBit = gIdx * 16;
            const endBit = startBit + 16;
            const allNet = endBit <= block.prefix;
            const allHost = startBit >= block.prefix;
            const style = allNet
              ? 'border-cyan-500/40 bg-cyan-500/10 text-cyan-800 dark:text-cyan-200'
              : allHost
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200'
              : 'border-emerald-500/50 bg-gradient-to-r from-cyan-500/15 to-amber-500/15 text-slate-900 dark:text-white';
            const fillPct = Math.max(0, Math.min(100, ((block.prefix - startBit) / 16) * 100));

            return (
              <div key={gIdx} className={`rounded-lg border p-2.5 ${style}`}>
                <div className="flex items-center justify-between text-[10px] opacity-70 font-mono">
                  <span>H{gIdx + 1}</span>
                  <span>
                    {startBit}-{endBit - 1}
                  </span>
                </div>
                <div className="mt-1 text-center font-mono text-sm font-bold tracking-wider">
                  {h.toString(16).padStart(4, '0')}
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-slate-900/15 dark:bg-slate-950/50">
                  <div
                    className="h-full bg-cyan-500 transition-all"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
          {binGroups.map((bits, gIdx) => (
            <div
              key={gIdx}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60"
            >
              <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  第 {gIdx + 1} 组 · bit {gIdx * 16}-{gIdx * 16 + 15}
                </span>
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  0x{hextets[gIdx]!.toString(16).padStart(4, '0')}
                </span>
              </div>
              <div className="grid grid-cols-16 gap-0.5">
                {bits.split('').map((b, localIdx) => {
                  const globalPos = gIdx * 16 + localIdx;
                  const isOne = b === '1';
                  return (
                    <button
                      key={globalPos}
                      type="button"
                      onClick={() => flipBit(globalPos, 128)}
                      title={`第 ${globalPos + 1} 位（点击翻转）`}
                      className={`h-6 rounded-xs border font-mono text-[11px] font-semibold transition-all cursor-pointer ${getRoleClass(
                        globalPos,
                        isOne
                      )}`}
                    >
                      {b}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
