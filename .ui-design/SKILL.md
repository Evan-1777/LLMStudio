---
name: ui-design-mono
description: >-
  用于新建界面、给现有产品增加功能、迁移旧规范、调整或审查页面（简约黑白，v0.4.0）。
  指导功能归属、渐进式披露、跨端布局、控件与文案一致性，提供 React Web 及原生平台接入规范。
---

# UI 设计规范包（简约黑白 / `mono` · v0.4.0）

**已有项目升级**。先在旧目录和自动发现路径之外单独解压新版，直接读取新版 `spec/07-migration.md`。先盘点旧接入、备份和本地差异，再替换受管文件。禁止直接解压覆盖。

首次安装时，本规范包可解压至 `.agents/skills/ui-design-mono/` 作为 Agent Skill 自动加载，也可解压至项目 `.ui-spec/` 目录由项目规则文件显式引用。

## 1. 开始设计

新建、局部修改和升级都先读 `spec/00-principles.md` §6。涉及界面外观或排布时，先读 `spec/01-foundations.md` §1–2、§8 的角色标尺与 `spec/02-layout.md` §1、§4–5 的工作区、热区与宽度规则。调整分段或滑块另读 01 §7。

- **新建**。确定任务与共用控件，按 03 §1 配对状态。手机导航和页面转换见 02 §6–7。
- **局部修改**。核对现有任务、对象、频率、同类控件和入口。说明调整默认布局的实际限制、替代方式与验证结果。
- **完整迁移**。从新版 `spec/07-migration.md` 盘点旧功能，按当前生效规则逐项核对页面和状态。移动端重组任务，未经确认不能裁剪功能。

按钮和菜单只用能说清动作的最短常用词。禁止生造词、生僻词和整句说明。歧义或风险动作保留对象，按平台规范提供可访问名称。

按任务补读下表，所有色彩、圆角和间距取自包内语义 Token。

| 涉及内容 | 读取 |
|---|---|
| 桌面窗口与密度、侧栏、手机悬浮底栏与动态顶栏、搜索、多选、编辑及底部面板 | `spec/02-layout.md` |
| 共用控件尺寸与排版、图标、材质与降级、动效、精密滑块和分段切换 | `spec/01-foundations.md` |
| 按钮前景与背景配对、状态反馈、短标签、校验与确认 | `spec/03-states-and-copy.md` |

## 2. 平台接入

- Flutter、React Native 与原生桌面端按 `spec/05-non-react-guide.md` 映射 `tokens/tokens.json`，不绑定 Web 组件库。
- React Web（含 Capacitor、WebView 桌面端）使用 `lucide-react`（备选 `@phosphor-icons/react`，单项目只选一套）。无第三方 UI 库的轻量原型或沙箱可直接用 `tokens/tokens.css`。

正式 React Web 交付按 `spec/04-react-radix.md` 接入 `@radix-ui/themes`，遵循以下导入顺序。

```tsx
import '@radix-ui/themes/styles.css';
import './path/to/tokens/tokens.css';
import './styles/app.css';
```

- 从 `tokens/radix-theme.json` 读取基线 `<Theme>` props（`mono`: gray=`slate` accent=`gray`），并在根节点同步 `data-theme`、`data-appearance` 与 `.dark`。
- **单一 CSS 覆写入口**：仅允许通过 `--ui-override-font-*` 与 `--ui-override-accent*` 调整字体和可选强调色；不要并行修改 Radix `accentColor` prop。

## 3. 交付

按 `spec/06-checklist.md` 实测适用场景。核对包版本、覆写白名单和文件摘要时查 `manifest.json`。
