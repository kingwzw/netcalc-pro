/**
 * 内置实战场景预设模板
 * 涵盖企业园区 VLSM、云多可用区 VPC、ISP IPv6 /48、路由聚合冲突排查与批量脏文本
 */

import type { VlsmRequirement } from './types';

export interface VlsmPreset {
  id: string;
  name: string;
  description: string;
  parentCidr: string;
  version: 4 | 6;
  requirements: VlsmRequirement[];
}

export const VLSM_PRESETS: VlsmPreset[] = [
  {
    id: 'enterprise-campus',
    name: '企业园区三层网络',
    description: '10.10.0.0/16 · 含办公、研发、无线、服务器区及核心 P2P 互联',
    parentCidr: '10.10.0.0/16',
    version: 4,
    requirements: [
      { id: 'c1', name: '员工有线办公', hostCount: 1800, growthPercent: 20, vlan: '10', color: '#06b6d4' },
      { id: 'c2', name: '无线 Wi-Fi 访客与终端', hostCount: 950, growthPercent: 15, vlan: '20', color: '#10b981' },
      { id: 'c3', name: '研发测试服务器区', hostCount: 450, growthPercent: 20, vlan: '30', color: '#6366f1' },
      { id: 'c4', name: '生产核心业务区', hostCount: 220, growthPercent: 10, vlan: '40', color: '#f59e0b' },
      { id: 'c5', name: 'DMZ 对外服务区', hostCount: 60, growthPercent: 0, vlan: '50', color: '#ec4899' },
      { id: 'c6', name: '设备管理带外网', hostCount: 50, growthPercent: 0, vlan: '99', color: '#8b5cf6' },
      { id: 'c7', name: '核心-汇聚 P2P-1', hostCount: 2, growthPercent: 0, vlan: '301', color: '#14b8a6' },
      { id: 'c8', name: '核心-防火墙 P2P-2', hostCount: 2, growthPercent: 0, vlan: '302', color: '#3b82f6' },
    ],
  },
  {
    id: 'cloud-multi-az',
    name: '云上多可用区 VPC',
    description: '172.16.0.0/16 · 三可用区公网/私网/数据库/K8s Pod 规划',
    parentCidr: '172.16.0.0/16',
    version: 4,
    requirements: [
      { id: 'a1', name: 'K8s-Pod-AZ-A', hostCount: 4000, growthPercent: 0, vlan: '101', color: '#06b6d4' },
      { id: 'a2', name: 'K8s-Pod-AZ-B', hostCount: 4000, growthPercent: 0, vlan: '102', color: '#10b981' },
      { id: 'a3', name: 'App-Private-AZ-A', hostCount: 500, growthPercent: 20, vlan: '111', color: '#6366f1' },
      { id: 'a4', name: 'App-Private-AZ-B', hostCount: 500, growthPercent: 20, vlan: '112', color: '#8b5cf6' },
      { id: 'a5', name: 'App-Private-AZ-C', hostCount: 500, growthPercent: 20, vlan: '113', color: '#3b82f6' },
      { id: 'a6', name: 'Public-NAT-ALB-A', hostCount: 120, growthPercent: 0, vlan: '201', color: '#f59e0b' },
      { id: 'a7', name: 'Public-NAT-ALB-B', hostCount: 120, growthPercent: 0, vlan: '202', color: '#ec4899' },
      { id: 'a8', name: 'RDS-Cluster-Subnet', hostCount: 100, growthPercent: 0, vlan: '210', color: '#14b8a6' },
    ],
  },
  {
    id: 'isp-ipv6-48',
    name: 'ISP IPv6 /48 站点规划',
    description: '2001:db8:cafe::/48 · 按 /52、/56、/64 多级前缀规划',
    parentCidr: '2001:db8:cafe::/48',
    version: 6,
    requirements: [
      { id: 'v1', name: '华东核心数据中心', targetPrefix: 52, vlan: '10', color: '#06b6d4' },
      { id: 'v2', name: '华北办公园区', targetPrefix: 56, vlan: '20', color: '#10b981' },
      { id: 'v3', name: '华南研发中心', targetPrefix: 56, vlan: '30', color: '#6366f1' },
      { id: 'v4', name: '边缘接入 PoP-A', targetPrefix: 60, vlan: '40', color: '#f59e0b' },
      { id: 'v5', name: '管理面网段', targetPrefix: 64, vlan: '99', color: '#ec4899' },
      { id: 'v6', name: '核心互联 P2P (/127)', targetPrefix: 127, vlan: '300', color: '#8b5cf6' },
    ],
  },
];

export const GOVERNANCE_SUMMARY_SAMPLE = `# BGP 连续与相邻路由聚合样例
10.20.0.0/24  核心办公 A
10.20.1.0/24  核心办公 B
10.20.2.0/24  核心办公 C
10.20.3.0/24  核心办公 D
10.20.4.0/23  研发楼
10.20.6.0/24  测试环境
10.20.8.0/22  生产机房`;

export const GOVERNANCE_CONFLICT_SAMPLE = `# 故意包含重复、父子包含与部分重叠的网段列表
10.10.0.0/16   总部总地址池
10.10.4.0/22   研发中心网段（被总部包含）
10.10.5.0/24   测试子网（被研发与总部包含）
10.10.5.0/24   重复录入的测试子网
192.168.10.0/24  分支 A
192.168.10.128/25  分支 A 拆分子网
172.16.0.0/20  云端 VPC
172.16.12.0/22 云端重叠段`;

export const GOVERNANCE_EXCLUDE_POOL_SAMPLE = `10.50.0.0/16  总可分配地址池`;
export const GOVERNANCE_EXCLUDE_BLOCK_SAMPLE = `# 已占用的业务与保留网段
10.50.0.0/22    核心业务已占
10.50.10.0/24   监控系统
10.50.100.0/24  防火墙 DMZ`;

export const BATCH_DIRTY_TEXT_SAMPLE = `# 以下为混杂注释、掩码、反掩码、范围与异常行的批量清洗样例
10.10.1.0/24            # 核心交换机管理
192.168.20.1 255.255.255.0   办公区 VLAN20
172.16.8.1 0.0.3.255    |    OSPF 通配符反掩码区
10.20.0.10 - 10.20.0.25,     临时测试地址范围
2001:db8:abcd:0001::1/64     IPv6 生产网段
// 这是一行双斜杠注释，会自动跳过
invalid-entry-line-error     故意制造的错误行测试
203.0.113.0/24               DMZ 出口文档示例段`;
