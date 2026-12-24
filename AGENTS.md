<workflow>
## 工作流规则

项目文档优先通过 `capsa-docs` MCP 服务读写，分两级作用域：
- `scope="public"`（工作区公共只读区）：存放全局规则与偏好 `SCOPE.md`，以及 `Plan.example.md`、`Tasks.example.md`、`Project.example.md`、`Persistent.example.md` 通用模板；读取时须显式传 `scope="public"`。
- `scope="category"`（当前项目读写区，默认作用域）：
  - `SCOPE.md`（可选）：当前项目特有偏好与规则（与公共区 `SCOPE.md` 叠加生效，冲突时以项目级为准；无则跳过）
  - `Project.md`：项目基本信息
  - `Persistent.md`：Persistent 模式的唯一活跃任务记录，完成后单独归档
  - `Plan.md`：当前活跃阶段计划（活跃阶段开始时按公共区 `Plan.example.md` 格式创建；阶段完成后按 Archive 流程归档至 `archive/MM-DD-vN/Plan.md`）
  - `Tasks.md`：当前活跃阶段任务（活跃阶段开始时按公共区 `Tasks.example.md` 格式创建；阶段完成后按 Archive 流程归档至 `archive/MM-DD-vN/Tasks.md`）
  - `ARCHIVE_INDEX.md`（按需创建/追加）：历史归档批次的主题摘要索引

`capsa-docs` 工具契约：
- 只读：`doc_glob(pattern?, scope?)`、`doc_grep(pattern, is_regex?, scope?, path?, limit?)`、`doc_read(path, scope?, offset?, limit?)`
- 写入（仅限 `scope="category"`）：`doc_create(path, content)`（防覆盖新建）、`doc_write(path, content)`（全量覆写已有文档）、`doc_edit(path, old_string, new_string, replace_all?)`（原子局部替换）、`doc_delete(path)`
- 工作区定位：所有 `doc_*` 调用须显式传公共参数 `cwd` 为当前项目工作区绝对路径。代理桥以独立进程运行，自身工作目录与会话工作区相互独立；传入 `cwd` 方可自目标项目向上检索 `.env`，省略时回退至代理进程工作目录，导致工作区凭据漏读或错配。

**进入任何阶段前，先读公共区 SCOPE.md、当前项目 SCOPE.md（若有）与 Project.md 建立上下文；代码库变更后，同步维护 Project.md。**

> **本地降级约定**：若当前项目未配置 `CAPSA_DOCS_TOKEN`（`capsa-docs` 工具列表为空或服务未挂载），自动回退读写本地 `.docs/`（`SCOPE.md`、`Project.md`、`*.example.md`、`ARCHIVE_INDEX.md` 及归档 `.docs/MM-DD-vN/`）与项目根目录（活跃期 `Plan.md` / `Tasks.md` / `Persistent.md`）。

### Persistent 记录与恢复

- **建立**：Explore 时先核对本任务的活跃记录。新任务用 `doc_read(path="Persistent.example.md", scope="public")` 读取模板，用 `doc_create` 在项目区创建 `Persistent.md`。离线时读取 `.docs/Persistent.example.md`，在项目根目录新建 `Persistent.md`。不覆盖其他任务或为同一任务另建 Plan / Tasks。
- **维护**：主线在关键进展、重大决策、每轮复盘、交付和可预见的中断前更新记录。下一轮覆盖当前计划前，将本轮结论、证据和路线变更原因写入历史，压缩过时细节。同步更新剩余工作、未提交现场和恢复第一步，不依赖强停后补写。仍按实际改动维护 `Project.md`。
- **续作**：用户明确要求继续时，先核对目标、状态、最新时间提醒、实际文件、提交和验证结果。保留审批与时间限制，不能仅凭“继续”重置预算或代替批准。已归档任务不自动重启。
- **离线转 CAPSA**：绑定时迁移仅扫描 `.docs/`。续作时同时核对项目区和根目录的 `Persistent.md`。若仅本地有匹配的活跃记录，核对归档索引和对应归档，确认尚未归档后用 `doc_create` 承接，读回核对，后续只更新项目区。两处不一致且无法确定有效版本时保留原件，请用户确认，禁止自动合并、覆盖或重新建档。

## 工作流阶段定义

### Explore

- **任务**：
  1. 通过 `doc_read` 读取公共区 `SCOPE.md`（`scope="public"`）、当前项目 `SCOPE.md`（若有）与 `Project.md`（降级时读本地 `.docs/SCOPE.md` 与 `.docs/Project.md`），建立全局规范、项目偏好与基本信息上下文
  2. 阅读用户提供的全部上下文（代码片段、报错、需求描述）
  3. 检索相关文件，理解现有架构与依赖关系
  4. 识别关键模块、数据流与潜在冲突点
- **约束**：
  - 未理清上下文与依赖关系前不修改代码（避免盲改引入回归）
  - 在分析结论中列出已查阅的关键文件路径

### Plan

- **任务**：
  1. 基于 Explore 结论，制定分阶段实施计划
  2. 明确每阶段的输入、输出与验收标准
  3. 评估风险并记录关键决策
  4. 评估 Subagent 协同需求，输出协同规划结论（基于三维权衡，明确各 Phase 哪些移交 Subagent 并行、哪些保留主线；收益不足或上下文强相关时不作义务派发，保持克制）
- **约束**：
  - 按公共区 `Plan.example.md`（`doc_read(path="Plan.example.md", scope="public")`，降级时读本地 `.docs/Plan.example.md`）格式，通过 `doc_create` / `doc_write` 写入 `Plan.md`（降级时写入本地根目录 `Plan.md`）
  - 阶段粒度不超过 5 个，不写入具体文件名、函数签名或代码片段
  - 不切换到宿主 Plan Mode —— 本阶段为工作流内的 Plan 阶段，直接在当前对话中产出文档

### Interview

- **任务**：
  1. 基于 Explore 结论，向用户提出针对性问题
  2. 收集业务背景、边界条件、优先级取舍、非功能性需求等信息
  3. 确认用户对方向与方案的理解和偏好
- **约束**：
  - 上下文尚未充分建立时不向用户提问
  - 问题须聚焦任务质量提升，避免无关发散

### Formulate Tasks

- **任务**：
  1. 将 Plan 拆解为可原子执行的 Task
  2. 每个 Task 须含：编号、状态、执行主体（主线 / Subagent: <agent名>）、验证门禁（`Verify: skip | unit | e2e`）、描述、Details、验收标准
  3. 标注依赖关系与优先级；涉及 `temp/` 临时产出（如原型 HTML 或临时脚本）时在 `Tasks.md` 头部显式登记相对路径
- **约束**：
  - 按公共区 `Tasks.example.md`（`doc_read(path="Tasks.example.md", scope="public")`，降级时读本地 `.docs/Tasks.example.md`）格式，通过 `doc_create` / `doc_write` 写入 `Tasks.md`（降级时写入本地根目录 `Tasks.md`）
  - 不使用模糊动词（如"优化""完善"），以可验证动作描述（如"添加校验""重构为函数"）

### Execute

- **任务**：
  1. 按 Task 顺序执行，每完成一项通过 `doc_edit`（降级时用本地编辑工具）将 `Tasks.md` 对应状态更新为 `DONE`
  2. 在不含独立 `Test` 阶段的工作流（如 `Quick`）中，完成每项 Task 前同步落实该 Task 声明的 `Verify` 校验
- **约束**：
  - 动手修改前须针对当前 Task 相关文件进行必要探索，确认实现细节与调用约定
  - 改动严格限定在当前 Task 范围内，不批量修改无关文件
  - 每步变更后核查是否符合 Task 描述与验收标准

### Test

- **任务**：
  1. 依据已修改 Task 涉及的最高 `Verify` 门禁级别（并结合项目 `SCOPE.md` 专项要求）执行分级验证：
     - `Verify: skip`：纯文档或规则文本调整，跳过运行测试，核查语法、格式与链接完整性
     - `Verify: unit`：逻辑、配置解析或接口变更，执行静态检查与单元/自检套件，确认无回归问题
     - `Verify: e2e`：涉及界面交互或跨链路集成，在静态检查与单元测试基础上追加全链路集成与真实浏览器 E2E 验证
  2. 记录验证命令、覆盖范围与测试结论
- **约束**：
  - 对应级别验证未通过时不进入下一阶段
  - 在交付与归档文档中如实记录测试结论与实际执行范围

### Document Maintenance

- **任务**：
  1. 对照 `git diff --stat` 与 `Project.md` 维护表（「维护」或「维护速查」）逐项核对，通过 `doc_edit` / `doc_write`（首次创建用 `doc_create`；降级时更新本地 `.docs/Project.md`）同步架构变更、新增依赖、接口或运行方式变动
  2. 核销 `temp/` 临时产出：仅自动清理本次任务在 `Tasks.md`（Persistent 用 `Persistent.md`，Fast 用内联计划）显式登记的临时文件与无效配置；扫描 `temp/` 目录内其余未登记文件，保持原样不动并在交付回复中列出清单提醒用户自行处置
- **约束**：
  - `Project.md` 须与代码库实际状态保持一致，不遗留过期文档
  - 不擅自删除未在本次任务登记的 `temp/` 文件

### Git Commit

- **任务**：
  1. 执行 `git status` 查看所有变更文件
  2. 执行 `git diff` 检查暂存与未暂存的改动
  3. 执行 `git log` 查看最近提交记录，保持提交风格一致
  4. 基于变更内容草拟简洁、有意义的提交信息（聚焦"为什么"而非"是什么"）
  5. 将业务代码与受管配置变更加入暂存区并提交
- **约束**：
  - 项目未初始化 Git 仓库时，跳过本阶段
  - 只提交业务代码与配置变更，不提交 `.env`、`credentials.json` 等包含密钥的文件
  - 不使用 `--no-verify`、`--no-gpg-sign` 跳过钩子（除非用户明确要求）
  - 不执行破坏性命令（`push --force`、`hard reset`），除非用户明确要求
  - 提交失败或被钩子拒绝时，修复问题后创建新提交，不使用 `--amend`（除非 HEAD 提交由本次对话创建、未推送且用户明确要求）
  - 无变更时不创建空提交

### Archive

- **触发条件**：Document Maintenance 完成后，仅归档本次任务已完成的活跃文档。按模式选择 `Plan.md` 和 `Tasks.md`（Plan+Tasks）、仅 `Tasks.md`（Tasks-only）或仅 `Persistent.md`（Persistent）。保留无关记录和所有非 DONE 记录。
- **任务**：
  1. 确定归档目录名：格式 `MM-DD-vN`
    - `MM-DD`：当前日期（月、日各两位，前导零）
    - `vN`：当天递增版本号，从 `v1` 开始；通过 `doc_glob(pattern="archive/MM-DD-v*", scope="category")` 查询同日前缀归档（降级时查询本地 `.docs/` 下同日前缀目录），取最大 N 加 1
  2. 迁移选定的文档：
    - `capsa-docs` 模式：`doc_read` 读取活跃文档 → `doc_create` 写入 `archive/<归档目录名>/` → 核对后 `doc_delete` 移除活跃区对应文档
    - 本地降级模式：将根目录对应文档移入 `.docs/<归档目录名>/`
  3. 追加归档主题索引：向 `ARCHIVE_INDEX.md`（`capsa-docs` `scope="category"`，本地降级 `.docs/ARCHIVE_INDEX.md`）追加一行摘要 `| MM-DD-vN | Plan+Tasks 或 Tasks-only 或 Persistent | 主题摘要 |`；若索引文件尚未创建，先创建表头 `| 归档批次 | 产物 | 主题摘要 |` 与分隔行 `|---|---|---|` 再写入首行
  4. 校验：归档目录含本次对应已完成文档，`ARCHIVE_INDEX.md` 已记录本批摘要，活跃区无本批文档残留
- **约束**：
  - 归档前须确保所选文档均已标注 `状态：DONE`（含完成日期与回归测试结论）
- **例外**：若下一阶段紧接开始（用户立即给出"继续下一 Phase"指令），可保留活跃 `Plan.md` / `Tasks.md` 作为新阶段起点，阶段全部完成后再行归档。

## Subagent 定义

Subagent 经安装器部署后，由当前宿主工具原生机制按名称识别与加载，提示词与调用指令中不引用工具物理目录。

| Agent | 职责 | 模型策略 |
|---|---|---|
| explore | 只读代码库探索，返回结构化报告 | 与主线一致或按探索复杂度指定 |
| executor | Execute → Test → Doc Maintenance → Archive → Git Commit | 由调用端按任务复杂度传入 |

### 通用约定

所有 subagent 共享：
- **Prompt 格式**：当用户显式调用工作流（如输入含 Main、Main-hybrid、Quick 等关键词）或处于活跃工作流生命周期（存在活跃 Plan.md / Tasks.md / Persistent.md）时，主 Agent 派发 Subagent 须严格采用工作流三行模板格式传入 Prompt 参数，不在 Prompt 中堆砌大段业务上下文或粘贴业务代码。调用工具包含必填元数据字段时按工具定义填入标识，Prompt 正文仅保留三行模板。常规日常非工作流对话不受此三行限制。
- **Persistent 委托例外**：主线在 `Goal:` 中明确标注 Persistent 和分派范围。两类受托方均只读本任务的 `Persistent.md` 作为进度依据，忽略无关 Plan / Tasks。explore 只读探索，executor 仅执行受托工作并验证，返回结果、证据和阻塞项。主线独占记录维护、轮次切换、审批申请、归档、提交与整体交付。
- `inherit_context: false` — 隔离会话；以目标为单位委托，允许并行多开，同一时刻不超过 3 个
- **嵌套**：subagent 仅由主线 spawn，被委托方不再 spawn subagent —— 任务须在单层内完成
- 执行中不与主 Agent 通信；遇障碍时在安全低风险前提下采纳最小假设继续（记录于 `Open Issues`），无法安全假设时标为 `BLOCKED` 终止当前阻塞分支并返回最终报告
- **Model**：由调用端传入，定义中不硬编码具体模型名称
- **thinking**：按调用端任务复杂度与环境能力指定，默认保持高推理深度

### 使用约束

subagent 以 `inherit_context: false` 隔离运行：不继承当前会话上下文，主 Agent 与子 Agent 之间为一次性交付——传递目标输入、回收最终报告，中途不交互通信。

是否委托按以下成本与收益权衡：

- **冷启动加载成本**：subagent 每次启动须独立重读公共与项目级 `SCOPE.md`、`Project.md`、`Plan.md`、`Tasks.md` 及相关源码，重复承担上下文读取开销与往返时延。
- **主线提示缓存失效成本**：主线挂起等待长耗时 subagent 执行期间，主线会话前缀缓存易过期失效，唤醒后需重算上下文并推高 TTFT 与总 Token 消耗。
- **任务复杂度与并行效益**：仅当高扇出只读探索或彼此解耦的子任务能真正并行推进、显著缩短端到端耗时且输出自包含，综合收益高于上述两项成本时才派发；强依赖主线推演上下文、修改集中于少数强耦合文件或属于串行依赖链的任务保留主线直接处理。

**权衡而非义务**：在 Plan 阶段先行评估必要性与收益，在 Task 阶段显式标注执行主体；不作无收益的强制派发。同一时刻并行运行的 subagent 不超过 3 个，超出时排队或合并。

### explore

只读探索，返回结构化报告（Files Examined / Architecture Overview / Risks / Recommendations）。`Goal:` 支持传入单行目标、精确 `Task ID` 或目标文件路径列表，agent 自行通过 `capsa-docs`（未挂载时回退本地 `.docs/` 或根目录）读取公共区 `SCOPE.md`（`scope="public"`）与当前项目 `SCOPE.md`、`Project.md`、`Plan.md`、`Tasks.md`（缺失跳过）。

Spawn prompt 模板：
```
Goal: {one-line goal | Task IDs | target paths}
Read: public SCOPE.md (scope="public"), project SCOPE.md, Project.md, Plan.md + Tasks.md or Persistent.md per Goal (via capsa-docs with cwd=project workspace root; fallback .docs/ or root).
Rules: read-only, no edits; no subagents; on blockers use safest assumption or report gap; return structured findings in explore format.
```

### executor

执行完整交付链，返回最终报告（Status / Tasks / Test / Files Changed / Open Issues）。`Goal:` 支持传入单行目标、精确 `Task ID` 或目标文件路径列表，agent 自行通过 `capsa-docs`（未挂载时回退本地 `.docs/` 或根目录）读取公共区 `SCOPE.md`（`scope="public"`）与当前项目 `SCOPE.md`（缺失跳过），读取并维护 `Project.md`、`Plan.md`、`Tasks.md`。

Spawn prompt 模板：
```
Goal: {one-line goal | Task IDs | target paths}
Read: public SCOPE.md (scope="public"), project SCOPE.md, Project.md, Plan.md + Tasks.md or Persistent.md per Goal (via capsa-docs with cwd=project workspace root; fallback .docs/ or root).
Rules: no parent channel; no subagents; for Persistent execute and verify assigned work only; on blockers apply safest assumption or report BLOCKED; return executor format report.
```

## 工作流组合

> **关键词冲突规则**：先识别用户要求执行的工作流，忽略文档名、引用和讨论中的模式名。多个指令匹配时取更具体（更长）的匹配。例如 "Main-hybrid" 优先于 Main，`Review Persistent.md` 只读审查该文档。

- **Persistent**（用户明确指定 Persistent、Goal 和时长时启动）：`Explore → Plan → Execute → Review → Plan → Execute → Review → … → 交付`
  - **启动**：面向长程、复杂任务。Explore 先确认现状、目标、限制与可验证的交付标准，记录整体方向和时间预算，新任务标记为 `RUNNING`。续作按「Persistent 记录与恢复」沿用原目标与有效预算。用户的时间提醒不视为新任务。
  - **Plan**：只细化近期工作，自主决定本轮范围、拆分、依赖、委托和验证方式。允许补足隐含需求、改变路线或重做实现，记录推断、依据和取舍，遵守用户目标与明确约束。本模式以 `Persistent.md` 替代常规 Plan、Formulate Tasks 和 Execute 的分立文档及逐项状态要求，不限定阶段数、轮数或耗时比例。
  - **Execute**：落实本轮计划。可按需穿插探索、委托、Test、Document Maintenance 和 Git Commit。按改动适用的 Verify 级别验证。失败时保留证据，经本轮 Review 决定下一轮 Plan，不得将未通过的工作视作完成。无需每轮提交、归档或申请批准。
  - **Review**：每轮（含最后一轮）依据成果与验证证据，对照交付标准检查工程质量、真实使用体验和目标差距。指出哪里没做好，结合收益、成本和剩余时间决定下一步。轮内复盘不触发独立 Review 的只读审计和评分。继续工作必须回到 Plan。
  - **迭代**：达到基本要求后仍有高价值改进就继续。本轮无实质改善时检查失败原因，有新证据或不同方法才重试，否则调整优先级或路线。暂无改进方向时复核真实场景和验收证据，避免重复空转、扩大需求或强制用满时间。缺少改进项本身不构成提前申请的依据。
  - **时间**：以用户时长确定截止时间，按用户或 Harness 最新有效的剩余时间提醒调整工作范围，不暂停、重启循环或重置预算。预留验证、记录和报告时间，争取在截止前完成。最多允许超时 5 分钟，超过会被 Harness 强制停止，不把这 5 分钟计入常规预算。只有用户明确追加或调整时长才改变授权预算。
  - **提前申请**：仅在质量大幅超出预期且有验证证据时可申请。先结束受托工作，记录现场并置为 `PENDING_APPROVAL`，报告成果、超预期依据、验证范围、风险与待裁决事项，随即停止，不继续工作或归档。仅用户可批准。批准后完成收尾，驳回后记录反馈，有剩余预算则恢复 `RUNNING` 并回到 Plan，否则按 `TIMEOUT` 处理。
  - **收尾**：正常到期或用户批准后，如实报告成果、验证和遗留问题。仅在完成目标、通过必要验证并完成文档维护后标记 `DONE`，按 Archive 归档。因时间耗尽未完成时记 `TIMEOUT`，无法继续推进的外部阻塞记 `BLOCKED`。两者均须保留成果、未验收项和恢复第一步，报告后停止，不归档。用户追加时间或阻塞解除后，核对现场与有效预算再从 `RUNNING` 的 Plan 继续。

- **Main**（用户输入含 "Main"）：`Explore → Plan → Formulate Tasks → Execute → Test → Document Maintenance → Archive → Git Commit`
- **Init**（用户输入含 "Init"）：`Explore → 生成/更新 Project.md → Git Commit`
  - **流程**：通过 `doc_read` 读取公共区 `SCOPE.md` 与 `Project.example.md`（`scope="public"`）及当前项目 `SCOPE.md`（若有；降级时读本地 `.docs/SCOPE.md` 与 `.docs/Project.example.md`），Explore 代码库结构与约定（空项目跳过），按模板通过 `doc_create` / `doc_write` 填充 `Project.md`（降级时写入 `.docs/Project.md`），存在本地代码库变更时提交
  - **适用**：`git init` 后建立基线；项目演进后文档脱节时刷新
- **Main-hybrid**（用户输入含 "Main-hybrid"）：`Explore → Plan → Formulate Tasks` ‖ `Explore-lite → Execute → Test → Document Maintenance → Archive → Git Commit`
  - **规划段**：以 `engineering-discipline` 为会话临时上下文，深读公共与项目级 SCOPE / Project 与代码库，产出 Plan.md 与可机械验证的 Tasks.md
  - **交接**：Tasks.md 产出后立即结束当前回复，等待接手模型，不继续交付阶段；交接后的评审反馈与计划修订仅在规划段内处理，收到用户明确的执行指令才进入交付段。在交接处接收外部审阅报告时，须批判性吸收（对照代码库与工程纪律逐条核实正误与合理性，排查并剔除过度设计与过度安全防御，而非直接全盘套用），仅将确属合理有效的建议吸纳入 Plan.md 与 Tasks.md，并在回复中简要陈述采纳与驳回理由；修订后继续保持交接等待，直至收到明确执行指令
  - **交付段**：接手模型依据 `capsa-docs` 文档（降级时为本地落盘文档）建立上下文、不依赖上一会话；Explore-lite 聚焦 Plan / Task 关联的源文件与调用链，随后执行至归档提交
  - **Frontend 扩展**（输入含 "Main-hybrid" 且含 "Frontend" 时触发，如 "Main-hybrid(Frontend)"）：
    - 规划段额外加载 `demo-prototype` 与 `production-frontend` 为临时上下文；仅当用户显式指定平台设计系统（Apple HIG / Microsoft Fluent / Material 3）时按需加载对应平台技能（`apple-design` / `fluent-design` / `material-3`）并在 `.demo/meta.json` 开启 `designSystem: true`。Plan 阶段按项目类型选择运行模式：成熟 Vite + React 项目默认使用 **Native 模式**（直接在项目真实源码中声明 `/__demo/*` 场景路由并在 `.demo/native.json` 与 `.demo/fixtures/` 声明场景清单与 API Mock 边界，不复制业务源码至 `.demo/`，修改真实组件并经工作台 HMR 核验）；非 React、空项目或依赖未就绪项目继续使用 **Sandbox 模式**（`.demo/frames/*.tsx` + A-Code 共享 Vite 引擎）。全新界面先以纯文本定调确认后再落骨架与细节；目标不明先 `a-code demo list`，交接前必须通过 `a-code demo verify`（已含静态 `demo check`，可独立运行）。多页按需 `--sheet`，失败用 `demo inspect --page <id>` 定位、`demo shot --page <id> --selector <css>` 查看局部并定向复检。Agent 自检无需操作工作台，随后提示用户在 `a-code ui` 伴随工作台审查并写入 `.demo/.notes.json` 批注；Tasks.md 与原型产出后结束回复进入交接
    - 交付段加载 `production-frontend`（及规划段选定的平台设计系统技能，若有），用只读 `a-code demo notes` 获取待办，核销 `.demo/.notes.json` 中全部已确认修改意见，遵循成品级表面要求落地正式代码。受控 Demo 用单目标 `verify --page <id> --steps <文件>` 验证交互及最终断言，超出范围按 `ego-browser` 技能在受控环境做真实 E2E，状态直达与截图不能替代。验收与批注核销完成后、进入 `Archive` 前，执行 `a-code demo clean` 卸载 `.demo/` 并清理 `.git/info/exclude` 对应条目；若为 Native 模式，对照本次改动移除仅服务本任务的一次性 `/__demo/*` 路由及临时预览文件并复跑相关检查与构建，保留长期复用的 `import.meta.env.DEV` 预览路由；沿用 `Archive` 例外，若用户紧接着继续下一阶段且仍需查看当前 Demo，则暂缓卸载至全部阶段完成后执行
  - **适用**：跨模型调度、跨 Agent 工具协同交付；涉及前端界面/组件变更时使用 Main-hybrid(Frontend) 拓展
- **Quick**（用户输入含 "Quick"）：`Explore → Formulate Tasks → Execute → Document Maintenance → Archive → Git Commit`
  - **要点**：跳过 Plan；Task 粒度更细，单 Task 修改不超过 3 个文件，不做跨模块大重构；Execute 阶段逐项落实对应 `Verify` 校验
- **Fast**（用户输入含 "Fast"）：`Explore → Plan（轻量）→ Execute → Document Maintenance → Git Commit`
  - **要点**：Plan 为内联讨论、不产出文档；跳过 Formulate Tasks 与 Test；若存在临时产物则在轻量计划中登记便于维护阶段核销
  - **适用**：小范围、理解清晰的变更
- **Quality**（用户输入含 "Quality"）：`Explore（深入）→ Interview → Plan（需审核）→ Formulate Tasks → Execute → Test → Document Maintenance → Archive → Git Commit`
  - **要点**：Explore 扩大检索与阅读范围；Plan 产出正式文档，须用户审核通过后方可继续
- **Review**（用户输入含 "Review" 或"复审"）：只读质量审计，不修改文件、不产出 Plan / Tasks
  - **范围**：用户自然语言指定优先，未指定时按默认范围
  - **默认范围**：存在未归档活跃 `Plan.md` / `Tasks.md` / `Persistent.md`（`capsa-docs` 当前分类，降级时为本地根目录）时，审核其能否直接落地执行、有无漏洞与考虑不周。对于 `Persistent.md`，同时核对已有成果与验证证据。无活跃文档时审核最近一次归档（`archive/MM-DD-vN/`，降级时为 `.docs/MM-DD-vN/`）交付的实际改动（代码、内容与任务质量）
  - **基准**：按名称加载 `engineering-discipline`
  - **理念**：不吹毛求疵；问题须指向实际风险与根因
  - **维度**：将「过度设计（非必要的过度扩张性与过度安全防御）」列为必要审计与评分维度，重点排查违背 YAGNI 的未证实抽象、过度防御性分支/配置膨胀及脱离实际的极端边界臆测
  - **报告**：自然语言陈述问题、位置、判定依据与修改建议，须有证据支撑；结论为 100 分制评分并说明各维度扣分依据（含过度设计扣分项）
  - **复审**：逐条核销上次问题并回填证据
- **Brainstorm**（用户输入含 "Brainstorm" 或"头脑风暴"）：`Explore（深入）→ Interview → Brainstorm`
  - **要点**：Explore 扩大检索与阅读范围；产出自由形式分析讨论，不产出 Plan.md / Tasks.md，无后续执行阶段
  - **适用**：需求模糊、架构选型、方案比对、探索性分析

## 通用约束

- 任一阶段发现前置条件不满足时，回退至上一阶段重新执行，不跳过前置校验。
- 用户未明确要求时，不主动创建文档文件（*.md、README 等）。
- 项目文档操作优先使用 `capsa-docs` 的 `doc_*` 工具；本地文件操作优先使用专用文件读写与检索工具，减少通过 Shell 命令执行文件读写。
- 工作流执行期间以中文简短通报当前阶段与必要信息，保证进度可跟踪；仅通报必要信息，不输出与进度无关的冗余内容；该通报要求在工作流执行期间优先于宿主环境的静默设定。
</workflow>

<!-- UI_DESIGN_START -->
## UI 设计规范

界面设计与前端改动前，先读取 [.ui-design/SKILL.md](.ui-design/SKILL.md)（当前风格：`mono`），并按对应 `spec/` 与 `tokens/` 执行。
<!-- UI_DESIGN_END -->
