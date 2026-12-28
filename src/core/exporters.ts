/**
 * 多厂商网络配置与通用数据格式导出引擎
 * 支持 12 种格式：CSV / JSON / Markdown / Plain / Cisco IOS / 华为 VRP /
 * 华三 Comware / Terraform AWS / Terraform 阿里云 / Linux iproute2 / Netplan / nftables
 */

import { analyzeIpv4, createIpv4Block, parseIpv4 } from './ipv4';
import { analyzeIpv6, createIpv6Block, parseIpv6 } from './ipv6';
import type {
  CidrBlock,
  ExportFormat,
  ExportOptions,
  ExportSubnetItem,
  HostCountMode,
} from './types';

export interface ExportFormatMeta {
  id: ExportFormat;
  label: string;
  group: '通用数据' | '网络厂商' | '云基础设施' | 'Linux 网络';
  extension: string;
  mimeType: string;
  description: string;
}

export const EXPORT_FORMAT_LIST: ExportFormatMeta[] = [
  { id: 'csv', label: 'CSV 表格', group: '通用数据', extension: 'csv', mimeType: 'text/csv;charset=utf-8', description: '带 UTF-8 BOM，Excel 打开中文零乱码' },
  { id: 'json', label: 'JSON 结构化', group: '通用数据', extension: 'json', mimeType: 'application/json;charset=utf-8', description: '便于自动化脚本与 CMDB 导入' },
  { id: 'markdown', label: 'Markdown 表格', group: '通用数据', extension: 'md', mimeType: 'text/markdown;charset=utf-8', description: '直接粘贴到 Wiki / 技术文档' },
  { id: 'plain', label: '纯文本 CIDR', group: '通用数据', extension: 'txt', mimeType: 'text/plain;charset=utf-8', description: '每行一条标准 CIDR，适合管道输入' },
  { id: 'cisco-ios', label: 'Cisco IOS / NX-OS', group: '网络厂商', extension: 'cfg', mimeType: 'text/plain;charset=utf-8', description: 'SVI 接口、ACL（带反掩码）与静态路由' },
  { id: 'huawei-vrp', label: '华为 VRP', group: '网络厂商', extension: 'cfg', mimeType: 'text/plain;charset=utf-8', description: 'Vlanif 接口、ACL 与静态路由配置' },
  { id: 'h3c-comware', label: '华三 Comware', group: '网络厂商', extension: 'cfg', mimeType: 'text/plain;charset=utf-8', description: 'Vlan-interface、ACL 与静态路由' },
  { id: 'terraform-aws', label: 'Terraform (AWS)', group: '云基础设施', extension: 'tf', mimeType: 'text/plain;charset=utf-8', description: 'aws_vpc + 多可用区 aws_subnet HCL' },
  { id: 'terraform-alicloud', label: 'Terraform (阿里云)', group: '云基础设施', extension: 'tf', mimeType: 'text/plain;charset=utf-8', description: 'alicloud_vpc + alicloud_vswitch HCL' },
  { id: 'linux-iproute2', label: 'Linux iproute2', group: 'Linux 网络', extension: 'sh', mimeType: 'text/x-shellscript;charset=utf-8', description: 'ip addr / ip route 运维脚本' },
  { id: 'linux-netplan', label: 'Linux Netplan', group: 'Linux 网络', extension: 'yaml', mimeType: 'text/yaml;charset=utf-8', description: 'Ubuntu Netplan YAML 配置模板' },
  { id: 'linux-nftables', label: 'Linux nftables', group: 'Linux 网络', extension: 'nft', mimeType: 'text/plain;charset=utf-8', description: '防火墙地址集合（set）定义' },
];

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  startVlan: 10,
  gatewayPosition: 'first',
  aclNumber: 100,
  vpcCidr: '10.10.0.0/16',
  region: 'ap-southeast-1',
  interfacePrefix: 'eth0',
  projectName: 'netcalc-vpc',
};

/** 将 CidrBlock 转为通用导出条目 */
export function blockToExportItem(
  block: CidrBlock,
  mode: HostCountMode,
  meta?: { label?: string; vlan?: string; note?: string }
): ExportSubnetItem {
  const detail =
    block.version === 4
      ? analyzeIpv4(block.network, block.prefix, mode)
      : analyzeIpv6(block.network, block.prefix, mode);

  return {
    cidr: detail.cidr,
    version: block.version,
    network: detail.network,
    broadcast: detail.broadcast,
    firstUsable: detail.firstUsable,
    lastUsable: detail.lastUsable,
    mask: detail.mask,
    wildcard: detail.wildcard,
    prefix: detail.prefix,
    totalAddresses: detail.totalAddresses,
    usableHosts: detail.usableHosts,
    label: meta?.label ?? '',
    vlan: meta?.vlan,
    note: meta?.note,
  };
}

/** 从文本构建可导出条目 */
export function createExportItemFromCidrStr(
  cidrStr: string,
  mode: HostCountMode,
  label = ''
): ExportSubnetItem {
  const [ipPart, pStr] = cidrStr.split('/');
  const isV6 = (ipPart ?? '').includes(':');
  const prefix = Number(pStr ?? (isV6 ? 128 : 32));
  const block = isV6
    ? createIpv6Block(parseIpv6(ipPart ?? '::').value, prefix)
    : createIpv4Block(parseIpv4(ipPart ?? '0.0.0.0'), prefix);
  return blockToExportItem(block, mode, { label });
}

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

function resolveVlan(item: ExportSubnetItem, idx: number, opts: ExportOptions): number {
  const parsed = Number(item.vlan);
  if (item.vlan && Number.isInteger(parsed) && parsed >= 1 && parsed <= 4094) {
    return parsed;
  }
  return Math.min(4094, Math.max(1, opts.startVlan + idx * 10));
}

function resolveGateway(item: ExportSubnetItem, opts: ExportOptions): string {
  if (opts.gatewayPosition === 'last') {
    return item.lastUsable ?? item.broadcast;
  }
  return item.firstUsable ?? item.network;
}

function sanitizeIdentifier(name: string, fallback: string): string {
  const cleaned = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

/** 按指定格式生成完整导出文本 */
export function exportSubnets(
  items: ExportSubnetItem[],
  format: ExportFormat,
  partialOpts?: Partial<ExportOptions>
): string {
  const opts: ExportOptions = { ...DEFAULT_EXPORT_OPTIONS, ...partialOpts };

  switch (format) {
    case 'plain':
      return items.map((it) => it.cidr).join('\n');

    case 'csv': {
      const header = [
        '序号',
        '协议',
        '名称/备注',
        'VLAN',
        'CIDR',
        '网络地址',
        '广播/末地址',
        '首可用地址',
        '末可用地址',
        '子网掩码',
        '反掩码',
        '总地址数',
        '可用主机数',
      ].join(',');

      const rows = items.map((it, idx) =>
        [
          String(idx + 1),
          `IPv${it.version}`,
          escapeCsvCell(it.label || it.note || `Subnet-${idx + 1}`),
          escapeCsvCell(it.vlan ?? ''),
          it.cidr,
          it.network,
          it.broadcast,
          it.firstUsable ?? 'N/A',
          it.lastUsable ?? 'N/A',
          it.mask,
          it.wildcard,
          it.totalAddresses.toString(),
          it.usableHosts.toString(),
        ].join(',')
      );

      // UTF-8 BOM 确保 Windows Excel 双击直接正常显示中文
      return `\uFEFF${[header, ...rows].join('\n')}`;
    }

    case 'json': {
      const payload = items.map((it, idx) => ({
        index: idx + 1,
        version: it.version,
        label: it.label || `Subnet-${idx + 1}`,
        vlan: it.vlan ?? null,
        cidr: it.cidr,
        network: it.network,
        broadcast: it.broadcast,
        firstUsable: it.firstUsable,
        lastUsable: it.lastUsable,
        mask: it.mask,
        wildcard: it.wildcard,
        prefix: it.prefix,
        totalAddresses: it.totalAddresses.toString(),
        usableHosts: it.usableHosts.toString(),
        note: it.note ?? null,
      }));
      return JSON.stringify(payload, null, 2);
    }

    case 'markdown': {
      const lines = [
        '| # | 名称 | VLAN | CIDR | 可用范围 | 掩码 | 可用主机 |',
        '| :-: | :--- | :-: | :--- | :--- | :--- | ---: |',
      ];
      items.forEach((it, idx) => {
        const range =
          it.firstUsable && it.lastUsable ? `${it.firstUsable} – ${it.lastUsable}` : '无可用主机';
        const name = (it.label || `Subnet-${idx + 1}`).replace(/\|/g, '\\|');
        lines.push(
          `| ${idx + 1} | ${name} | ${it.vlan || '-'} | \`${it.cidr}\` | \`${range}\` | \`${it.version === 4 ? it.mask : '/' + it.prefix}\` | ${it.usableHosts.toString()} |`
        );
      });
      return lines.join('\n');
    }

    case 'cisco-ios': {
      const blocks: string[] = [
        `! ========================================`,
        `! Cisco IOS / NX-OS 子网配置片段`,
        `! 由 NetCalc Pro 生成（共 ${items.length} 条子网）`,
        `! ========================================`,
        '',
      ];
      items.forEach((it, idx) => {
        const vlan = resolveVlan(it, idx, opts);
        const gw = resolveGateway(it, opts);
        const desc = it.label || `Subnet-${idx + 1}`;
        blocks.push(`vlan ${vlan}`);
        blocks.push(` name ${sanitizeIdentifier(desc, `vlan_${vlan}`)}`);
        blocks.push(`!`);
        blocks.push(`interface Vlan${vlan}`);
        blocks.push(` description ${desc}`);
        if (it.version === 4) {
          blocks.push(` ip address ${gw} ${it.mask}`);
        } else {
          blocks.push(` ipv6 enable`);
          blocks.push(` ipv6 address ${gw}/${it.prefix}`);
        }
        blocks.push(` no shutdown`);
        blocks.push(`!`);
      });

      const v4Items = items.filter((i) => i.version === 4);
      if (v4Items.length > 0) {
        blocks.push(`! --- 标准 ACL 示例（含通配符反掩码）---`);
        blocks.push(`access-list ${opts.aclNumber} remark NetCalc Pro Generated`);
        v4Items.forEach((it) => {
          blocks.push(`access-list ${opts.aclNumber} permit ${it.network} ${it.wildcard}`);
        });
        blocks.push(`!`);
        blocks.push(`! --- 静态路由示例（请替换下一跳）---`);
        v4Items.forEach((it) => {
          blocks.push(`ip route ${it.network} ${it.mask} <NEXT_HOP_IP>`);
        });
      }
      const v6Items = items.filter((i) => i.version === 6);
      if (v6Items.length > 0) {
        blocks.push(`! --- IPv6 静态路由示例 ---`);
        v6Items.forEach((it) => {
          blocks.push(`ipv6 route ${it.cidr} <NEXT_HOP_IPV6>`);
        });
      }
      return blocks.join('\n');
    }

    case 'huawei-vrp': {
      const blocks: string[] = [
        `# ========================================`,
        `# 华为 VRP 子网配置片段`,
        `# 由 NetCalc Pro 生成（共 ${items.length} 条子网）`,
        `# ========================================`,
        `system-view`,
        '',
      ];
      items.forEach((it, idx) => {
        const vlan = resolveVlan(it, idx, opts);
        const gw = resolveGateway(it, opts);
        const desc = it.label || `Subnet-${idx + 1}`;
        blocks.push(`vlan ${vlan}`);
        blocks.push(` description ${desc}`);
        blocks.push(`quit`);
        blocks.push(`interface Vlanif${vlan}`);
        blocks.push(` description ${desc}`);
        if (it.version === 4) {
          blocks.push(` ip address ${gw} ${it.mask}`);
        } else {
          blocks.push(` ipv6 enable`);
          blocks.push(` ipv6 address ${gw} ${it.prefix}`);
        }
        blocks.push(`quit`);
        blocks.push('');
      });

      const v4Items = items.filter((i) => i.version === 4);
      if (v4Items.length > 0) {
        const aclNum = Math.max(2000, opts.aclNumber < 2000 ? 2000 : opts.aclNumber);
        blocks.push(`# --- 基本 ACL ---`);
        blocks.push(`acl number ${aclNum}`);
        v4Items.forEach((it, idx) => {
          blocks.push(` rule ${(idx + 1) * 5} permit source ${it.network} ${it.wildcard}`);
        });
        blocks.push(`quit`);
        blocks.push('');
        blocks.push(`# --- IPv4 静态路由示例 ---`);
        v4Items.forEach((it) => {
          blocks.push(`ip route-static ${it.network} ${it.mask} <NEXT_HOP_IP>`);
        });
      }
      const v6Items = items.filter((i) => i.version === 6);
      if (v6Items.length > 0) {
        blocks.push(`# --- IPv6 静态路由示例 ---`);
        v6Items.forEach((it) => {
          blocks.push(`ipv6 route-static ${it.network} ${it.prefix} <NEXT_HOP_IPV6>`);
        });
      }
      return blocks.join('\n');
    }

    case 'h3c-comware': {
      const blocks: string[] = [
        `# ========================================`,
        `# 华三 Comware V7 子网配置片段`,
        `# 由 NetCalc Pro 生成（共 ${items.length} 条子网）`,
        `# ========================================`,
        `system-view`,
        '',
      ];
      items.forEach((it, idx) => {
        const vlan = resolveVlan(it, idx, opts);
        const gw = resolveGateway(it, opts);
        const desc = it.label || `Subnet-${idx + 1}`;
        blocks.push(`vlan ${vlan}`);
        blocks.push(` description ${desc}`);
        blocks.push(`quit`);
        blocks.push(`interface Vlan-interface${vlan}`);
        blocks.push(` description ${desc}`);
        if (it.version === 4) {
          blocks.push(` ip address ${gw} ${it.mask}`);
        } else {
          blocks.push(` ipv6 address ${gw}/${it.prefix}`);
        }
        blocks.push(`quit`);
        blocks.push('');
      });

      const v4Items = items.filter((i) => i.version === 4);
      if (v4Items.length > 0) {
        const aclNum = Math.max(2000, opts.aclNumber < 2000 ? 2000 : opts.aclNumber);
        blocks.push(`acl basic ${aclNum}`);
        v4Items.forEach((it, idx) => {
          blocks.push(` rule ${(idx + 1) * 5} permit source ${it.network} ${it.wildcard}`);
        });
        blocks.push(`quit`);
        blocks.push('');
        v4Items.forEach((it) => {
          blocks.push(`ip route-static ${it.network} ${it.prefix} <NEXT_HOP_IP>`);
        });
      }
      const v6Items = items.filter((i) => i.version === 6);
      if (v6Items.length > 0) {
        v6Items.forEach((it) => {
          blocks.push(`ipv6 route-static ${it.network} ${it.prefix} <NEXT_HOP_IPV6>`);
        });
      }
      return blocks.join('\n');
    }

    case 'terraform-aws': {
      const azSuffixes = ['a', 'b', 'c'];
      const hasV6 = items.some((i) => i.version === 6);
      const vpcCidr =
        opts.vpcCidr && !opts.vpcCidr.includes(':')
          ? opts.vpcCidr
          : items.find((i) => i.version === 4)?.cidr ?? '10.10.0.0/16';

      const blocks: string[] = [
        `# Terraform AWS VPC & Subnet 配置`,
        `resource "aws_vpc" "main" {`,
        `  cidr_block                       = "${vpcCidr}"`,
        `  assign_generated_ipv6_cidr_block = ${hasV6 ? 'true' : 'false'}`,
        `  enable_dns_support               = true`,
        `  enable_dns_hostnames             = true`,
        ``,
        `  tags = {`,
        `    Name = "${opts.projectName}"`,
        `  }`,
        `}`,
        '',
      ];
      items.forEach((it, idx) => {
        const resName = sanitizeIdentifier(it.label, `subnet_${idx + 1}`) + `_${idx + 1}`;
        const az = `${opts.region}${azSuffixes[idx % azSuffixes.length]}`;
        blocks.push(`resource "aws_subnet" "${resName}" {`);
        blocks.push(`  vpc_id            = aws_vpc.main.id`);
        if (it.version === 4) {
          blocks.push(`  cidr_block        = "${it.cidr}"`);
        } else {
          blocks.push(`  ipv6_cidr_block                 = "${it.cidr}"`);
          blocks.push(`  assign_ipv6_address_on_creation = true`);
        }
        blocks.push(`  availability_zone = "${az}"`);
        blocks.push('');
        blocks.push(`  tags = {`);
        blocks.push(`    Name = "${it.label || `subnet-${idx + 1}`}"`);
        if (it.vlan) blocks.push(`    VLAN = "${it.vlan}"`);
        blocks.push(`  }`);
        blocks.push(`}`);
        blocks.push('');
      });
      return blocks.join('\n');
    }

    case 'terraform-alicloud': {
      const azSuffixes = ['a', 'b', 'c'];
      const region = opts.region.startsWith('cn-') ? opts.region : 'cn-hangzhou';
      const vpcCidr =
        opts.vpcCidr && !opts.vpcCidr.includes(':')
          ? opts.vpcCidr
          : items.find((i) => i.version === 4)?.cidr ?? '10.10.0.0/16';

      const blocks: string[] = [
        `# Terraform 阿里云 VPC & VSwitch 配置`,
        `resource "alicloud_vpc" "main" {`,
        `  vpc_name    = "${opts.projectName}"`,
        `  cidr_block  = "${vpcCidr}"`,
        `  enable_ipv6 = ${items.some((i) => i.version === 6) ? 'true' : 'false'}`,
        `}`,
        '',
      ];
      items.forEach((it, idx) => {
        const resName = sanitizeIdentifier(it.label, `vsw_${idx + 1}`) + `_${idx + 1}`;
        const zoneId = `${region}-${azSuffixes[idx % azSuffixes.length]}`;
        blocks.push(`resource "alicloud_vswitch" "${resName}" {`);
        blocks.push(`  vpc_id       = alicloud_vpc.main.id`);
        blocks.push(`  vswitch_name = "${it.label || `vsw-${idx + 1}`}"`);
        blocks.push(`  zone_id      = "${zoneId}"`);
        if (it.version === 4) {
          blocks.push(`  cidr_block   = "${it.cidr}"`);
        } else {
          blocks.push(`  # IPv6 前缀请在 VPC 已分配 IPv6 CIDR 后关联`);
          blocks.push(`  # ipv6_cidr_block = "${it.cidr}"`);
        }
        blocks.push(`}`);
        blocks.push('');
      });
      return blocks.join('\n');
    }

    case 'linux-iproute2': {
      const lines: string[] = [
        `#!/usr/bin/env bash`,
        `# Linux iproute2 子网与路由配置脚本（请先核对网卡名与下一跳）`,
        `set -euo pipefail`,
        '',
      ];
      items.forEach((it, idx) => {
        const gw = resolveGateway(it, opts);
        const flag = it.version === 6 ? '-6 ' : '';
        const vlan = resolveVlan(it, idx, opts);
        const iface = `${opts.interfacePrefix}.${vlan}`;
        lines.push(`# ${it.label || `Subnet-${idx + 1}`} (${it.cidr})`);
        lines.push(`ip link add link ${opts.interfacePrefix} name ${iface} type vlan id ${vlan}`);
        lines.push(`ip ${flag}addr add ${gw}/${it.prefix} dev ${iface}`);
        lines.push(`ip link set ${iface} up`);
        lines.push('');
      });
      lines.push(`# --- 静态路由示例 ---`);
      items.forEach((it) => {
        const flag = it.version === 6 ? '-6 ' : '';
        lines.push(`# ip ${flag}route add ${it.cidr} via <NEXT_HOP> dev ${opts.interfacePrefix}`);
      });
      return lines.join('\n');
    }

    case 'linux-netplan': {
      const lines: string[] = [
        `# Ubuntu Netplan YAML 配置模板 (/etc/netplan/01-netcalc.yaml)`,
        `network:`,
        `  version: 2`,
        `  renderer: networkd`,
        `  ethernets:`,
        `    ${opts.interfacePrefix}:`,
        `      dhcp4: false`,
        `      dhcp6: false`,
        `  vlans:`,
      ];
      items.forEach((it, idx) => {
        const vlan = resolveVlan(it, idx, opts);
        const gw = resolveGateway(it, opts);
        lines.push(`    vlan${vlan}:`);
        lines.push(`      id: ${vlan}`);
        lines.push(`      link: ${opts.interfacePrefix}`);
        lines.push(`      addresses:`);
        lines.push(`        - ${gw}/${it.prefix} # ${it.label || it.cidr}`);
      });
      return lines.join('\n');
    }

    case 'linux-nftables': {
      const v4 = items.filter((i) => i.version === 4);
      const v6 = items.filter((i) => i.version === 6);
      const lines: string[] = [
        `# nftables 地址集合定义（由 NetCalc Pro 生成）`,
        `table inet filter {`,
      ];
      if (v4.length > 0) {
        lines.push(`    set allowed_v4_subnets {`);
        lines.push(`        type ipv4_addr`);
        lines.push(`        flags interval`);
        lines.push(`        elements = {`);
        v4.forEach((it, idx) => {
          const comma = idx < v4.length - 1 ? ',' : '';
          const comment = it.label ? ` # ${it.label}` : '';
          lines.push(`            ${it.cidr}${comma}${comment}`);
        });
        lines.push(`        }`);
        lines.push(`    }`);
      }
      if (v6.length > 0) {
        if (v4.length > 0) lines.push('');
        lines.push(`    set allowed_v6_subnets {`);
        lines.push(`        type ipv6_addr`);
        lines.push(`        flags interval`);
        lines.push(`        elements = {`);
        v6.forEach((it, idx) => {
          const comma = idx < v6.length - 1 ? ',' : '';
          const comment = it.label ? ` # ${it.label}` : '';
          lines.push(`            ${it.cidr}${comma}${comment}`);
        });
        lines.push(`        }`);
        lines.push(`    }`);
      }
      lines.push(`}`);
      return lines.join('\n');
    }
  }
}
