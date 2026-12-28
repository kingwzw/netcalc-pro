# NetCalc Pro — IPv4 / IPv6 子网划分与地址治理工作台

一款面向网络工程师、云架构师与网络学习者的**纯前端、零后端、毫秒级响应**的 IPv4 & IPv6 子网划分与地址治理 Web 工作台。所有计算均在本地浏览器完成，零数据上传。

**在线体验**：https://kingwzw.github.io/netcalc-pro/

---

## 核心亮点

- **100% 自研零依赖 128-bit `BigInt` 引擎**：完全脱离第三方 IP 库与 React/DOM，精准处理 IPv4（32-bit）与 IPv6（128-bit）全部位运算与大数边界，拒绝八进制前导零与非连续掩码歧义。
- **$O(1)$ 超大规模子网虚拟滚动**：定长等分按数学公式即时计算任意 `BigInt` 索引，面对 IPv6 `/32 → /64`（**4,294,967,296** 个子网）仍可零内存展开、瞬间跳转与按 IP 反向定位高亮。
- **双口径一键切换**：默认采用**现代 RFC 口径**（IPv4 `/31` 按 RFC 3021 计 2 个可用主机、IPv6 `/127` 按 RFC 6164 计 2 个可用主机），同时支持切换**传统教材口径**（IPv4 除 `/32` 外统一 $2^h - 2$）。
- **URL 状态压缩分享 & 本地持久化**：通过浏览器原生 `CompressionStream('gzip')`（附 Base64URL 降级）将当前方案编码进 URL `#s=...`，离线打开即可完整还原；支持历史记录与方案收藏。
- **专业控制台体验**：默认暗色主题 + 亮色一键切换，等宽字体与 `tabular-nums` 对齐，单击任意数值即可复制。

---

## 七大工作台功能

| 模块 | 快捷键 | 核心能力 |
| :--- | :---: | :--- |
| **子网查算与位图** | `Alt+1` | 全属性卡片、前缀滑块、子网归属快速校验、15+ 类 RFC 特殊段识别、反向 DNS，以及可点击翻转 `0↔1` 实时反算的 32-bit / 128-bit 位图 |
| **定长等分拆分** | `Alt+2` | 前缀 / 子网数双向联动、$O(1)$ 亿级虚拟表格、`BigInt` 索引跳转、按目标 IP 瞬时定位高亮与区间导出 |
| **VLSM 规划** | `Alt+3` | Largest-First 自然边界对齐、支持增长预留 `%`、地址空间可视化占比条、剩余空闲碎片聚合汇总、内置企业园区/多 AZ 云 VPC/ISP IPv6 预设，支持**一键转入子网树微调** |
| **交互式子网树** | `Alt+4` | 逐行 `Split`（二分）、相邻 `Join`（合并）、安全上限批量展开、内联编辑名称/VLAN/备注与占用率色带 |
| **路由与地址治理** | `Alt+5` | 四合一工具：超网聚合汇总（精确等价 + 最小公共包围超网对比）、$O(n \log n)$ 冲突/包含/重复检测（附区间分布条）、IP 范围转最少 CIDR、地址池排除/差集运算 |
| **批量与配置导出** | `Alt+6` | 粘贴含注释/日志/掩码/反掩码/范围的混合脏文本自动清洗校验，实时预览并导出 **12 种格式**配置 |
| **IPv6 专项工具** | `Alt+7` | RFC 5952 规范压缩/39 字符展开/`ip6.arpa`、RFC 4193 ULA `/48` 随机前缀生成器、MAC ↔ Modified EUI-64 双向推导、IPv4-Mapped / NAT64（RFC 6052）/ 6to4 双向互转 |

---

## 支持的 12 种导出格式

| 分类 | 格式 | 扩展名 | 说明 |
| :--- | :--- | :---: | :--- |
| **通用数据** | CSV 表格 | `.csv` | 带 UTF-8 BOM，Excel 双击打开中文零乱码 |
| **通用数据** | JSON 结构化 | `.json` | 便于脚本与 CMDB 对接 |
| **通用数据** | Markdown 表格 | `.md` | 可直接粘贴至 Wiki / 技术文档 |
| **通用数据** | 纯文本 CIDR | `.txt` | 每行一条标准 CIDR，适合管道输入 |
| **网络厂商** | Cisco IOS / NX-OS | `.cfg` | SVI 接口、ACL（自动带反掩码）与静态路由 |
| **网络厂商** | 华为 VRP | `.cfg` | `Vlanif` 接口、ACL 与静态路由配置 |
| **网络厂商** | 华三 Comware | `.cfg` | `Vlan-interface`、ACL 与静态路由配置 |
| **云基础设施** | Terraform (AWS) | `.tf` | `aws_vpc` + 多可用区 `aws_subnet` HCL |
| **云基础设施** | Terraform (阿里云) | `.tf` | `alicloud_vpc` + `alicloud_vswitch` HCL |
| **Linux 网络** | Linux iproute2 | `.sh` | `ip link` / `ip addr` / `ip route` 脚本 |
| **Linux 网络** | Linux Netplan | `.yaml` | Ubuntu Netplan YAML 配置模板 |
| **Linux 网络** | Linux nftables | `.nft` | 防火墙地址集合（`set`）定义 |

---

## 快捷操作

- `Ctrl + K` / `Cmd + K`：随时聚焦顶部万能智能输入框（支持 CIDR、IP+掩码、IP+反掩码、IP 范围、单 IP）
- `Alt + 1` ~ `Alt + 7`：快速切换 7 个工作台模块
- `Escape`：关闭全局导出配置弹窗
- **单击任意结果数值**：自动复制到剪贴板并弹出轻提示

---

## 本地开发与运行

环境要求：Node.js 20+（推荐 22/24）、npm。

```bash
# 安装依赖
npm install

# 启动本地开发服务器（默认 http://localhost:5173/）
npm run dev

# 运行 Vitest 单元测试（7 个测试文件 / 28 项用例）
npm run test

# TypeScript 严格类型检查
npm run typecheck

# 构建生产静态产物（输出至 dist/）
npm run build

# 预览生产构建产物（默认 http://localhost:4173/）
npm run preview
```

> **Windows PowerShell 提示**：若执行 `npm` 时提示“在此系统上禁止运行脚本（`npm.ps1`）”，可直接改用 `npm.cmd run dev`，或在当前用户执行一次 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` 解除限制。

---

## 目录结构

```text
├── .github/workflows/deploy.yml  # GitHub Actions 自动测试并发布 GitHub Pages
├── index.html                    # 入口 HTML（含防主题闪烁内联脚本）
├── vite.config.ts                # Vite 与 Vitest 配置（base: './' 适配子路径）
├── src/
│   ├── core/                     # 纯 TypeScript 零依赖 BigInt 核心引擎
│   │   ├── types.ts              # 统一类型与大数格式化工具
│   │   ├── ipv4.ts               # IPv4 32-bit 解析、掩码、RFC 分类与 rDNS
│   │   ├── ipv6.ts               # IPv6 128-bit 解析、RFC 5952 压缩与特殊前缀
│   │   ├── smartParser.ts        # 万能单框解析与批量脏文本清洗
│   │   ├── subnetting.ts         # 定长 O(1) 虚拟访问器 / VLSM / 子网树
│   │   ├── governance.ts         # 范围转 CIDR / 超网聚合 / 冲突检测 / 差集
│   │   ├── ipv6Tools.ts          # EUI-64 / ULA / NAT64 / 6to4 工具
│   │   ├── exporters.ts          # 12 种多厂商配置与数据格式导出器
│   │   ├── presets.ts            # 内置实战场景预设模板
│   │   ├── shareState.ts         # URL Hash gzip 压缩分享与本地历史/收藏
│   │   └── __tests__/            # Vitest 单元测试套件
│   ├── context/AppContext.tsx    # 全局状态、快捷键、主题与分享管理
│   ├── components/               # 布局、位图、虚拟表格、导出抽屉、复制组件
│   └── pages/                    # 7 大工作台页面
```

---

## 部署到 GitHub Pages

本项目已内置 `.github/workflows/deploy.yml` 并在 `vite.config.ts` 中配置 `base: './'`：

1. 在仓库 **Settings → Pages → Build and deployment → Source** 中选择 **GitHub Actions**。
2. 推送代码到 `main` 分支，GitHub Actions 会自动执行 `npm ci` → `npm run test` → `npm run build` 并发布 `./dist`。
3. 构建完成后即可通过 `https://<用户名>.github.io/<仓库名>/` 在线访问。
