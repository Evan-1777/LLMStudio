# 04 React 与 Radix Themes 强制接入规范

正式 React Web 工程（含 Capacitor、WebView 桌面端）须让 Radix 与自定义控件共享语义 Token 和覆写入口。轻量原型与沙箱的适用边界见 `SKILL.md`。

## 1. 必选依赖与样式导入顺序

- **核心依赖**：`react`、`react-dom`、`@radix-ui/themes`、`lucide-react`（备选 `@phosphor-icons/react`，单项目内仅选一套图标库，禁止混用）。
- **强制导入顺序**（应用入口文件，如 `src/main.tsx`）：

```tsx
import '@radix-ui/themes/styles.css';
import './generated/tokens.css'; // 下游项目为规范包内的 tokens/tokens.css
import './styles/app.css';
```

必须先导入 `@radix-ui/themes/styles.css`，再导入 `tokens.css`，确保编译生成的 `.radix-themes` 桥接规则覆盖 Radix 默认色板变量。

## 2. `<Theme>` 接入与双模式属性同步

- 从 `tokens/radix-theme.json` 读取当前 `theme`（`mono` / `warm`）与 `appearance`（`light` / `dark`）对应的基线 props 传入 `<Theme>`。
- `mono` 基线固定为 `grayColor: "slate"`、`accentColor: "gray"`；`warm` 基线固定为 `grayColor: "sand"`、`accentColor: "bronze"`。禁止在业务组件上零散添加 `highContrast` 补丁修正主色偏灰问题，统一由 `tokens.css` 的桥接层把 `--accent-9` 等映射为高对比近黑/近白或陶土色。
- 在 `document.documentElement` 设置包内可用的 `data-theme`。手动外观同步 `data-appearance`、`.dark` 和 Radix 的 `appearance`。跟随系统时移除手动属性与类，监听系统外观变化，同步 Radix 预设。
- 局部反转在同一容器显式设置主题与外观，配套嵌套 `<Theme>`。检查弹层挂载位置是否继承该作用域。显式外观优先，撤销后按祖先深色类与系统偏好解析，覆写继承见 `spec/01-foundations.md` §4。

## 3. Radix Themes 内部变量桥接清单

编译后的 `tokens.css` 在 `[data-theme="<id>"] .radix-themes, .radix-themes[data-theme="<id>"]` 作用域内建立以下映射（权重高于 Radix 默认 `[data-accent-color]`）：

| 语义 Token | Radix 内部变量 | 作用 |
|---|---|---|
| `--ui-surface-canvas` | `--color-background` | 页面主背景 |
| `--ui-surface-panel` | `--color-surface`、`--color-panel-solid` | 面板与组件容器底色 |
| `--ui-accent-solid` | `--accent-9`、`--accent-indicator`、`--accent-track` | 实心按钮、开关、进度轨道主色 |
| `--ui-accent-hover` | `--accent-10` | 主色悬停态 |
| `--ui-accent-text` | `--accent-11` | 强调色文字与链接 |
| `--ui-accent-soft` | `--accent-a3` | 浅强调选中底色 |
| `--ui-accent-contrast` | `--accent-contrast` | 实心主色前景字色 |
| `--ui-border-focus` | `--focus-8` | 焦点环颜色 |
| `--ui-font-sans` | `--default-font-family` | Radix 组件默认正文/UI 字体 |
| `--ui-font-mono` | `--code-font-family` | Radix 代码字体 |

`radius="medium"` 是 Radix 的分级预设，不能直接当作控件圆角标尺。主题作用域内，生成样式将标准 `size="2"` 的 Button、IconButton 外框和 TextField.Root 的 `--text-field-border-radius` 映射到 `--ui-radius-ctrl`，使输入内层跟随外框。组件显式指定的半径（如圆形按钮的 `full`）、其他尺寸与无主题标记的页面沿用原样。不要覆盖整套 Radix 半径变量。

## 4. 单一 CSS 覆写入口

下游 React 项目自定义品牌字体或强调色时，**仅允许通过 CSS 变量覆写**（不要并行修改 Radix `<Theme accentColor="...">` prop，避免双轨割裂）：

```css
:root {
  --ui-override-font-sans: "Custom Sans", "HarmonyOS Sans SC", sans-serif;
  --ui-override-accent: oklch(48% 0.14 250);
  --ui-override-accent-hover: oklch(42% 0.14 250);
  --ui-override-accent-soft: oklch(91% 0.04 250);
  --ui-override-accent-contrast: oklch(98.5% 0.004 250);
}
```

- `--ui-override-accent-text` 未显式设置时默认回退至 `--ui-override-accent`。
- `--ui-override-font-display` 与 `--ui-override-font-mono` 可按需单独覆盖。
- 字体加载遵守 `spec/01-foundations.md`：英文 `Google Sans Flex` 使用可变字体，中文 `HarmonyOS Sans SC` 使用按 `unicode-range` 切分的子集分包加载。

## 5. 组件变体与低边框约束

- 按 `spec/00-principles.md` §4 选择 `IconButton`（`lucide-react` + `aria-label`）或短标签 `Button`。必要的补充提示用 `Tooltip`（`delayDuration={350}`）。
- 常规操作优先 `ghost` 或 `soft`，重复行内动作优先 `ghost`，主操作按需用 `solid`。检查负边距是否导致热区重叠。自定义按钮遵循 `spec/03-states-and-copy.md` §1。不要给所有变体统一覆盖 `:hover` 和 `:active`，实心按钮保留 Radix 的强调色和反色文字组合。
- 按 `spec/01-foundations.md` §7 区分精密参数和播放定位。精密调节可定制原生 `range` 或 Radix 滑块的轨道与填充，保留键盘步进和读数。播放定位提供当前时间和可拖动位置。分段切换可定制 Radix `SegmentedControl`。移除分段根节点的 `radius="full"`，分别设置根、选中块与悬停层的圆角。根内距与指示器 inset 只计一次。同步覆盖两套活动及非活动标签内层的字重、字距和内距，计数按 01 §7 单独排版。工具行在局部设置尺寸，检查按钮、图标槽和输入内层的最小高及负边距。按 `spec/02-layout.md` §5 决定宽度，不能由组件库的尺寸档位推断是否满行。
- 分区、局部重排和触控遵循 `spec/02-layout.md`。容器宽度变化可用 CSS 容器查询或 `ResizeObserver` 响应。

## 6. Web 与 Electron 导航

窗口控件、拖动区和可点击区分开。手机按 `spec/02-layout.md` §6 监听实际滚动容器，用内容起点控制标题与玻璃背景。按 02 §4 计入安全区，用实测底栏高度设置内容留白与滚动内边距。输入时检查可视视口并响应键盘尺寸变化。将详情与返回写入应用导航历史，恢复选中项和滚动位置。选中目的地用 `aria-current="page"`。减少动效时停用滚动位移，透明度和宿主降级按 `spec/01-foundations.md` §5–6。

- **窗口与快捷键**。按 02 §1 选择密度。Electron 自绘标题区将按钮、菜单、搜索和可选文本排除出拖动区。浏览器内不模拟系统控制键。菜单标注本平台快捷键，输入控件和输入法组合期间不抢占文本命令。
- **手机编辑与返回**。按 02 §7 将详情、搜索范围和选中对象关联到导航状态。模态面板限制焦点在面板内，关闭后回到触发项。由最上层处理 Escape 或返回，避免一次操作同时关闭面板和退出页面。按实际可见高度调整输入区，不重复叠加键盘高度和底部安全区。
