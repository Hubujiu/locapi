# Visual verification checkpoint — 2026-10-18

This file records historical Chromium comparisons. Each screenshot, measurement, and finding applies to its named capture and build. For current NSH checks, use the [handoff test commands](HANDOFF.md#当前复验入口) and the [native window checks in CI](.github/workflows/ci.yml). The historical capture method and comparison requirements remain in the [HTTP workbench baseline](docs/visual/HTTP-WORKBENCH-BASELINE.md).

final result: blocked

## Evidence and state

- Source: https://offline.apipost.net/images/apipost-desktop-light.png, downloaded and viewed as /tmp/official-apipost-light.png. Source1328×875pixels.
- Implementation: ad4587cab116987afe4df52f18d4e3ea6ae2efe8, Actions39100470579, artifact12125919386, SHA25644ce12666578eb58a9681e7d1df390371bdd573a37bce4518c81f2e48b7f26e0.
- Browser screenshot: /tmp/ui-ad4587/local-api-reference-light.png, CSSviewport1328×876, deviceScaleFactor1. The1pxheight difference is recorded rather than attributed to product drift. Both views show light-theme JSON request editing with no response; project data/URLs and original branding differ intentionally.
- Additional inspected states: /tmp/ui-ad4587/local-api-step-editor.png and local-api-function-validation.png. These verify advanced step editing and a function preview, not source-identical official modal layouts.
- Full-view images were opened together in one tool response. A pixel-normalized side-by-side composite and focused post-fix comparisons are still pending; this is not a complete fidelity pass.

## Findings and iteration history

- P2: Request editor block and response separator were lower than the source by roughly20px/40px. Reduced mode/URL margins, normalized URL height, shortened request panel and raw selector, aligned code/gutter18pxlineheight in673acb3. Added geometry assertions. Post-fix browser evidence is pending.
- P2: Function test result was clipped below the fold at1000×760. Generic modal textarea minimum170pxoverrode the compact controls. Raised compact-selector specificity in3eabe40, with bounding-box verification for on-screen result/input height. Post-fix browser evidence is pending.
- P2: Native select borders, secondary sidebar actions, text density and original sidebar/header spacing still differ. Further comparisons must retain the real controls and not replace functionality with a screenshot.
- P2: Failure evidence previously consisted of undifferentiated JSON and dropped pre-script assertion details. e03d08c preserves phase-labelled assertions and groups evidence/default-opens failed steps. Local175tests pass. Browser regression first failed because its script editor section was collapsed; corrected in673acb3, pending revalidation.

## Required surfaces

- Typography: both use compact sans-serif UI and monospace request content. Lineheight drift addressed, pending screenshot validation. Font rendering and text-density matching are not declared complete.
- Layout:50pxrail/297pxtree and centered project controls verified; vertical-rhythm fixes pending.
- Colors: warm cream/gold and warm dark palette verified visually, not a pixel-level color certification.
- Images/icons: original Local API branding and line-art empty state intentionally distinguish this product. The official brand/illustration is not copied; exact asset parity is not claimed.
- Content: source sample data is reproduced with a local mock URL; extra assertion/extraction capabilities and omitted licensing UI are explicit differences.

## Interaction and console evidence

ad4587's Chromium suite passed primary request/save/reload, modes, repeated modal dismissal, unsaved draft retention, advanced plan editing/save-conflict cancellation, protocol fixtures, function testing, and script persistence. CI records console/page errors and uploads video/trace. Later edits require their own full run; old green does not certify them.

## Next gate

Wait for the latest exact-head CI and inspect its screenshots. At05:37UTC GitHub connector returned no workflow records for673acb3or3eabe40, despite verified PR head advancement. No cause established. Local Chromium execution is blocked by the existing sandbox; its security restrictions have not been bypassed. No merge/deployment/complete-fidelity claim.

## Post-fix inspection — 09:04UTC

- 3eabe40 screenshot archive12130943185 hash e48b516a16c13d2a5f89612c1cb056b1d904e66e11979989de5964d34f9fafc1 extracted and compared side-by-side with the official reference in /tmp/api-reference-comparison.png. URL/editor/response geometry corrected; P2 vertical-rhythm issue resolved.
- eb2935b9 full CI39113795792 passed9/9. UI archive12130919825 hash b15b9f599d7bfe08f63a6520c97562b2b123476b90ea9793a109d1ef473524cc inspected. Function result6is now fully visible above the dialog footer; failed precondition shows explicit assertion and script log. These earlier P2issues are resolved.
- Current remaining fidelity findings are the native selects, sidebar secondary actions and type density. Overall final result remains blocked for full visual equivalence; this does not contradict functional CI success.

## Post-fix inspection — 09:37 UTC

- Latest verified commit946f5d95ed36cd52568fc57c7ce5b7bf708d21a8, Actions39115885319, all9jobs success and181core tests. Actual UI artifact12132740651, SHA25618e5d6b76438af205a5f620afeb03ebd987bc34e7bac3b813f4cb6777500175e.
- Comparison /tmp/api-comparison-946.png pairs the official1328×875reference with the browser1328×876capture without scaling. Search/type selector now share a row; extra sidebar actions are consolidated; native folder markers and immediate tab/tree renaming are visible. These earlierP2issues are resolved.
- The remaining typography hierarchy adjustment is pending its own capture. Original branding, demo content and license omission remain explicit scope differences. Full exact-equivalence result remains blocked; no hidden behavior or pixel-perfect claim is made.

## Post-fix inspection — 10:34 UTC

- b131877c / Actions39119424829 passed all9jobs. UI artifact12133252896 SHA2565efcd639d8ac43515a935f65bc174e2e0c3e95f0bd723742f19388c55374bd36 verified; HTTP/2 proxy screenshot visibly shows the actual h2 POST response and sent JSON.
- Previous4cee3 capture independently confirmed response-schema actions above the modal footer and load inputs2/2 matching results. These control issues are resolved. Exact visual-equivalence status remains blocked; no whole-product completion claim.

## Post-fix inspection — 10:45 UTC

- c222710 Actions39120343402 passed9/9; archive12133464973 SHA256030a3bd5a9ec283a54c32705d936b4831a1b06f8d3de7c8b4d74eef104710fef verified. The1000px HTTP/2 response capture now shows the complete200status, duration and size, with independent horizontal tab scrolling. Geometry/hit-test and last-tab navigation checks passed. Narrow metrics clipping is resolved; full fidelity remains blocked.

## Post-fix inspection — 15:10 UTC

- f287e7287ddb2e510f243809b80a61838c9bd6b5 / Actions39138963665 passed all nine jobs. UI archive12139859472 SHA256bd80a041532e5442f222c3fe8f84b38b3d8ff5361b396c39fc8fc803ab79e44c downloaded and verified.
- Raw Body dynamic editor capture inspected: input stays compact, non-Mock fields are hidden, footer actions remain visible. The conflict toast comes from an intentionally rejected save in the regression flow. The full browser suite now passes after success-record scoping; screenshot inspection alone was not used as a substitute.
- Original branding and advanced original layouts remain documented differences; exact equivalence is not declared.

## Native standalone checkpoint — 2026-11-19

final result: blocked (whole-product pixel equivalence); HTTP geometry slice verified.

- Source is the actual official Apipost standalone 2.0.1 Linux x64 window, light theme, POST 创建用户, raw JSON, unsent. Window is 1188 × 848, with only the bottom 36 px device-identifying strip cropped from the evidence PNG. Reference SHA256: `2094a36ddfe5cc0487b66985c9f288eb27209be8610ead97054771ba71716216`.
- Implementation is `522faff8985a6966ec87e4fff3f270953102e4e7`, real Chromium at 1188 × 848, DPR 1, same visible request body/name/URL, no network request sent. Light capture SHA256: `4d979ceb412b6e0fc2122762ad97fc06e590faf2a6a017179a3b63ed5610d068`. Both reference and latest implementation images were opened and inspected, then the typography/action-spacing slice was recaptured after refinement.
- Passing measurements in both themes: rail 50, tree 263, tabs 38; URL y138/h40; request tabs y178/h43; editor frame y273; response y495; response tabs h44 plus border. Browser console has no page errors and draft fields are unchanged after theme switching. These checks are part of the existing browser smoke, not an optional screenshot-only check.
- Resolved P2: project pane and stacked HTTP vertical rhythm differed from the actual native window. Resolved P2: editor text used excessive 13/18 px font/line height and 12 px inset; desktop stacked editor now uses the observed 12/16 px rhythm and 62 px gutter. Generation action stays left and formatting/expand controls stay right. Request send/save dropdowns are grouped without removing controls.
- Capture correction: filling the body had left the textarea scrolled to its last line, clipping the opening brace. Both overlay and textarea scroll positions are now reset before capture; this is capture-state normalization, not a pixel rewrite.
- Remaining P2: URL width differs because Local API retains its dedicated cURL control, plus additional protocol, assertion, extraction, visualization and script capabilities. Original branding/icons are intentionally retained. Source has five sample requests while the isolated implementation fixture has one; status choices and project-tree content are not identical. A whole-image changed-pixel score includes these content differences and must not be reported as a pure style score or pass threshold.
- Dark implementation capture is a regression check only. No native dark screenshot was provided to this slice, so dark-source fidelity is unverified. Other screens and post-send HTTP states remain outside this verified slice. No whole-product parity or release completion is claimed.

## Windows Raw 请求体检查 — 2026-12-08

final result: passed

- 对照用户附件第 2、3 张的默认态和悬停态，以及 Windows 参考应用的可视化编辑、字段描述、更多菜单和查找面板。附件为 982 × 395 和 948 × 41 像素。Windows 实现截图为 1280 × 900 和 715 × 620 像素，分别对应同尺寸的测试视口。对照图裁切组件区域，保持原像素尺寸。证据保存在 `%TEMP%/local-api-raw-body-qa-1a2545/`，并排图为 `comparison.png`。
- 两个入口使用相同的 41 px 工具栏、12 px 等宽正文、16 px 行高和参数助手。对照检查了字号、间距、按钮文案、图标和焦点。蓝色配色、原生图标及 Schema 表格沿用 Local API；参考截图的正文为空，验证截图使用含注释的测试正文。
- 首轮实窗发现提取窗口底部截到最后一行，且宽屏编辑区偏矮。增高窗口内容区和宽屏默认请求体后，复核了 `descriptions.png`、`raw-idle.png`、`raw-hover.png` 和 `design-hover.png`。
- Windows 原生交互通过。验证了注释提取、美化时保留大整数原文、简化、查找替换、Schema 保存和生成、预览与代码窗口、返回与取消，以及窄窗更多菜单和放大。参数助手、请求体类型键盘操作、响应搜索与分栏的相关回归也通过。

## Windows 设计响应参数检查 — 2026-12-08

final result: passed

- 对照用户附件 `codex-clipboard-b003996f-65d7-4690-9f54-c3df79fcc44f.png` 和 `codex-clipboard-4aa77493-eaf6-454b-ba94-1807710ec0e1.png`。参考分别为 950 × 288 和 341 × 230 像素，Windows 窗口捕获为 1280 × 900 像素。按默认态和浮层打开态裁切对照，保持原像素尺寸。证据保存在 `%TEMP%/local-api-response-qa-1a2545/`，并排图为 `comparison.png`。
- 核对了标签层级、表单文案、根行高度、输入框间距和浮层锚点。颜色、图标和焦点样式使用 Local API 的原生组件。首轮实窗中，响应体标签在工具栏里被挤到零宽。补足标签宽度后，`default.png` 和 `new-expectation.png` 里均可见「数据结构」和「示例」。
- Windows 测试覆盖默认的 200/404 标签、JSON 根节点、浮层位置、状态码和格式选择、自定义媒体类型、Escape 取消、重复状态校验，以及确认后选中新期望。HTML 示例编辑和响应定义往返测试通过。独立的 XML 测试仍有一项断言失败，加载修改前的响应模型时同样复现。

## Windows 设计页元数据检查 — 2026-12-08

final result: passed

- 将附件 `codex-clipboard-13de21c5-c88e-4976-8a68-97140b2671cc.png`（820 × 853 像素）和 Windows 实现（1280 × 900 像素）的头部区域并排截图，保留原像素尺寸。`%TEMP%/local-api-metadata-qa-1a2545/comparison.png` 使用带两个已配置属性及一个已选标签的样例。
- 核对了目录、标签及第二排属性的对齐、尺寸、文字和下拉状态。使用 Local API 原生颜色与输入组件。默认项目未启用自定义属性，重新启动后的实际界面仅显示第一排。
- Windows 原生测试核对了选目录、复用标签、键盘创建标签、移除标签、自定义属性更新及绑定服务在「请求选项」内保存。属性导入、目录树和批量标签相关回归通过。

## Windows 请求参数表检查 — 2026-12-08

final result: passed

- 对照附件 `codex-clipboard-61200e9c-c2e6-45a0-bf1c-5bfbb4fe707a.png`（942 × 331 像素）与 1280 × 900 Windows 测试窗口。按组件区域原尺寸裁切，`%TEMP%/local-api-parameters-qa-1a2545/comparison.png` 展示了 Header 继承行、收起态和 Query。测试项目有全局与目录两种来源；实际默认项目没有配置公共 Header。
- 核对了眼睛图标、显示状态、三列边界、字段类型与必填提示。设计和调试的 Header、Query 与 Body 表单共用参数表、单元格和批量编辑，使用 Local API 的控件和配色。路径联动与 Cookie 管理分别由各自入口处理。
- Windows 原生测试验证了显隐只影响显示、同名覆盖、三处表格的行高、Query 批量编辑及切换设计和调试后的数据。目录继承、原生继承、URL Query、字典、Body 表单和 Cookie 的相关回归通过。最新构建已重启并在实际默认项目中验证眼睛按钮。
