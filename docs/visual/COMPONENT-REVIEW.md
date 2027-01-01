# Locapi 组件审查与视觉改造

2026 年 12 月 12 日 · Windows 原生工作台、分享阅读页及导出文档

## 参数表复查

复查覆盖 162 个生产 TSX 文件中的 346 个具名组件。参数表的空行和已有数据行都由 [FormTable](../../desktop/native-ui/requests/RequestForm.tsx) 渲染。字段描述、历史版本和收发记录使用局部草稿，编辑不改写原始内容。批量补全预览也可编辑，确认后写回上层表格。

[表单检查脚本](../../scripts/lint-ui-forms.mjs) 检查主要入口是否继续复用共享组件。下方总数为首次审查时的快照。

### 参数和收发结果的空状态

按当前区域的用途决定空状态，由调用方判断原始数据是否为空。共享参数表始终保留完整交互。

| 场景 | 无数据时 | 有数据时 |
| --- | --- | --- |
| 参数编辑、设计响应头、字段描述、批量补全 | 表头和一行可编辑的空白占位行，不计入数据量 | 共享参数表 |
| 调试响应头、发送记录的响应头 | 带边框的居中图标和“暂无数据” | 共享参数表 |
| 实际请求、发送记录的请求详情 | 保留方法和导航，按 Header、Query、Path、Body 分别显示“未定义请求头”“未定义 URL 参数”“未定义路径参数”“未定义请求体” | 展示真实收发记录，表格编辑仅作用于当前预览 |
| Cookie、控制台、断言等专用区域 | 保留已有专用提示和控件 | 各自的内容组件 |

判断以原始记录为准。有字段名但值为空仍是一行数据。未发送时不使用请求草稿冒充收发记录。加载中、解析错误、筛选无匹配保留各自反馈。新增特殊表示时在调用处显式指定，并覆盖空与非空两种测试。

## 首次审查统计

| 改造前 | 已合并 | 已移除 | 新增 | 现有具名组件 | 同类分组 |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 345 | 4 | 2 | 2 | 341 | 57 |

## 合并与删除

| 原实现 | 文件 | 去向或保留入口 | 对比与处理 |
| --- | --- | --- | --- |
| `ShareCheck` | [SharePicker.tsx](../../desktop/native-ui/SharePicker.tsx) | [`Check`](../../desktop/native-ui/controls.tsx#L496) | 36 处调用迁移。保留范围多选、混合态、行与详细确认布局。 |
| `DirectoryCheckbox` | [DirectoryListMenus.tsx](../../desktop/native-ui/DirectoryListMenus.tsx) | [`Check`](../../desktop/native-ui/controls.tsx#L496) | 6 处调用迁移。保留列选择、列表选择和筛选菜单的紧凑尺寸。 |
| `ExportCheck` | [ScopedExport.tsx](../../desktop/native-ui/ScopedExport.tsx) | [`Check`](../../desktop/native-ui/controls.tsx#L496) | 2 处调用迁移。保留依赖预览与勾选确认。 |
| `Setting` | [MockWorkspace.tsx](../../desktop/native-ui/MockWorkspace.tsx) | [`SettingRow`](../../desktop/native-ui/components/SettingRow.tsx#L6) | 7 处调用迁移。紧凑模式由公共设置行负责。 |
| `PairCommands` | [PairCommands.tsx](../../desktop/native-ui/PairCommands.tsx) | [`PairDialog`](../../desktop/native-ui/PairCommands.tsx#L18) | 原实现零引用。移除旧命令面板，保留动态值弹层与键值编辑。 |
| `ResponsePresetField` | [ResponsePresetField.tsx](../../desktop/native-ui/ResponsePresetField.tsx) | [`ResponseExpectationSelect`](../../desktop/native-ui/ResponsePresetField.tsx#L47) | 原实现零引用。保留响应预设选择和自定义值编辑。 |

另外，接口状态点统一使用 [`StatusDot`](../../desktop/native-ui/controls.tsx#L420)，目录协议缩写由 [`MethodBadge`](../../desktop/native-ui/primitives.tsx#L134) 统一绘制。[`ReportOutcome`](../../desktop/native-ui/CaseReportDetail.tsx#L65) 保留结果映射并复用 [`Badge`](../../desktop/native-ui/primitives.tsx#L72)。这三处没有重复计入组件数量。

两个新增组件分别是 [`PacketArt`](../../desktop/native-ui/PacketArt.tsx#L87) 和 [`RequestShortcuts`](../../desktop/native-ui/ResponseEvidence.tsx#L597)。前者在欢迎页和响应空白页复用，后者按平台显示键盘提示。

## 设计与覆盖范围

- [主题](../../desktop/native-ui/theme.ts) 统一明暗背景、前景、边线、阴影、主操作和危险操作。导航使用深蓝底，活动标签用抬升边缘，成功反馈配合薄荷色与图标。
- [交互](../../desktop/native-ui/Motion.tsx) 按操作目的区分按压、滑块、页面切换和局部入场。弹窗的静止圆角与动画裁切半径共用同一数值。系统减少动效或应用内关闭动效时，保留明确的选中和焦点状态。
- [分享阅读页](../../src/share-reader/document-share-reader.css) 覆盖密码输入、验证失败、不可用状态和移动端排版。[导出文档](../../src/shared/document-export.js) 单独保留离线样式、代码阅读和打印规则。
- 主程序入口 [App.tsx](../../desktop/native-ui/App.tsx) 挂载工作台，[EditorFind.tsx](../../desktop/native-ui/EditorFind.tsx) 由工厂返回查找面板。这两处纳入文件检查，单独列在具名组件计数之外。

## 对比方法

解析桌面端生产目录中的 160 个 TSX 文件，枚举含 JSX 的大写具名函数和箭头函数，包括文件内局部组件。跳过测试、依赖和构建产物。两处 Table 按文件区分。静态查找 JSX 和函数调用、导入及已知转导出，复核入口可达性。现存 341 个具名组件均发现静态调用点。

改造前比对 59,340 对，改造后比对 57,970 对。按 JSX 子标签集合计算加权 Jaccard 相似度，去掉 View、If、Each 等常见容器并降低高频标签权重。结合数据所有权、输入行为、键盘焦点和布局约束决定合并。仅结构相似不足以删除组件。

下表的「调用」是源码静态出现次数。每组说明可共享部分和保留边界。「视觉与交互」包含直接调整以及经公共组件继承的效果，具体状态以运行时为准。

| 分区 | 组数 | 组件数 |
| --- | ---: | ---: |
| [工作台与导航](#工作台与导航) | 6 | 23 |
| [设计系统](#设计系统) | 10 | 54 |
| [动效与弹层](#动效与弹层) | 3 | 18 |
| [项目和资源](#项目和资源) | 7 | 46 |
| [导入导出](#导入导出) | 2 | 10 |
| [调试与设计](#调试与设计) | 11 | 78 |
| [响应和证据](#响应和证据) | 6 | 38 |
| [文档与分享](#文档与分享) | 3 | 15 |
| [测试与模拟](#测试与模拟) | 6 | 39 |
| [协议会话](#协议会话) | 3 | 20 |

## 工作台与导航

### 工作区骨架

保留窗口拖动热区、系统按钮与页面路由的边界。背景、分隔线和分组高光使用同一套主题。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Workbench`](../../desktop/native-ui/Workbench.tsx#L196) | 1 | 主窗口、导航滑块和各页路由 | 深蓝导航栏、薄荷色背景渐变、弹簧选中块 |
| [`TopBar`](../../desktop/native-ui/TopBar.tsx#L97) | 1 | 窗口拖动区域和项目工具组 | 分组浮层与细边界 |
| [`WindowControls`](../../desktop/native-ui/TopBar.tsx#L41) | 1 | 最小化、最大化及关闭 | 按压反馈 |
| [`Hairline`](../../desktop/native-ui/TopBar.tsx#L23) | 3 | 顶栏分组的视觉分隔 | 工具组分隔边线 |

### 入口

欢迎页和新建卡片负责引导，字典有独立的资源选择状态。插图独立，供欢迎页和未发送请求共用。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`WorkspaceWelcome`](../../desktop/native-ui/WorkspaceWelcome.tsx#L7) | 1 | 空项目的建接口、导入和本机授权步骤 | 分层插图、引导卡片和分级标题 |
| [`CreateTile`](../../desktop/native-ui/Workbench.tsx#L143) | 4 | 协议与导入操作入口 | 彩色图标与按压反馈 |
| [`DictionaryWorkspace`](../../desktop/native-ui/DictionaryWorkspace.tsx#L59) | 3 | 字典、模型和数据库的独立工作区 | 勾选与混合态、滑块反馈 |
| [`PacketArt`](../../desktop/native-ui/PacketArt.tsx#L87) | 2 | 分层插图共享投影与渐变 | 按主题切换矢量图层，缩放淡入 |

### 项目选择

项目切换改变工作上下文，环境切换只变更运行配置。复用浮层定位和选中反馈。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ProjectTopMenu`](../../desktop/native-ui/ProjectTopMenu.tsx#L16) | 1 | 新建、导入和管理项目的菜单 | 文字层级、菜单高光 |
| [`EnvironmentCapsule`](../../desktop/native-ui/WorkspaceTabs.tsx#L638) | 2 | 环境切换与管理 | 选项高光、按压反馈 |
| [`ProjectCreation`](../../desktop/native-ui/ProjectCreation.tsx#L45) | 1 | 新项目名称与创建方式 | 输入焦点、按压反馈 |

### 资源树

保留拖放、菜单和表单。协议徽标与状态点已收回公共组件，悬停动作与状态点同心。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`WorkspaceTree`](../../desktop/native-ui/WorkspaceTree.tsx#L179) | 1 | 展开、拖放、定位及行状态 | 选中行高光、方法标签和同心状态点 |
| [`TreeRowMenu`](../../desktop/native-ui/WorkspaceTree.tsx#L55) | 2 | 按节点类型分配上下文操作 | 文字层级、菜单高光 |
| [`FolderActionDialog`](../../desktop/native-ui/FolderActions.tsx#L136) | 1 | 文件夹操作的表单确认 | 勾选与混合态、输入焦点 |

### 标签管理

保留滚动、单项、添加和菜单四种键盘行为。当前标签用抬升和边线区分。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`WorkspaceTabBar`](../../desktop/native-ui/WorkspaceTabs.tsx#L54) | 2 | 排序、溢出和滚动 | 工具栏底色与分区 |
| [`WorkspaceTabItem`](../../desktop/native-ui/WorkspaceTabs.tsx#L225) | 1 | 草稿标记、关闭和键盘焦点 | 抬升面与活动文字 |
| [`WorkspaceTabAdd`](../../desktop/native-ui/WorkspaceTabs.tsx#L433) | 2 | 新建标签的键盘入口 | 按压反馈 |
| [`WorkspaceTabMenu`](../../desktop/native-ui/WorkspaceTabs.tsx#L447) | 2 | 批量关闭与保存 | 文字层级、菜单高光 |

### 页签选择

保留分段底板和下划线两种指示器。设计、协议和预览只负责各自的命令与数据映射。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`SegmentedTabs`](../../desktop/native-ui/SegmentedTabs.tsx#L29) | 17 | 互斥工作模式和滑动底板 | 模式底板与弹簧选中态 |
| [`UnderlineTabs`](../../desktop/native-ui/UnderlineTabs.tsx#L43) | 13 | 高频面板选择、计数和溢出 | 短圆角指示线和选中文字 |
| [`DesignTabs`](../../desktop/native-ui/DesignTabs.tsx#L26) | 5 | 设计区的定制标签内容 | 选项高光、文字层级 |
| [`WirePanelTabs`](../../desktop/native-ui/WirePanelTabs.tsx#L5) | 8 | 传输协议栏目映射 | 下划线滑动 |
| [`PreviewTabs`](../../desktop/native-ui/RecentPreview.tsx#L130) | 1 | 历史预览栏目 | 标签状态 |

## 设计系统

### 图标

保留图形渲染和选中动效的分工。状态点统一尺寸，风险提示同时带图形。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Glyph`](../../desktop/native-ui/controls.tsx#L174) | 82 | SVG 解析、双色混合和缓存 | 单色与填色变体，继承语义色 |
| [`TileGlyph`](../../desktop/native-ui/controls.tsx#L219) | 3 | 按语义色生成图标底座 | 图标底色与语义色 |
| [`DualGlyph`](../../desktop/native-ui/controls.tsx#L873) | 4 | 选中前后交叉淡化 | 选中前后图标交叠 |
| [`StatusDot`](../../desktop/native-ui/controls.tsx#L420) | 11 | 不带文字的紧凑状态 | 六像素默认直径，状态居中 |
| [`StatusBadge`](../../desktop/native-ui/ConfirmDialog.tsx#L125) | 1 | 确认对话框的风险图标 | 语义图标 |

### 文字与标签

结果与分支复用 Badge。MethodBadge 独立映射协议颜色和缩写，类型标签保留提示。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Label`](../../desktop/native-ui/controls.tsx#L932) | 1210 | 字体、中文行高与缩放 | 主题文字、字重与字号缩放 |
| [`Badge`](../../desktop/native-ui/primitives.tsx#L72) | 12 | 通用语义标签 | 文字与浅色状态底 |
| [`MethodBadge`](../../desktop/native-ui/primitives.tsx#L134) | 4 | HTTP 与协议缩写 | 协议色与可选缩写 |
| [`TypeBadge`](../../desktop/native-ui/ResponseSchemaTable.tsx#L104) | 2 | Schema 类型及提示 | 文字层级 |
| [`BranchBadge`](../../desktop/native-ui/MockWorkspace.tsx#L83) | 2 | Mock 分支名 | 语义色 |
| [`ReportOutcome`](../../desktop/native-ui/CaseReportDetail.tsx#L65) | 3 | 用例通过、失败及未运行状态 | 复用 Badge 及通过与失败文案 |
| [`Marker`](../../desktop/native-ui/ResponseSchemaTable.tsx#L148) | 5 | 结构字段的局部标记 | 按压反馈 |

### 输入

复用基础输入的焦点和边线。搜索与联想有额外清空、候选和光标逻辑。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Field`](../../desktop/native-ui/controls.tsx#L1282) | 207 | 单行、多行、密文与输入法组合 | 边线、聚焦色与文字对比 |
| [`SearchField`](../../desktop/native-ui/primitives.tsx#L460) | 9 | 清空、搜索图标和尾部筛选 | 输入焦点、按压反馈 |
| [`FormNameInput`](../../desktop/native-ui/DebugFormOptions.tsx#L135) | 1 | 名称输入及字典建议 | 输入焦点、按压反馈 |
| [`CellText`](../../desktop/native-ui/ResponseSchemaTable.tsx#L197) | 3 | 结构表格内的短字段 | 输入焦点、文字层级 |

### 操作

通用按钮承担按压和禁用。拖动、调整大小及行内显隐各有不同命中范围。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Button`](../../desktop/native-ui/controls.tsx#L966) | 709 | 文字、图标、危险及主操作反馈 | 主按钮渐变、投影、悬停和按压回弹 |
| [`MockHoverAction`](../../desktop/native-ui/MockConditions.tsx#L31) | 21 | 行悬浮操作与焦点 | 按压反馈 |
| [`FormActions`](../../desktop/native-ui/requests/RequestForm.tsx#L130) | 4 | 表格动作容器 | 共用参数表操作列的间距 |
| [`DragHandle`](../../desktop/native-ui/controls.tsx#L252) | 7 | 排序抓手 | 辅助文字 |
| [`VerticalResizeGrip`](../../desktop/native-ui/VerticalResizeGrip.tsx#L4) | 2 | 纵向高度调节 | 与分栏手柄协调的悬停色 |
| [`ResponsePaneDivider`](../../desktop/native-ui/requests/RequestEditor.tsx#L14) | 1 | 分屏双轴调节 | 悬停伸展，拖动时变色 |

### 多选与开关

复选框收回 Check。开关强调即时生效，单选组保留方向键和互斥语义。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Check`](../../desktop/native-ui/controls.tsx#L496) | 54 | 表格单元、整行及详细确认三种布局 | 三种尺寸布局，勾选与半选图形 |
| [`Toggle`](../../desktop/native-ui/controls.tsx#L615) | 38 | 即时切换的滑轨和滑块 | 弹簧滑块和轨道色 |
| [`Tick`](../../desktop/native-ui/database/Database.tsx#L36) | 3 | 数据库复选项的可换行文本 | 勾选与混合态、文字层级 |
| [`RadioDot`](../../desktop/native-ui/primitives.tsx#L172) | 3 | 单选状态图形 | 强调色、底色 |
| [`RadioOption`](../../desktop/native-ui/primitives.tsx#L232) | 3 | 单个可聚焦的值 | 文字层级 |
| [`RadioOptionGroup`](../../desktop/native-ui/primitives.tsx#L207) | 3 | 一组值的互斥及方向键语义 | 沿用 `RadioGroup` 的呈现 |

### 选值

通用选择器与菜单触发器保留。颜色、模型和期望选择附带专用预览或编辑。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Choice`](../../desktop/native-ui/controls.tsx#L1496) | 129 | 原生选择器的键盘导航 | 选择高光与下拉边界 |
| [`MenuChoice`](../../desktop/native-ui/controls.tsx#L1703) | 23 | 带菜单的自定义触发器 | 文字层级、菜单高光 |
| [`ChoiceOptionLabel`](../../desktop/native-ui/controls.tsx#L1435) | 1 | 列表项目文本和选中标记 | 文字层级 |
| [`ResponseExpectationSelect`](../../desktop/native-ui/ResponsePresetField.tsx#L47) | 3 | 预设和自定义输入切换 | 选项高光、输入焦点 |
| [`StatusColorPicker`](../../desktop/native-ui/StatusColorPicker.tsx#L15) | 1 | 自定义状态取色 | 选项高光、按压反馈 |
| [`TypePicker`](../../desktop/native-ui/ResponseSchemaTable.tsx#L254) | 1 | 类型与模型分支选择 | 选项高光、输入焦点 |

### 菜单

菜单和任意内容浮层共用边框与阴影，各自保留键盘焦点、右键位置及关闭条件。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DropdownMenu`](../../desktop/native-ui/controls.tsx#L748) | 22 | 触发按钮打开的菜单 | 悬停态 |
| [`DropdownContextMenu`](../../desktop/native-ui/controls.tsx#L780) | 1 | 上下文定位 | 悬停态 |
| [`DropdownPopover`](../../desktop/native-ui/controls.tsx#L812) | 22 | 可交互的任意浮层内容 | 弹层轮廓与层次 |
| [`DropdownItem`](../../desktop/native-ui/controls.tsx#L848) | 36 | 菜单选中和焦点探测 | 菜单焦点探测与高光 |
| [`DropdownArrow`](../../desktop/native-ui/controls.tsx#L291) | 10 | 跟随展开状态旋转 | 旋转指示展开方向 |
| [`MenuDivider`](../../desktop/native-ui/primitives.tsx#L58) | 2 | 命令分组分隔 | 边线 |

### 跟随高亮

探测、绘制和裁剪分开，防止滚动列表的选中高光溢出。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DropdownFocusProbe`](../../desktop/native-ui/DropdownHighlight.tsx#L41) | 2 | 监听原生焦点位置 | 键盘焦点驱动行高光 |
| [`DropdownHighlightList`](../../desktop/native-ui/DropdownHighlight.tsx#L84) | 2 | 任意行高的菜单高亮 | 移动高光与行高联动 |
| [`SelectHighlightSlice`](../../desktop/native-ui/DropdownHighlight.tsx#L206) | 1 | 虚拟选项局部裁剪 | 跟随滚动边界裁剪 |

### 提醒

瞬时反馈、常驻警告、工具提示和空页面按停留时间与交互需求分开。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`TooltipBubble`](../../desktop/native-ui/controls.tsx#L391) | 32 | 轻量悬浮说明 | 文字层级 |
| [`NoticeToast`](../../desktop/native-ui/primitives.tsx#L733) | 1 | 操作后的即时结果 | 状态图标，正文点击穿透，独立关闭 |
| [`Callout`](../../desktop/native-ui/primitives.tsx#L632) | 3 | 持续显示且可带操作的提示 | 文字层级、语义图标 |
| [`SettingsHint`](../../desktop/native-ui/EnvironmentManager.tsx#L797) | 3 | 环境设置内的变量说明 | 文字层级 |
| [`ExportNotice`](../../desktop/native-ui/ScopedExport.tsx#L91) | 2 | 导出风险提示 | 强调色 |
| [`DesignImportNotes`](../../desktop/native-ui/DesignImportNotes.tsx#L8) | 1 | 导入时的设计差异 | 按压反馈、文字层级 |
| [`EmptyState`](../../desktop/native-ui/primitives.tsx#L557) | 18 | 无结果或无数据的图标和引导 | 图标底板和弹簧进场 |
| [`EmptyData`](../../desktop/native-ui/ResponseEvidence.tsx#L53) | 13 | 响应面板的空数据包装 | 空状态 |

### 定位

分页保留离散导航。日期区间组合两个时间输入，并单独验证边界。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`PagePagination`](../../desktop/native-ui/primitives.tsx#L313) | 6 | 数据分段与页码 | 文字层级、语义图标 |
| [`DateTimeRangePicker`](../../desktop/native-ui/DateTimeRangePicker.tsx#L272) | 1 | 起止边界和范围约束 | 语义图标 |
| [`DateTimeField`](../../desktop/native-ui/DateTimeRangePicker.tsx#L79) | 2 | 单边日期或时间编辑 | 按压反馈、文字层级 |

## 动效与弹层

### 动效

切页、局部进场、触发点弹窗各管一种位置变化。预热只用于降低首开开销。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`SpringStage`](../../desktop/native-ui/Motion.tsx#L44) | 5 | 已挂载页面的切换 | 短程弹簧位移与淡入 |
| [`OriginSpringSurface`](../../desktop/native-ui/Motion.tsx#L120) | 7 | 局部浮层和插图入场 | 局部缩放、位移与淡入 |
| [`GenieDialogSurface`](../../desktop/native-ui/DialogGenie.tsx#L644) | 8 | 根据触发点变形的对话框 | 着色器和面板共用裁切半径 |
| [`DialogGenieWarmup`](../../desktop/native-ui/DialogGenie.tsx#L726) | 1 | 隐藏着色器预热 | 隐藏预热，无常驻图形 |

### 对话框

统一圆角、投影和遮罩。保留窗口确认队列、嵌套表单、项目提交和抽屉的焦点逻辑。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DialogHeader`](../../desktop/native-ui/controls.tsx#L440) | 6 | 标题、前缀和关闭 | 按压反馈、文字层级 |
| [`ProjectDialog`](../../desktop/native-ui/ProjectDialog.tsx#L32) | 16 | 项目表单、文件复核与错误区 | 项目弹窗共用圆角和遮罩 |
| [`ShareWindow`](../../desktop/native-ui/ShareWindow.tsx#L25) | 43 | 复用表单、嵌套及分栏窗口 | 表单标题区和统一曲面 |
| [`SidePanel`](../../desktop/native-ui/SidePanel.tsx#L30) | 7 | 贴边抽屉和返回焦点 | 侧边入场与层次阴影 |
| [`ConfirmDialogCard`](../../desktop/native-ui/ConfirmDialog.tsx#L160) | 1 | 确认动作的顺序与危险等级 | 风险图标与主次动作 |
| [`ConfirmDialogHost`](../../desktop/native-ui/ConfirmDialog.tsx#L383) | 1 | 异步确认队列 | 复用确认卡片的入场与焦点 |

### 加载

共享骨架条，按真实内容区别行列、缩进和占位高度，降低加载时跳动。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`SkeletonBar`](../../desktop/native-ui/Skeleton.tsx#L50) | 40 | 骨架宽度和亮度 | 骨架底色和亮度变化 |
| [`SkeletonStatusPill`](../../desktop/native-ui/Skeleton.tsx#L72) | 1 | 等待状态及文字 | 文字层级 |
| [`RecentListSkeleton`](../../desktop/native-ui/Skeleton.tsx#L93) | 1 | 最近记录占位 | 骨架亮度 |
| [`PreviewDetailSkeleton`](../../desktop/native-ui/Skeleton.tsx#L154) | 1 | 预览详情占位 | 骨架亮度 |
| [`TableRowsSkeleton`](../../desktop/native-ui/Skeleton.tsx#L241) | 3 | 多列表格占位 | 骨架亮度 |
| [`CodeBlockSkeleton`](../../desktop/native-ui/Skeleton.tsx#L284) | 2 | 代码缩进占位 | 骨架亮度 |
| [`InlineSkeleton`](../../desktop/native-ui/Skeleton.tsx#L320) | 2 | 行内短占位 | 骨架亮度 |
| [`WorkbenchShellSkeleton`](../../desktop/native-ui/Skeleton.tsx#L337) | 1 | 初始工作台骨架 | 骨架亮度 |

## 项目和资源

### 设置

Mock 行已并入 SettingRow。其他设置行有表格、并排字段或窄屏换行约束，保留局部布局。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Appearance`](../../desktop/native-ui/Appearance.tsx#L48) | 1 | 主题、语言、字号和动效偏好 | 滑块反馈、选项高光 |
| [`ProjectSettings`](../../desktop/native-ui/ProjectSettings.tsx#L86) | 1 | 设置导航和章节切换 | 导航与详情分层 |
| [`ProjectBasics`](../../desktop/native-ui/ProjectBasics.tsx#L8) | 1 | 名称、说明、位置与归档 | 项目名渐变条和图标 |
| [`NetworkSettings`](../../desktop/native-ui/NetworkSettings.tsx#L22) | 1 | 代理和证书表单 | 滑块反馈、选项高光 |
| [`SettingRow`](../../desktop/native-ui/components/SettingRow.tsx#L6) | 43 | 标准及紧凑设置项 | 标准布局与紧凑间距 |
| [`Option`](../../desktop/native-ui/requests/RequestOptions.tsx#L13) | 5 | 请求选项的窄屏排列 | 文字层级 |
| [`SetupRow`](../../desktop/native-ui/LoadWorkspace.tsx#L33) | 5 | 压测配置标签 | 文字层级 |
| [`Pair`](../../desktop/native-ui/database/Database.tsx#L55) | 6 | 数据库连接字段的响应式行 | 文字层级 |

### 环境

共用输入框、表头和勾选反馈。变量、公共参数与环境服务的继承和提交方式不同。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`EnvironmentManager`](../../desktop/native-ui/EnvironmentManager.tsx#L51) | 1 | 环境切换、全局值和服务 | 选项高光、输入焦点 |
| [`ProjectEnvironment`](../../desktop/native-ui/ProjectEnvironment.tsx#L17) | 1 | 项目设置中的服务与环境编辑 | 滑块反馈、输入焦点 |
| [`ServiceNameDialog`](../../desktop/native-ui/EnvironmentManager.tsx#L765) | 1 | 服务命名与确认 | 输入焦点、弹窗曲面 |
| [`VariableTable`](../../desktop/native-ui/VariableTable.tsx#L54) | 3 | 初始值、当前值和分页 | 输入焦点、按压反馈 |
| [`ProjectParameters`](../../desktop/native-ui/ProjectParameters.tsx#L37) | 2 | 项目参数及继承 | 滑块反馈、选项高光 |
| [`PublicParameterTable`](../../desktop/native-ui/PublicParameterTable.tsx) | 1 | 展示继承和系统参数 | 勾选与混合态、按压反馈 |

### 授权与连接

保留连接配置、操作确认和数据库管理的权限边界。共用表单、危险色和确认反馈。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ProjectMCP`](../../desktop/native-ui/ProjectMCP.tsx#L44) | 1 | 本机服务与授权 | 滑块反馈、选项高光 |
| [`ProjectMCPDatabase`](../../desktop/native-ui/ProjectMCPDatabase.tsx#L28) | 1 | 数据库授权及撤销 | 滑块反馈、选项高光 |
| [`DatabaseManager`](../../desktop/native-ui/database/Database.tsx#L95) | 2 | 数据库连接列表 | 按压反馈、文字层级 |
| [`DatabaseConnectionFields`](../../desktop/native-ui/database/Database.tsx#L285) | 2 | 按引擎显示字段 | 选项高光、输入焦点 |
| [`DatabaseConnection`](../../desktop/native-ui/database/Database.tsx#L459) | 2 | 连接编辑及测试 | 选项高光、输入焦点 |
| [`DatabaseOperationDialog`](../../desktop/native-ui/requests/RequestDatabaseOperation.tsx#L9) | 1 | 单个请求的数据库操作 | 选项高光、输入焦点 |

### 资源维护

复用表格、对话框和字段。资源列表、批量校验、嵌入编辑各有独立保存边界。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ProjectResources`](../../desktop/native-ui/ProjectResources.tsx#L187) | 2 | 项目资源分类和维护 | 滑块反馈、选项高光 |
| [`Resources`](../../desktop/native-ui/Resources.tsx#L22) | 1 | 通用资源入口 | 底色 |
| [`AttributeOptions`](../../desktop/native-ui/ProjectResources.tsx#L779) | 1 | 属性候选项 | 输入焦点、按压反馈 |
| [`InterfaceStatuses`](../../desktop/native-ui/InterfaceStatuses.tsx#L42) | 2 | 状态色、默认项及排序 | 输入焦点、按压反馈 |
| [`StatusCodeBatch`](../../desktop/native-ui/ProjectResources.tsx#L958) | 1 | 批量维护状态码 | 输入焦点、文字层级 |
| [`EmbeddedFunctionForm`](../../desktop/native-ui/ProjectResources.tsx#L855) | 1 | 内嵌函数编辑 | 输入焦点、按压反馈 |
| [`FunctionForm`](../../desktop/native-ui/ProjectResources.tsx#L897) | 1 | 独立函数编辑 | 输入焦点、按压反馈 |

### 目录

表格与目录详情共用层级色和菜单。目录路径、批量修改、回收操作保留各自选择范围。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Directory`](../../desktop/native-ui/Directory.tsx#L19) | 1 | 目录工作区 | 输入焦点、按压反馈 |
| [`DirectoryList`](../../desktop/native-ui/DirectoryList.tsx#L110) | 2 | 目录分页、筛选和多选 | 勾选与混合态、按压反馈 |
| [`DirectoryPathCell`](../../desktop/native-ui/DirectoryList.tsx#L84) | 1 | 路径与层级 | 文字层级 |
| [`DirectorySettings`](../../desktop/native-ui/DirectorySettings.tsx#L25) | 1 | 目录信息和继承 | 按压反馈、文字层级 |
| [`DirectoryParameters`](../../desktop/native-ui/DirectoryParameters.tsx#L18) | 1 | 目录参数与脚本 | 勾选与混合态、输入焦点 |
| [`DirectoryStructureDialog`](../../desktop/native-ui/DirectoryStructureDialog.tsx#L25) | 1 | 目录结构操作确认 | 文字层级、弹窗曲面 |
| [`DirectoryBatchMetadata`](../../desktop/native-ui/DirectoryBatchMetadata.tsx#L14) | 1 | 批量标签和状态 | 按压反馈、文字层级 |
| [`RecycleBin`](../../desktop/native-ui/RecycleBin.tsx#L17) | 1 | 恢复与永久移除 | 勾选与混合态、选项高光 |

### 目录筛选

共用 Check 的紧凑布局。列显隐和过滤值影响不同状态，保留各自菜单。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DirectoryColumnsMenu`](../../desktop/native-ui/DirectoryListMenus.tsx#L52) | 1 | 可见列和拖动排序 | 勾选与混合态、输入焦点 |
| [`DirectoryFilterChoices`](../../desktop/native-ui/DirectoryListMenus.tsx#L259) | 1 | 筛选值集合 | 勾选与混合态、输入焦点 |
| [`DirectoryFiltersMenu`](../../desktop/native-ui/DirectoryListMenus.tsx#L404) | 1 | 组合筛选条件 | 按压反馈、文字层级 |

### 字典和模型

复用类型标签、表格和字段。字典条目、模型树、请求和响应结构有不同引用规则。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DictionaryEntry`](../../desktop/native-ui/DictionaryEntry.tsx#L25) | 1 | 字段定义及约束 | 滑块反馈、选项高光 |
| [`DictionaryParameter`](../../desktop/native-ui/DictionaryParameter.tsx#L18) | 1 | 应用或定义参数字典项 | 勾选与混合态、选项高光 |
| [`DataModels`](../../desktop/native-ui/DataModels.tsx#L68) | 1 | 模型目录和模型编辑 | 勾选与混合态、选项高光 |
| [`VisualSchema`](../../desktop/native-ui/VisualSchema.tsx#L59) | 2 | 结构树编辑 | 勾选与混合态、选项高光 |
| [`RequestSchema`](../../desktop/native-ui/requests/RequestSchema.tsx#L27) | 2 | 请求结构入口 | 按压反馈、文字层级 |
| [`ResponseSchemaTable`](../../desktop/native-ui/ResponseSchemaTable.tsx#L434) | 6 | 响应字段树和复合分支 | 选项高光、输入焦点 |
| [`ModelRows`](../../desktop/native-ui/ResponseSchemaTable.tsx#L307) | 2 | 引用模型的行 | 按压反馈、文字层级 |

## 导入导出

### 导入

来源选择共用卡片和按压反馈。手动输入、项目读取、冲突复核按步骤分开。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ProjectImport`](../../desktop/native-ui/ProjectImport.tsx#L33) | 2 | 导入过程和复核路由 | 沿用 `ProjectImportForm` 的呈现 |
| [`ProjectImportForm`](../../desktop/native-ui/ProjectImportForm.tsx#L28) | 1 | 项目导入选项 | 滑块反馈、输入焦点 |
| [`ManualImportForm`](../../desktop/native-ui/ManualImportForm.tsx#L24) | 1 | 手动粘贴和文件输入 | 输入焦点、按压反馈 |
| [`ImportSources`](../../desktop/native-ui/ImportSources.tsx#L42) | 2 | 来源单选卡片 | 文字层级、语义图标 |
| [`ImportChooser`](../../desktop/native-ui/ImportSources.tsx#L220) | 2 | 来源选择和说明 | 按压反馈、文字层级 |
| [`ImportReview`](../../desktop/native-ui/ImportReview.tsx#L14) | 1 | 冲突及资源复核 | 勾选与混合态、按压反馈 |

### 导出

资源多选和确认采用同一个 Check。分享、导出和依赖复核分别负责可见范围与交付方式。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ProjectExportScope`](../../desktop/native-ui/ProjectExportScope.tsx#L128) | 1 | 项目依赖及范围 | 勾选与混合态、按压反馈 |
| [`ScopedExport`](../../desktop/native-ui/ScopedExport.tsx#L168) | 2 | 选中资源的生成与交付 | 勾选与混合态、按压反馈 |
| [`ExportScopeRows`](../../desktop/native-ui/ScopedExport.tsx#L95) | 4 | 资源范围逐行展示 | 文字层级 |
| [`SharePicker`](../../desktop/native-ui/SharePicker.tsx#L19) | 1 | 分享内容多选 | 勾选与混合态、选项高光 |

## 调试与设计

### 请求面板

保留页面切换与草稿持久化边界。模式切换用短位移，分隔条单独响应悬停和拖动。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`RequestEditor`](../../desktop/native-ui/requests/RequestEditor.tsx#L98) | 1 | 请求及响应分栏、尺寸和模式 | 模式短位移与分割线 |
| [`RequestModes`](../../desktop/native-ui/requests/RequestModes.tsx#L17) | 1 | 模式对应的草稿生命周期 | 沿用 `ModeCanvas` 的呈现 |
| [`ModeCanvas`](../../desktop/native-ui/requests/RequestModes.tsx#L30) | 1 | 设计页滚动容器 | 底色 |
| [`RequestToolbar`](../../desktop/native-ui/requests/RequestToolbar.tsx#L154) | 1 | 状态、名称和紧凑操作菜单 | 选项高光、输入焦点 |
| [`RequestStatus`](../../desktop/native-ui/requests/RequestToolbar.tsx#L33) | 1 | 状态选择与管理 | 文字层级、菜单高光 |

### 请求地址

地址栏管理输入焦点，分裂按钮管理主命令和菜单。只读键帽提示不抢占操作。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`RequestEndpoint`](../../desktop/native-ui/HTTPRequestParts.tsx#L656) | 3 | 方法、地址和 HTTP 版本 | 方法色块、等宽地址与整行聚焦 |
| [`RequestSplitButton`](../../desktop/native-ui/HTTPRequestParts.tsx#L459) | 3 | 主动作和附加命令 | 发送图标、主色渐变和分裂边线 |
| [`RequestButtonLabel`](../../desktop/native-ui/HTTPRequestParts.tsx#L413) | 2 | 未保存提示及主次文字 | 文字层级 |
| [`RequestShortcuts`](../../desktop/native-ui/ResponseEvidence.tsx#L597) | 1 | 发送和保存的键帽提示 | 薄边键帽和平台修饰键 |

### 请求栏目

复用下划线标签和输入控件。参数、选项和原文编辑分别保存原始表示。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`HTTPRequestParameters`](../../desktop/native-ui/HTTPRequestParts.tsx#L746) | 3 | 参数分区与展开 | 空状态、参数编辑 |
| [`Strip`](../../desktop/native-ui/HTTPRequestParts.tsx#L40) | 2 | HTTP 栏目标签适配 | 下划线滑动 |
| [`RequestFields`](../../desktop/native-ui/HTTPRequestParts.tsx#L68) | 1 | 非正文分区的内容切换 | 参数编辑、认证表单 |
| [`RequestOptions`](../../desktop/native-ui/requests/RequestOptions.tsx#L38) | 1 | 单请求选项 | 勾选与混合态、选项高光 |
| [`RequestAttributes`](../../desktop/native-ui/requests/RequestAttributes.tsx#L11) | 1 | 接口属性 | 勾选与混合态、选项高光 |
| [`RequestTags`](../../desktop/native-ui/requests/RequestTags.tsx#L18) | 1 | 标签集合 | 输入焦点、按压反馈 |
| [`LiteralQuery`](../../desktop/native-ui/LiteralQuery.tsx#L16) | 1 | 原文 Query 与结构化编辑的切换 | 勾选与混合态、输入焦点 |

### 参数表

请求、响应、Mock、公共和目录参数、执行计划及各处预览共用行编辑器。Cookie 库保留域与有效期。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`RequestForm`](../../desktop/native-ui/requests/RequestForm.tsx) | 9 | 请求数据绑定 | 参数表格 |
| [`ResponseHeaderForm`](../../desktop/native-ui/requests/RequestForm.tsx) | 1 | 响应头绑定 | 参数表格 |
| [`ScopedRequestForm`](../../desktop/native-ui/requests/RequestForm.tsx) | 6 | 作用域数据绑定 | 参数表格 |
| [`MockHeaderForm`](../../desktop/native-ui/requests/RequestForm.tsx) | 2 | Mock 响应头绑定 | 表头编辑 |
| [`ParameterDraftTable`](../../desktop/native-ui/requests/RequestForm.tsx) | 9 | 管理预览中的临时编辑 | 共用参数表格的全部行交互 |
| [`FormTable`](../../desktop/native-ui/requests/RequestForm.tsx) | 3 | 行排序、列宽和编辑状态 | 勾选与混合态、滑块反馈 |
| [`FormCell`](../../desktop/native-ui/components/FormCell.tsx) | 10 | 单元格分隔和布局 | 底色、边线 |
| [`CookiePairs`](../../desktop/native-ui/CookiePairs.tsx#L14) | 1 | 请求 Cookie 行 | 选项高光、按压反馈 |
| [`CookieLibrary`](../../desktop/native-ui/CookieLibrary.tsx#L56) | 3 | Cookie 域与持久化 | 滑块反馈、输入焦点 |

### 字段扩展

说明、媒体、转换和代码共用浮层。批量导入保留独立预览，避免覆盖未确认的内容。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`FormMediaDialog`](../../desktop/native-ui/DebugFormOptions.tsx#L353) | 1 | 媒体类型编辑 | 输入焦点、文字层级 |
| [`FormDescriptionDialog`](../../desktop/native-ui/DebugFormOptions.tsx#L393) | 1 | 参数说明编辑 | 选项高光、输入焦点 |
| [`FormConvertDialog`](../../desktop/native-ui/DebugFormOptions.tsx#L473) | 1 | 字段格式转换 | 选项高光、文字层级 |
| [`FormCodeDialog`](../../desktop/native-ui/FormCodeDialog.tsx#L52) | 2 | 从结构生成代码 | 滑块反馈、选项高光 |
| [`FormBulkEditor`](../../desktop/native-ui/FormBulkEditor.tsx#L27) | 1 | 批量文本输入 | 选项高光、按压反馈 |
| [`SourceMenuRowContent`](../../desktop/native-ui/DebugFormOptions.tsx#L63) | 2 | 来源行图文 | 文字层级、语义图标 |
| [`DictionaryLibraryMenu`](../../desktop/native-ui/DebugFormOptions.tsx#L92) | 1 | 参数说明库菜单 | 按压反馈、浮层边线 |

### 动态值

去掉未使用的 PairCommands。选择、表达式预览和转换链按编辑阶段保留。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`PairDialog`](../../desktop/native-ui/PairCommands.tsx#L18) | 1 | 按命令分发弹窗并恢复焦点 | 沿用 `DynamicPair` 的呈现 |
| [`DynamicPair`](../../desktop/native-ui/PairCommands.tsx#L54) | 1 | 单行动态值草稿及提交 | 文字层级、表单弹窗 |
| [`FormDynamicChooser`](../../desktop/native-ui/FormDynamicChooser.tsx#L103) | 1 | 动态值类型选择 | 输入焦点、按压反馈 |
| [`FormDynamicPopover`](../../desktop/native-ui/FormDynamicPopover.tsx#L109) | 1 | 锚点定位和动态预览 | 输入焦点、按压反馈 |
| [`FormValueEmpty`](../../desktop/native-ui/FormValueExtras.tsx#L24) | 2 | 未设置值的提示 | 文字层级、语义图标 |
| [`ValueReadback`](../../desktop/native-ui/FormValueExtras.tsx#L50) | 2 | 读取生成值 | 按压反馈、文字层级 |
| [`FormValuePreview`](../../desktop/native-ui/FormValueExtras.tsx#L105) | 1 | 区分展示及缺失值 | 沿用 `FormValueEmpty` 的呈现 |
| [`FormTransformRows`](../../desktop/native-ui/FormValueExtras.tsx#L184) | 1 | 转换步骤顺序 | 选项高光、输入焦点 |
| [`FormTransformPicker`](../../desktop/native-ui/FormValueExtras.tsx#L315) | 1 | 选择转换 | 按压反馈、文字层级 |
| [`FormFunctionPicker`](../../desktop/native-ui/FormValueExtras.tsx#L390) | 1 | 选择函数 | 输入焦点、按压反馈 |

### 认证和前后置

保留作用域、凭据、脚本和检查的执行顺序。使用公共勾选、编辑器和错误样式。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`AuthScope`](../../desktop/native-ui/AuthScope.tsx#L38) | 2 | 项目与目录认证继承 | 选项高光、输入焦点 |
| [`Grant`](../../desktop/native-ui/requests/RequestAuth.tsx#L42) | 1 | 授权类型相关字段 | 输入焦点、按压反馈 |
| [`RequestAuth`](../../desktop/native-ui/requests/RequestAuth.tsx#L287) | 3 | 单请求认证表单 | 勾选与混合态、选项高光 |
| [`RequestActions`](../../desktop/native-ui/requests/RequestActions.tsx#L142) | 2 | 前后置操作配置 | 勾选与混合态、滑块反馈 |
| [`RequestActionRows`](../../desktop/native-ui/requests/RequestActionRows.tsx#L19) | 1 | 前后置逐行编辑 | 滑块反馈、输入焦点 |
| [`AdvancedOperations`](../../desktop/native-ui/requests/RequestActions.tsx#L58) | 1 | 高级操作编辑 | 文字层级、表单弹窗 |
| [`RequestChecks`](../../desktop/native-ui/requests/RequestChecks.tsx#L141) | 1 | 校验条件 | 滑块反馈、选项高光 |
| [`AdvancedChecks`](../../desktop/native-ui/requests/RequestChecks.tsx#L63) | 1 | 高级校验 | 文字层级、表单弹窗 |
| [`ScriptDialog`](../../desktop/native-ui/requests/RequestScript.tsx#L25) | 1 | 脚本独立窗口 | 文字层级、表单弹窗 |
| [`InlineScript`](../../desktop/native-ui/requests/RequestScript.tsx#L126) | 1 | 脚本内嵌区 | 按压反馈、文字层级 |

### 代码编辑

底层复用 CodeEditor。只读预览、差异视图和可编辑正文分别处理选择、焦点和滚动。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`CodeEditor`](../../desktop/native-ui/CodeEditor.tsx#L13) | 14 | 原生编辑器桥接、光标和行尾 | 代码底色、选择与活动行 |
| [`CodeField`](../../desktop/native-ui/CodeEditor.tsx#L134) | 60 | 带边框的代码表单 | 编辑器主题 |
| [`CodePreview`](../../desktop/native-ui/CodeEditor.tsx#L101) | 35 | 只读代码预览 | 编辑器主题 |
| [`BodyEditor`](../../desktop/native-ui/BodyEditor.tsx#L39) | 8 | 正文剪贴板与选择范围 | 原生编辑器焦点与活动行 |
| [`EditorColumns`](../../desktop/native-ui/EditorColumns.tsx#L5) | 2 | 编辑器分列 | 边线 |
| [`TextDiff`](../../desktop/native-ui/primitives.tsx#L683) | 2 | 版本差异和增删高亮 | 边线、底色 |
| [`Code`](../../desktop/native-ui/RecentPreview.tsx#L66) | 7 | 历史记录中的代码预览 | 代码预览 |

### 正文

协议与二进制输入各自保留。共享正文工具条、代码底色和辅助面板。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`BodySelector`](../../desktop/native-ui/BodySelector.tsx#L11) | 2 | 正文格式选择 | 选项高光、单选指示 |
| [`BinaryBody`](../../desktop/native-ui/BodyFields.tsx#L50) | 2 | 二进制文件输入 | 按压反馈、文字层级 |
| [`GraphQLBody`](../../desktop/native-ui/BodyFields.tsx#L164) | 1 | 查询与变量 | 输入焦点、按压反馈 |
| [`RawRequestBody`](../../desktop/native-ui/RawRequestBody.tsx#L33) | 3 | Raw 编辑区和工具栏 | 淡色工具条、等宽正文与行号分隔 |
| [`RawBodyDescriptions`](../../desktop/native-ui/RawBodyDescriptions.tsx#L9) | 1 | Raw 字段描述 | 按压反馈、文字层级 |
| [`RawBodyDynamic`](../../desktop/native-ui/RawBodyDynamic.tsx#L19) | 1 | Raw 动态插入 | 选项高光、输入焦点 |
| [`RawHelper`](../../desktop/native-ui/RawHelper.tsx#L50) | 1 | 参数助手 | 选项高光、按压反馈 |
| [`RawHelperPreset`](../../desktop/native-ui/RawHelperPreset.tsx#L46) | 1 | 助手预设 | 输入焦点、按压反馈 |

### 设计

设计信息、参数、正文、响应分区各自保存。去掉未引用的预设外壳，沿用期望选择器。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DesignHeading`](../../desktop/native-ui/DesignMetadata.tsx#L23) | 6 | 设计章节标题 | 文字层级、语义图标 |
| [`DesignMetadata`](../../desktop/native-ui/DesignMetadata.tsx#L32) | 2 | 接口设计元数据 | 选项高光、按压反馈 |
| [`DesignBody`](../../desktop/native-ui/DesignParameters.tsx#L20) | 1 | 设计模式正文 | 按压反馈、文字层级 |
| [`DesignParameters`](../../desktop/native-ui/DesignParameters.tsx#L112) | 1 | 参数设计区 | 按压反馈、标签状态 |
| [`DesignResponses`](../../desktop/native-ui/DesignResponses.tsx#L100) | 1 | 响应定义和示例 | 选项高光、输入焦点 |
| [`ExpectationSettingsForm`](../../desktop/native-ui/ExpectationSettingsForm.tsx#L8) | 3 | 响应期望设置 | 输入焦点、文字层级 |

### 请求详情

保留抽屉承载和分栏内容，版本差异与代码生成有不同数据来源。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`RequestPanels`](../../desktop/native-ui/requests/RequestPanels.tsx#L806) | 1 | 请求侧栏分发 | 侧栏阴影 |
| [`CodePanel`](../../desktop/native-ui/requests/RequestPanels.tsx#L48) | 1 | 代码生成预览 | 按压反馈、文字层级 |
| [`VersionsPanel`](../../desktop/native-ui/requests/RequestPanels.tsx#L386) | 1 | 版本历史和恢复 | 选项高光、输入焦点 |
| [`VersionChanges`](../../desktop/native-ui/requests/RequestPanels.tsx#L283) | 1 | 版本定义差异 | 文字层级、空状态 |
| [`DescriptionPanel`](../../desktop/native-ui/requests/RequestPanels.tsx#L836) | 1 | 接口描述编辑 | 沿用 `Dialog` 的呈现 |

## 响应和证据

### 响应

等待、空白、成功和实际发送记录按状态分开。插图和快捷键仅在空间足够时出现。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`HTTPResponsePane`](../../desktop/native-ui/HTTPRequestParts.tsx#L84) | 2 | 状态、耗时与响应标签 | 状态入场与响应分区 |
| [`PendingResponse`](../../desktop/native-ui/ResponseEvidence.tsx#L618) | 2 | 未发送、等待和取消 | 自适应插图、简短提示和等待骨架 |
| [`ResponseBody`](../../desktop/native-ui/ResponseBody.tsx#L62) | 1 | 正文展示和编码 | 选项高光、按压反馈 |
| [`ResponseEvidence`](../../desktop/native-ui/ResponseEvidence.tsx#L800) | 1 | 按类别呈现响应证据 | 按压反馈、文字层级 |
| [`StaticResponse`](../../desktop/native-ui/StaticResponse.tsx#L228) | 2 | 静态示例响应 | 文字层级 |
| [`ResponseText`](../../desktop/native-ui/StaticResponse.tsx#L141) | 3 | 静态响应文本 | 代码预览 |
| [`MergedTable`](../../desktop/native-ui/StaticResponse.tsx#L174) | 1 | 合并后的静态数据 | 边线、浅层背景 |

### 发送证据

空表、真实值和跳转链依赖不同的数据完整性。保留区分，复用代码、表格和状态色。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ResultLiteral`](../../desktop/native-ui/ResponseEvidence.tsx#L43) | 10 | 原始数据展示 | 代码预览 |
| [`UnsentActual`](../../desktop/native-ui/ResponseEvidence.tsx#L62) | 1 | 未发送时的请求定义 | 文字层级、下划线滑动 |
| [`SentActual`](../../desktop/native-ui/ResponseEvidence.tsx#L462) | 2 | 实际发送的请求 | 按压反馈、文字层级 |
| [`ActualRedirectTrace`](../../desktop/native-ui/ResponseEvidence.tsx#L380) | 1 | 重定向链 | 按压反馈、文字层级 |
| [`CookieTable`](../../desktop/native-ui/ResponseEvidence.tsx#L168) | 3 | Cookie 字段表 | 按压反馈、文字层级 |
| [`UnsentTable`](../../desktop/native-ui/ResponseEvidence.tsx#L298) | 1 | 未发送时的头或 Cookie 表 | 边线 |
| [`Headers`](../../desktop/native-ui/ResponseEvidence.tsx#L313) | 2 | 已收发的头信息 | 文字层级 |
| [`AssertionResults`](../../desktop/native-ui/ResponseEvidence.tsx#L681) | 2 | 断言结果分组 | 按压反馈、文字层级 |

### 示例

保存前确认、数组编辑和协议示例分别保留。共用对话框和代码展示。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ResponseCapture`](../../desktop/native-ui/ResponseCapture.tsx#L24) | 1 | 从实际结果保存示例 | 选项高光、输入焦点 |
| [`ResponseExampleDialog`](../../desktop/native-ui/ResponseExampleDialog.tsx#L10) | 2 | 响应示例确认窗口 | 输入焦点、文字层级 |
| [`ResponseExampleEditor`](../../desktop/native-ui/ResponseExampleEditor.tsx#L8) | 1 | 示例正文编辑 | 正文焦点 |
| [`ExampleArrayEditor`](../../desktop/native-ui/requests/RequestExamples.tsx#L30) | 2 | 示例数组维护 | 按压反馈、文字层级 |
| [`Metadata`](../../desktop/native-ui/requests/RequestExamples.tsx#L130) | 2 | 示例属性 | 输入焦点、按压反馈 |
| [`GraphQLExamples`](../../desktop/native-ui/requests/RequestExamples.tsx#L281) | 1 | 查询示例 | 文字层级、代码预览 |
| [`DebugExamples`](../../desktop/native-ui/requests/RequestExamples.tsx#L303) | 1 | 调试示例 | 按压反馈、文字层级 |

### 结构工具

表头触发器、工具窗口、样本草稿分层，保证关闭工具时保留原始响应。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ResponseBodyHeader`](../../desktop/native-ui/ResponseSchemaTools.tsx#L35) | 3 | 响应结构工具栏 | 下划线滑动 |
| [`ResponseSchemaToolDialog`](../../desktop/native-ui/ResponseSchemaTools.tsx#L166) | 5 | 响应结构工具窗口 | 选项高光、按压反馈 |
| [`SampleEditor`](../../desktop/native-ui/ResponseSchemaTools.tsx#L282) | 2 | 样本源码编辑 | 编辑器主题 |

### 最近记录

列表和详情共用预览区标题与代码展示。模型参数和键值表的列定义各自保留。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Recent`](../../desktop/native-ui/Recent.tsx#L65) | 1 | 保存历史与发送历史切换 | 列表分区和选中反馈 |
| [`RecentPreview`](../../desktop/native-ui/RecentPreview.tsx#L886) | 1 | 历史记录详情 | 按压反馈、文字层级 |
| [`PreviewBlockTitle`](../../desktop/native-ui/RecentPreview.tsx#L238) | 3 | 预览分组标题 | 文字层级 |
| [`SchemaPreview`](../../desktop/native-ui/RecentPreview.tsx#L257) | 1 | 结构预览 | 文字层级、语义色 |
| [`PairTable`](../../desktop/native-ui/RecentPreview.tsx#L78) | 5 | 简单键值摘要 | 文字层级 |

### 历史详情

保留保存快照与实际发送两种来源，共用预览代码、标签和空状态。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Payload`](../../desktop/native-ui/RecentPreview.tsx#L147) | 1 | 实际请求负载 | 沿用 `Code` 的呈现 |
| [`SavedPayload`](../../desktop/native-ui/RecentPreview.tsx#L415) | 1 | 已保存版本负载 | 语义色 |
| [`SavedResponseExamples`](../../desktop/native-ui/RecentPreview.tsx#L475) | 1 | 已保存示例 | 下划线滑动 |
| [`SavedMockAddress`](../../desktop/native-ui/RecentPreview.tsx#L568) | 1 | 记录中的 Mock 地址 | 输入焦点、按压反馈 |
| [`Saved`](../../desktop/native-ui/RecentPreview.tsx#L637) | 1 | 保存时的定义 | 文字层级、协议色 |
| [`SentSection`](../../desktop/native-ui/RecentPreview.tsx#L724) | 2 | 已发送区段 | 按压反馈 |
| [`SentRequestEvidence`](../../desktop/native-ui/RecentPreview.tsx#L750) | 2 | 发送证据摘要 | 按压反馈、文字层级 |

## 文档与分享

### 文档

编辑、预览及只读文档共用正文和代码配色。保留 Markdown 分栏与图片展示逻辑。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DocumentWorkspace`](../../desktop/native-ui/DocumentWorkspace.tsx#L15) | 1 | 文档工作区及编辑状态 | 输入焦点、按压反馈 |
| [`DocumentPreview`](../../desktop/native-ui/DocumentPreview.tsx#L128) | 4 | 富文本渲染 | 正文层级、文档块与代码底色 |
| [`DocumentCodeBlock`](../../desktop/native-ui/DocumentPreview.tsx#L95) | 3 | 代码块语言与复制 | 按压反馈、代码预览 |
| [`MarkdownPreviewPane`](../../desktop/native-ui/MarkdownEditor.tsx#L128) | 2 | 预览面板 | 文档层级 |
| [`MarkdownSplitEditor`](../../desktop/native-ui/MarkdownEditor.tsx#L177) | 3 | Markdown 双栏编辑 | 勾选与混合态、按压反馈 |
| [`DocumentationPreview`](../../desktop/native-ui/DocumentationPreview.tsx#L219) | 1 | 组合项目文档 | 按压反馈、文字层级 |

### 文档段落

区分纯文本、代码、Markdown 和接口详情，保留各自的转义与排版。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Table`](../../desktop/native-ui/DocumentationPreview.tsx#L27) | 3 | 只读参数文档 | 文字层级 |
| [`Literal`](../../desktop/native-ui/DocumentationPreview.tsx#L69) | 6 | 纯文本数据 | 代码预览 |
| [`Markdown`](../../desktop/native-ui/DocumentationPreview.tsx#L78) | 2 | 文档内渲染段落 | 文档层级 |
| [`DocHeading`](../../desktop/native-ui/DocumentationPreview.tsx#L85) | 5 | 文档层级标题 | 文字层级 |
| [`RequestDetails`](../../desktop/native-ui/DocumentationPreview.tsx#L92) | 1 | 接口详情章节 | 文字层级 |

### 分享

设置、版本、对外链接与编辑器有独立确认步骤，复用表单和窗口。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`DocumentSettings`](../../desktop/native-ui/DocumentSettings.tsx#L14) | 1 | 文档属性和范围配置 | 勾选与混合态、选项高光 |
| [`DocumentShares`](../../desktop/native-ui/DocumentShares.tsx#L29) | 1 | 分享列表、链接和筛选 | 勾选与混合态、选项高光 |
| [`DocumentVersionsDialog`](../../desktop/native-ui/DocumentVersionsDialog.tsx#L24) | 1 | 版本正文及恢复 | 输入焦点、按压反馈 |
| [`ShareEditor`](../../desktop/native-ui/ShareEditor.tsx#L30) | 1 | 分享权限和有效期 | 勾选与混合态、选项高光 |

## 测试与模拟

### 用例

复用确认、详情和响应展示。运行前检查与运行后报告分开，状态文字与颜色配套。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`CaseWorkspace`](../../desktop/native-ui/CaseWorkspace.tsx#L94) | 1 | 用例分组与批量执行 | 勾选与混合态、按压反馈 |
| [`CaseDialog`](../../desktop/native-ui/CaseDialog.tsx#L30) | 1 | 用例快照及保存 | 选项高光、输入焦点 |
| [`CaseRunPreview`](../../desktop/native-ui/CaseWorkspace.tsx#L22) | 1 | 用例运行前预览 | 按压反馈、文字层级 |
| [`CaseReports`](../../desktop/native-ui/CaseReports.tsx#L43) | 1 | 批次报告列表 | 选项高光、输入焦点 |
| [`CaseReportDetail`](../../desktop/native-ui/CaseReportDetail.tsx#L378) | 1 | 批次统计及条目 | 文字层级、下划线滑动 |
| [`CaseReportResponse`](../../desktop/native-ui/CaseReportDetail.tsx#L308) | 1 | 用例内的响应详情 | 文字层级、侧栏阴影 |
| [`CaseEntry`](../../desktop/native-ui/CaseReportDetail.tsx#L178) | 1 | 单条用例结果 | 按压反馈、文字层级 |

### 统计

保留占比条、摘要、压测配置及报告，统一数值层级和语义色。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`RateBar`](../../desktop/native-ui/CaseReportDetail.tsx#L117) | 2 | 通过率与进度 | 文字层级 |
| [`InfoRows`](../../desktop/native-ui/CaseReportDetail.tsx#L153) | 3 | 报告键值指标 | 文字层级 |
| [`LoadWorkspace`](../../desktop/native-ui/LoadWorkspace.tsx#L283) | 1 | 压测参数与运行控制 | 滑块反馈、输入焦点 |
| [`LoadReport`](../../desktop/native-ui/LoadWorkspace.tsx#L119) | 1 | 压测结果与导出 | 按压反馈、文字层级 |
| [`Metrics`](../../desktop/native-ui/LoadWorkspace.tsx#L85) | 3 | 压测指标数值网格 | 文字层级 |

### 计划

步骤编辑、结构、历史和证据分别处理不同生命周期。共享折叠、按钮和窗口样式。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`Plans`](../../desktop/native-ui/plans/Plans.tsx#L29) | 1 | 计划列表和执行编排 | 勾选与混合态、选项高光 |
| [`PlanPicker`](../../desktop/native-ui/plans/PlanSources.tsx#L20) | 1 | 选择计划来源 | 勾选与混合态、输入焦点 |
| [`PlanInspection`](../../desktop/native-ui/plans/PlanSources.tsx#L265) | 2 | 计划内容检查 | 文字层级、模式底板 |
| [`PlanStepEditor`](../../desktop/native-ui/plans/PlanStepEditor.tsx#L28) | 1 | 步骤参数与校验 | 勾选与混合态、选项高光 |
| [`PlanStructure`](../../desktop/native-ui/plans/PlanStepEditor.tsx#L269) | 1 | 计划步骤树 | 选项高光、按压反馈 |
| [`PlanHistory`](../../desktop/native-ui/plans/PlanHistory.tsx#L192) | 1 | 执行历史 | 按压反馈、文字层级 |
| [`Disclosure`](../../desktop/native-ui/plans/PlanHistory.tsx#L19) | 4 | 展开控制 | 按压反馈、文字层级 |
| [`Evidence`](../../desktop/native-ui/plans/PlanHistory.tsx#L66) | 6 | 步骤证据 | 代码预览 |
| [`StepResult`](../../desktop/native-ui/plans/PlanHistory.tsx#L88) | 2 | 单步骤执行结果 | 文字层级 |

### 计划 HTTP

保留动态字段、断言规则与键值行的校验，共用紧凑表单控件。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`PlanHTTPFields`](../../desktop/native-ui/plans/PlanHTTPFields.tsx#L414) | 1 | HTTP 步骤的字段集合 | 按压反馈、文字层级 |
| [`Section`](../../desktop/native-ui/plans/PlanHTTPFields.tsx#L15) | 8 | 步骤表单分区 | 按压反馈 |
| [`Line`](../../desktop/native-ui/plans/PlanHTTPFields.tsx#L41) | 9 | 步骤内单行布局 | 选项高光、输入焦点 |
| [`DynamicFields`](../../desktop/native-ui/plans/PlanHTTPFields.tsx#L89) | 3 | 动态表达式 | 勾选与混合态、文字层级 |
| [`Pairs`](../../desktop/native-ui/plans/PlanHTTPFields.tsx#L175) | 2 | 键值参数 | 勾选与混合态、选项高光 |
| [`Rules`](../../desktop/native-ui/plans/PlanHTTPFields.tsx#L332) | 2 | 步骤规则 | 按压反馈 |

### 模拟

Mock 设置行使用公共布局。条件表、响应预览和生成配置保留独立状态。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`MockWorkspace`](../../desktop/native-ui/MockWorkspace.tsx#L207) | 1 | Mock 分支状态 | 滑块反馈、选项高光 |
| [`ProjectMockSettings`](../../desktop/native-ui/MockWorkspace.tsx#L89) | 1 | 项目 Mock 默认配置 | 滑块反馈、选项高光 |
| [`MockGeneration`](../../desktop/native-ui/ProjectSettings.tsx#L465) | 1 | 模拟生成配置 | 滑块反馈、输入焦点 |
| [`MockExpectation`](../../desktop/native-ui/MockExpectation.tsx#L163) | 1 | 期望定义 | 按压反馈、文字层级 |
| [`ResponseChoice`](../../desktop/native-ui/MockWorkspace.tsx#L169) | 1 | 匹配 Mock 定义、示例与自定义期望 | 选项高光、文字层级 |
| [`Preview`](../../desktop/native-ui/MockExpectation.tsx#L29) | 1 | 期望预览 | 文字层级、编辑器主题 |
| [`MockConditions`](../../desktop/native-ui/MockConditions.tsx#L120) | 1 | 匹配条件 | 选项高光、输入焦点 |
| [`Table`](../../desktop/native-ui/MockConditions.tsx#L83) | 1 | 条件编辑列 | 文字层级 |
| [`MockResponseEditor`](../../desktop/native-ui/MockResponseEditor.tsx#L29) | 1 | 模拟响应编辑 | 按压反馈、文字层级 |

### 模拟字段

字段菜单、示例选择与生成选项按用途分开，复用同一套悬停和选中反馈。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`MockValueMenu`](../../desktop/native-ui/MockSchemaField.tsx#L124) | 2 | 模拟规则菜单 | 选项高光、按压反馈 |
| [`FormExamplePicker`](../../desktop/native-ui/MockSchemaField.tsx#L326) | 1 | 字段示例选择 | 按压反馈、文字层级 |
| [`MockFieldSettings`](../../desktop/native-ui/MockSchemaField.tsx#L371) | 2 | 字段格式与示例设置 | 滑块反馈、选项高光 |

## 协议会话

### 协议入口

工具目录、会话管理和报文查看共用菜单与代码配色，保留连接生命周期。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`ProtocolEditor`](../../desktop/native-ui/Protocols.tsx#L407) | 1 | 协议类型和会话分发 | 选项高光、输入焦点 |
| [`ProtocolToolsMenu`](../../desktop/native-ui/ProtocolTools.tsx#L82) | 2 | 工具动作入口 | 按压反馈、文字层级 |
| [`ProtocolTools`](../../desktop/native-ui/ProtocolTools.tsx#L783) | 1 | 协议工具工作区 | 按压反馈、文字层级 |
| [`ProtocolCatalog`](../../desktop/native-ui/ProtocolTools.tsx#L636) | 1 | 协议目录 | 按压反馈、文字层级 |
| [`CaptureWorkbench`](../../desktop/native-ui/ProtocolTools.tsx#L161) | 1 | 采集与回放 | 输入焦点、按压反馈 |
| [`ProtocolManagerSessions`](../../desktop/native-ui/ProtocolManagerSessions.tsx#L32) | 1 | 会话管理 | 输入焦点、按压反馈 |
| [`GlobalWireSessionResponse`](../../desktop/native-ui/GlobalWireSessionResponse.tsx#L14) | 1 | 全局会话结果 | 文字层级 |
| [`WireResponseCode`](../../desktop/native-ui/WireResponseCode.tsx#L7) | 12 | 传输数据代码视图 | 按压反馈、文字层级 |

### 流与消息

保留不同协议的连接、监听与选中事件状态。共用标签、消息编辑和按钮反馈。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`SSERequestEditor`](../../desktop/native-ui/SSERequestEditor.tsx#L44) | 1 | 事件流请求编辑 | 输入焦点、按压反馈 |
| [`SSEResponse`](../../desktop/native-ui/SSEResponse.tsx#L51) | 1 | 事件分段及聚合 | 输入焦点、按压反馈 |
| [`WebSocketWorkspace`](../../desktop/native-ui/WebSocketWorkspace.tsx#L52) | 1 | 双向连接与消息 | 输入焦点、按压反馈 |
| [`GrpcStream`](../../desktop/native-ui/GrpcStream.tsx#L13) | 1 | RPC 流式消息 | 输入焦点、按压反馈 |
| [`SocketIOEditor`](../../desktop/native-ui/SocketIOEditor.tsx#L50) | 1 | Socket.IO 会话编辑 | 选项高光、输入焦点 |
| [`SocketIOListeners`](../../desktop/native-ui/SocketIOListeners.tsx#L8) | 1 | 监听事件清单 | 滑块反馈、输入焦点 |
| [`SocketIOMessages`](../../desktop/native-ui/SocketIOMessages.tsx#L25) | 1 | 发送消息与示例 | 勾选与混合态、选项高光 |
| [`TCPMethod`](../../desktop/native-ui/TCPMethod.tsx#L45) | 1 | TCP 报文配置 | 输入焦点、按压反馈 |
| [`TCPSettings`](../../desktop/native-ui/TCPSettings.tsx#L17) | 2 | TCP 连接设置 | 输入焦点、按压反馈 |

### 查询

查询清单、结构目录、设计预览按数据来源分开，复用树层级和代码展示。

| 组件与源码 | 调用 | 独立职责 | 视觉与交互 |
| --- | ---: | --- | --- |
| [`NamedQueries`](../../desktop/native-ui/GraphQLWorkspace.tsx#L38) | 1 | 具名查询选择 | 选项高光、输入焦点 |
| [`GraphQLDesignPreview`](../../desktop/native-ui/GraphQLWorkspace.tsx#L309) | 1 | 查询设计预览 | 文字层级、代码预览 |
| [`SchemaDirectory`](../../desktop/native-ui/GraphQLWorkspace.tsx#L411) | 2 | Schema 目录 | 选项高光、输入焦点 |
