# 05 非 React 平台参考指南

本规范面向 Flutter、React Native（Expo）、原生手机和桌面端（Qt / SwiftUI / AppKit / WinUI 等）项目。非 React 项目不强制绑定 Radix Themes 或 `lucide-react`，而是复用同一套语义 Token、布局秩序与交互准则。

## 1. 消费机器可读 Token

从导出包的 `tokens/tokens.json` 读取结构化 JSON（包含 `base` 与所选主题的 `modes.light` / `modes.dark`）：

- **色彩空间**：主题色值以 OKLCH 字符串存储。目标框架不原生支持 OKLCH 时，在构建或主题映射层一次性转换为 sRGB / Hex / `Color.fromARGB`，严禁在业务组件内零散手写色值。
- **表面层级**：保留 `surface.canvas` / `surface.panel` / `surface.elevated` / `surface.subtle` 四类角色，按当前模式读取实际明度，用于低边框分层；深色模式 `shadow.float` 为 `none`，改由明度抬升体现层次。
- **基础标尺**：直接映射 `space`（4px 步进）、`radius`（`8/12/9999px` 统一柔和圆角）、`breakpoint`（MD3 5 档断点）、`touch.minTarget`（`44`）、`motion.duration`（`150/200ms`）与 `font.sans` / `font.mono`。
- **覆写边界**：跨项目同样仅允许替换字体（`Google Sans Flex` + `HarmonyOS Sans SC` 回退或品牌字体）与可选强调色（`accent.*`），保持表面梯队与圆角一致。

## 2. 平台映射建议

| 规范概念 | Flutter | React Native (Expo) | 原生桌面端 |
|---|---|---|---|
| 主题切换 | `ThemeData` Light/Dark + `ThemeExtension` | `ThemeContext` / StyleSheet Token 表 | 系统外观监听 + 语义色资源 |
| 独立工作区 | 外距与圆角 Material，内容沿轮廓裁切 | 外层留距，内层 `borderRadius` | 系统窗口内的独立内容面保留圆角，拖动边界可辨 |
| 导航与悬浮材质 | 限定裁切范围的 `BackdropFilter` | 按需 `BlurView` | 系统原生材质 |
| 精密调节的整体胶囊滑块 | `CustomPainter` 绘制轨道与填充 | 手势驱动圆角槽与内填充条 | 自绘槽内填充 |
| 滑动分段切换器 | `AnimatedAlign` / 圆角矩形选中块 | `Animated.View` 位移滑块 + `Pressable` | 原生分段控件 |
| 图标体系 | `lucide_icons` 或同风格线性图标 | `lucide-react-native` | 线性 SVG / SF Symbols |

## 3. 平台接入

1. 按平台逻辑单位映射 `spec/01-foundations.md` 的字号、圆角和控件标尺。按 `spec/02-layout.md` §1 区分独立工作区、通栏正文与系统边缘。使用 `LayoutBuilder` / `onLayout` 等响应局部宽度变化，按 02 §5 处理分段组宽，保留 01 §7 的轨道、内外圆角、项高、内距与选中轮廓。
2. 通过平台安全区与命中测试 API 落实热区要求，检查实际可点范围。图标按 `spec/00-principles.md` §4 取舍，用 `semanticLabel` / `accessibilityLabel` 等提供无障碍名称。
3. 以平台原生语义表达 `spec/03-states-and-copy.md` 中的状态、焦点和错误关联。
4. **字体分发**：英文 `Google Sans Flex` 与中文 `HarmonyOS Sans SC` 按需子集加载，不无条件塞入超大未裁切字库导致包体膨胀。
5. **导航与返回**。按 `spec/02-layout.md` §6 用滚动偏移收紧标题，内容经过时显示材质，回顶还原。手机多目的地使用悬浮底栏，每项保留自己的导航栈和滚动位置。系统返回手势与可见返回动作都回到原项。按安全区和键盘遮挡调整内容与输入区，恢复后末项仍可见。
6. **外观与偏好**。显式局部外观优先，撤销后恢复父级或系统外观。映射 `glass.surface`、`glass.border` 和平台模糊材质。减少透明度、性能不足或无模糊能力时改用 `glass.fallbackSurface` 并停用模糊。减少动效时直接更新标题状态。保留按下、选中和焦点反馈。
7. **控件与窗口**。以 01 §8 的角色映射原生控件，保留平台文字缩放、最小热区和默认焦点外观。按 01 §7 区分精密调节和播放定位。使用平台滑块时保留手势、辅助技术调节和当前值反馈。按 03 §1 成对映射按钮前景与背景。桌面使用窗口激活事件和系统标题区，按 02 §1 恢复选中与焦点。
8. **手机页面**。按 02 §7 对应到平台导航栈、原生选择菜单、底部面板和键盘避让。把取消、交互式关闭和系统返回交给同一份草稿状态处理。为依赖手势的操作提供读屏和可见入口，例如拖动改期也可通过时间输入完成。
