import { ArrowLeftRight, Cpu, RefreshCw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CopyableValue } from '@/components/CopyableValue';
import {
  classifyIpv6,
  convertIpv4Ipv6,
  eui64ToMac,
  formatIpv6Compressed,
  formatIpv6Expanded,
  generateUlaPrefix,
  ipv6ToReverseDns,
  macToEui64,
  parseIpv6,
} from '@/core';

export function Ipv6ToolkitPage() {
  // 1. RFC 5952 压缩/展开
  const [normInput, setNormInput] = useState('2001:0db8:0000:0000:0001:0000:0000:0001');
  // 2. EUI-64
  const [macInput, setMacInput] = useState('00:1A:2B:3C:4D:5E');
  const [euiPrefix, setEuiPrefix] = useState('fe80::/64');
  const [euiReverseInput, setEuiReverseInput] = useState('fe80::21a:2bff:fe3c:4d5e');
  // 3. ULA 生成
  const [ula, setUla] = useState(() => generateUlaPrefix());
  // 4. 过渡地址互转
  const [transInput, setTransInput] = useState('192.0.2.33');
  const [nat64Prefix, setNat64Prefix] = useState('64:ff9b::/96');

  const normResult = useMemo(() => {
    try {
      const [addrPart, pStr] = normInput.trim().split('/');
      const { value, zone } = parseIpv6(addrPart ?? '');
      const prefix = pStr !== undefined ? Number(pStr) : 128;
      if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) {
        return { ok: false as const, error: '前缀长度必须在 0-128 之间' };
      }
      return {
        ok: true as const,
        compressed: formatIpv6Compressed(value),
        expanded: formatIpv6Expanded(value),
        rdns: ipv6ToReverseDns(value, prefix),
        special: classifyIpv6(value, prefix),
        zone,
      };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : '无效 IPv6' };
    }
  }, [normInput]);

  const euiFwd = useMemo(() => {
    try {
      return { ok: true as const, data: macToEui64(macInput, euiPrefix) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'MAC 无效' };
    }
  }, [macInput, euiPrefix]);

  const euiRev = useMemo(() => {
    try {
      return { ok: true as const, data: eui64ToMac(euiReverseInput) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : 'EUI-64 地址无效' };
    }
  }, [euiReverseInput]);

  const transResult = useMemo(() => {
    try {
      return { ok: true as const, data: convertIpv4Ipv6(transInput, nat64Prefix) };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : '转换失败' };
    }
  }, [transInput, nat64Prefix]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/70">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-400">
            <Cpu className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-base font-bold text-slate-900 dark:text-white">
              IPv6 专项工具箱
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              RFC 5952 规范化 · ip6.arpa · EUI-64 与 MAC 双向推导 · RFC 4193 ULA 生成器 · NAT64 / 6to4 / IPv4-Mapped 互转
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* 卡片 1：RFC 5952 压缩 / 展开 & ip6.arpa */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/70">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            1. RFC 5952 规范压缩 / 全展开 / 反向 DNS
          </h2>
          <input
            type="text"
            value={normInput}
            onChange={(e) => setNormInput(e.target.value)}
            placeholder="输入任意 IPv6 地址（可选 /前缀）"
            className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
          />
          {normResult.ok ? (
            <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <KV label="RFC 5952 规范压缩" value={normResult.compressed} accent />
              <KV label="完整 39 字符展开" value={normResult.expanded} />
              <KV label="子网委托反向域" value={normResult.rdns.subnetArpa} />
              <KV label="完整 ip6.arpa" value={normResult.rdns.fullArpa} />
              <div className="pt-1 text-[11px] text-slate-500 dark:text-slate-400">
                归类：{normResult.special.label}（{normResult.special.rfc}）
                {normResult.special.extra ? ` · ${normResult.special.extra}` : ''}
                {normResult.zone ? ` · 已识别 Zone: %${normResult.zone}` : ''}
              </div>
            </div>
          ) : (
            <div className="text-xs text-rose-500">{normResult.error}</div>
          )}
        </section>

        {/* 卡片 2：RFC 4193 ULA 生成器 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              2. RFC 4193 ULA 私有前缀生成器
            </h2>
            <button
              type="button"
              onClick={() => setUla(generateUlaPrefix())}
              className="inline-flex items-center gap-1 rounded-lg bg-purple-600 px-3 py-1 text-xs font-medium text-white hover:bg-purple-500 cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              重新生成
            </button>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            基于浏览器 <span className="font-mono">crypto.getRandomValues</span> 生成密码学随机 40-bit Global ID（<span className="font-mono">fd00::/8</span>），大幅降低企业合并时的地址冲突概率。
          </p>
          <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <KV label="生成 /48 前缀" value={ula.prefix48} accent />
            <KV label="40-bit Global ID" value={`0x${ula.globalIdHex}`} />
            <div>
              <div className="mb-1 text-[11px] text-slate-400">前 4 个推荐 /64 子网</div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {ula.sampleSubnets64.map((sub) => (
                  <CopyableValue
                    key={sub}
                    value={sub}
                    className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
                  />
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 卡片 3：MAC ↔ EUI-64 双向转换 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/70">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
            3. MAC ↔ Modified EUI-64 双向推导
          </h2>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-[11px] text-slate-500">
              MAC 地址（支持 : / - / . 格式）
              <input
                type="text"
                value={macInput}
                onChange={(e) => setMacInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <label className="text-[11px] text-slate-500">
              目标 /64 前缀
              <input
                type="text"
                value={euiPrefix}
                onChange={(e) => setEuiPrefix(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
          </div>
          {euiFwd.ok ? (
            <div className="space-y-1.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <KV label="生成 IPv6（压缩）" value={euiFwd.data.compressedIpv6} accent />
              <KV label="接口 ID (IID)" value={euiFwd.data.interfaceIdHex} />
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                U/L 位翻转：首字节 <span className="font-mono">0x{euiFwd.data.firstByteOriginalHex}</span> (
                <span className="font-mono">{euiFwd.data.firstByteOriginalBin}</span>) →{' '}
                <span className="font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                  0x{euiFwd.data.firstByteFlippedHex}
                </span>{' '}
                (<span className="font-mono">{euiFwd.data.firstByteFlippedBin}</span>)
              </div>
            </div>
          ) : (
            <div className="text-xs text-rose-500">{euiFwd.error}</div>
          )}

          <div className="border-t border-slate-100 pt-3 dark:border-slate-800 space-y-2">
            <label className="block text-[11px] text-slate-500">
              逆向：输入 EUI-64 IPv6 反推 MAC
              <input
                type="text"
                value={euiReverseInput}
                onChange={(e) => setEuiReverseInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            {euiRev.ok ? (
              <div className="flex flex-wrap gap-3 text-xs">
                <KV label="标准 MAC" value={euiRev.data.macColon} />
                <KV label="Cisco 格式" value={euiRev.data.macCisco} />
              </div>
            ) : (
              <div className="text-xs text-rose-500">{euiRev.error}</div>
            )}
          </div>
        </section>

        {/* 卡片 4：IPv4-Mapped / NAT64 / 6to4 */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 dark:border-slate-800 dark:bg-slate-900/70">
          <div className="flex items-center gap-1.5">
            <ArrowLeftRight className="h-4 w-4 text-cyan-500" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-100">
              4. IPv4-Mapped / NAT64 / 6to4 双向互转
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="text-[11px] text-slate-500">
              输入 IPv4 或过渡 IPv6 地址
              <input
                type="text"
                value={transInput}
                onChange={(e) => setTransInput(e.target.value)}
                placeholder="如 192.0.2.33 或 64:ff9b::c000:221"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
            <label className="text-[11px] text-slate-500">
              NAT64 前缀（RFC 6052）
              <input
                type="text"
                value={nat64Prefix}
                onChange={(e) => setNat64Prefix(e.target.value)}
                placeholder="64:ff9b::/96"
                className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </label>
          </div>

          {transResult.ok ? (
            <div className="space-y-2 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
              <div className="text-[11px] text-cyan-600 dark:text-cyan-400 font-medium">
                {transResult.data.direction === 'v4-to-v6'
                  ? '正向：IPv4 → 各类 IPv6 过渡地址'
                  : `逆向：已识别为 ${transResult.data.detectedType} 并提取 IPv4`}
              </div>
              <KV label="IPv4 地址" value={transResult.data.ipv4} accent />
              <KV label="IPv4-Mapped（混合）" value={transResult.data.ipv4Mapped} />
              <KV label="IPv4-Mapped（十六进制）" value={transResult.data.ipv4MappedHex} />
              <KV label={`NAT64 (${transResult.data.nat64PrefixUsed})`} value={transResult.data.nat64} />
              <KV label="6to4 站点前缀" value={transResult.data.sixToFourPrefix} />
              <KV label="6to4 示例地址" value={transResult.data.sixToFourAddress} />
            </div>
          ) : (
            <div className="text-xs text-rose-500">{transResult.error}</div>
          )}
        </section>
      </div>
    </div>
  );
}

function KV({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
      <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">{label}</span>
      <CopyableValue
        value={value}
        className={`text-xs font-semibold ${
          accent ? 'text-cyan-700 dark:text-cyan-300' : 'text-slate-800 dark:text-slate-100'
        }`}
        showIcon={false}
      />
    </div>
  );
}
