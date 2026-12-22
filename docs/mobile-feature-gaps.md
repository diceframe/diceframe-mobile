# 移动端功能差异清单

契约与文案镜像本轮同步至上游 main [`b877895f`](https://github.com/diceframe/diceframe/commit/b877895fc7fe3e859b230698474eb4e608661c1e)（v4.1.0 发布之后）；功能审计基线仍是 [`v3.4.0`](https://github.com/diceframe/diceframe/releases/tag/v3.4.0)（`7ee5c2fb`）与 v3.3.3（`a2e7e2f6` / `d843f7a4`）。对齐到 v4.1.0 不等于把最低服务器版本抬上去，底线取 3.3.3，理由见下面的发版段。翻译 key 是否引用只能作为查找线索，不代表功能覆盖率。

## 本轮跟进（上游 main b877895f，825 个提交）

- 契约镜像：`types.ts` 整文件重拷 + 还原扩展段（镜像段 +566 行，新增字段全部可选）。上游这批以 D&D 2024 专业战斗（地形、墙体、范围瞄准、同调/实例物品、命中触发窗、施法预览）、旅途（`TravelOptions` / `TravelDestination` 预估）、开放场景卡（`RulesetGameplayScene`）、KP 裁决协商（`/kp-negotiate`）与插件主题 v3 为主；移动端可视化范围外的部分只同步类型，不建界面。镜像段删除/收窄 7 行（`RulesetCombatSpell.trigger_target_id` 撤销、`RulesetCapabilityPayload.kind` 加 `item`/`weapon`、`options` 联合类型变宽），移动端未读这些成员，typecheck 无行为变化。
- 文案镜像：重拷至同一提交（zh/en 各 +212 key，镜像总 3764 key）。ja/de 上游漏译数从 633 升到 711——上游这批新增 212 个 key 里日德只跟了约 134 个，同步脚本按约定以英文值补齐（运行时本就回退英文），不能为上游漏译放宽四语 key 一致用例。
- 角色面板物品行接上稀有度与同调状态（上游 `CharacterPanel.vue` 的 `itemRarity` / `attunementState`）：稀有度取镜像 `rarity*`，同调取卡面 `attunement.refs` / `pending`。同调记录写的是实例 id（`item:staff_of_healing@inst-1`），物品行只有基础 ref，因此按 `@` 前的基础部分比对——按整串比会把已同调的实例物品标成「待同调」。同调要求原文（`attunement_requirement_text`）在 Web 是悬停提示，移动端没有悬停，进展开详情。
- 角色名册接上 `card_preview`（上游 `project_card_preview`）：等级徽章、身份副标题、属性/AC 高亮与一句话简介都由服务端算好，移动端只做脏数据兜底；旧服务器与本机卡没有投影时退回卡面 `level` / 出身职业 / 背景。等级同上游 `MAX_DISPLAY_LEVEL` 口径，只认 1–100 的整数。
- 对局首页接上 `party_preview` / `last_recap`：队伍头像组（最多 4 + 「+N」，整组一个无障碍节点）与最近一句公开回顾（无回顾才退回 `scene`，两者不拼接，48 字符上限按码点截断并收在词边界）。网格卡只放头像、长文只给顶部大卡——避免同一段回顾重复两遍，也不把 3 列卡压成两行。
- KP 裁决协商（`/kp-negotiate` + `/kp-negotiate/adopt`）：KP 面板扩成「询问信息 / 裁决申诉」两模式，申诉侧有类型 chips、玩家/KP 气泡与立场徽章、申诉配额、可采纳裁决卡（采纳后写入下一轮并公开到桌边频道）、重置与轮次提示。契约解析放 `src/lib/kp-negotiation.ts`（可纯函数单测），传输层 `src/api/kp-negotiation.ts` 只做长度校验与 `INVALID_RESPONSE`；服务端限位（每轮申诉 2 次、每次 3 回合、每轮每席采纳 2 次）只用来关掉注定 400 的入口，真正的拒绝仍由服务端 400 兼底，对应四个小写错误码经 `DF_ERROR_KEYS` 给了明确文案。申诉配额与「本轮已采纳」按回合记账，`refresh` 发现 `detail.round_number` 变化时归零（对话保留，已谈好的备忘在下一轮采纳仍合法）；否则上一轮用尽的配额会把新一轮入口锁死。
- 顺带修掉一个旧 bug：`kpQuestionAction`、`kpQuestionTitle`、`tableTalkGm` 等镜像文案带 `{{gm}}` 插值，移动端调用时没传，界面直接显示字面 `{{gm}}`；现在统一由 `detail.gm_title` 注入（CoC 显示「KP」），缺省回退 `GM`。
- 未跟进（按范围或成本）：旅途与场景卡（需要地图界面与 GM 侧操作）、角色扮演档案编辑（`roleplay_profile` 编辑器）、场外行动坞与物品施法（`field_actions` / `RulesetActivatableItem.spells`）、战役规则选项（`rules_options`）、插件主题 v3（完整样式表/布局/文案覆盖）、本机 TTS 运行时安装、荣誉墙自助领取活动、地图分带与路线分组、角色卡资料册提案对比、V3 应用（`frontend-v3`）本身；镜像源仍取 `frontend-v2`，与 AGENTS 一致。
- 契约层已就位、可直接接的下一批：`roleplay_profile` 的编辑与展示（`CharacterCardEditor` 目前只编辑名称/头像/身份/技能/背景/金钱）。

## 本轮对齐（上游 v3.4.0 及 main 65e8a027）

- 契约与文案镜像：`types.ts` 整文件重拷（+182 行，全为上游新增可选字段），四语文案重拷（各 +342 key）。同步脚本改为拍平**任意**顶层嵌套对象：上游新增 `verdict` 块后，只拍平 `apiErrors` 会把对象原样写进字典，ja/de 还会补成 `[object Object]`；同时容忍错误码目录分批合入造成的 4/6 空格混排，块内再嵌套则直接报错。
- 检定等级改走 code（上游 #882）：新增 `src/lib/check-verdict.ts`（code 集 + 与上游 `compat/verdict_labels.py` 同表的精确历史标签）。`checkStatusOf` 与检定卡的骰面/对抗等级一律读 `verdict_code`；旧服务端（< 3.4.0）没有 code 时按精确标签回推，回推不出才看骰面标记与字样。此前是从 `verdict` 文本里凑「成功」二字，而 #882 后 `verdict` 是按**对局语言**渲染的显示文本——ja/de 对局会把成功判成失败，配色、震动、骰灵反应全跟着错；`achieved_verdict` / `opposed.opponent_verdict` 也已改成 code，原来只认中文字面量，会直接把 `hard_success` 显示给玩家。运气待决卡改读 `original_verdict_code`（服务端已写、上游未类型化，放在扩展段）。检定卡结果行显示细分等级（对齐上游 `checkVerdictLabel`），徽标仍是四态，配色与震动只跟结论。
- 错误码目录（上游 #984 / #962）：`stale_run` / `rewrite_in_progress` / `save_failed` / `game_room_full` / `route_*` 这批上游已给文案，本端经 `apiErrors.<code>` 直接生效（`rewrite_in_progress` 的 409 在上游 #896 前从未触发，这条路径待实机验证）。内容同步的 `PLAN_STALE` / `DECISION_*` / `SOURCE_NOT_THIS_DEVICE` 等 14 个码上游也收了，但文案写的是 Web 导入语境（「重新预览」「使用更小的源文件」）；本端这些码出现在本机推送与设备配对流程，处置动作不同（分批推送 / 改选处理方式 / 重新扫码或吊销旧设备），术语还要跟决策按钮一致，所以保留 df key 并在 `api/content.ts` 注明边界（`contentErrorMessage` 先查本表，不会被上游同名 key 抢走）。
- 检定等级文案：改用镜像 `verdict.<code>`，删掉 5 个重复的 df 等级 key。上游随后在 diceframe#1012 补齐 ja/de/ru 译文，本端重跑同步脚本即换上母语标签（英文补齐 640→633），检定卡不再出现「日文句子嵌英文结论词」。
- 荣誉殿堂（只读）：新增「我的」→ 荣誉殿堂页，展示本机铭牌（`GET /honors`，房主身份 403 时收起该卡而不报错）与社区荣誉墙（`GET /honors/wall`，服务端分页 + 离线副标题）。点亮 / 换主打 / 移除这三项管理动作（`/honors/activate`、`/honors/featured`、`DELETE /honors`）留在 Web 设置页。徽章美术先用外形图标 + 主题令牌，不搬上游 557 行 SVG 调色板。
- SSE `tactical_scene_updated` 改为 `ignore`：上游 Web 视其为「不携带 useGame 数据」，本端此前按未知事件全量刷新，GM 在 Web 编辑棋盘会给手机侧带来刷新风暴。
- 未跟进（服务端行为或本就在范围外）：D&D 2024 武器精通与职业子职、野性形态、术士超魔与祈唤、怪物目录、叙事质量闸门、对话长度封顶、角色卡资料修复、本地向量模型运行时、战术场景编辑器、创作者工坊、荣誉殿堂、更新器与管理页。货币按对局锁定（#837）只改服务端取值来源，Web 与本端仍从 `rule_meta.currency_system` 取，读法不变。

## 跟进（上游 main 1ff60f2d）

- 四语文案镜像重拷至上游 main（zh/en 各 +96 行、ja/de 各 +110 行）。ja/de 的英文补齐数从 640 降到 633，正好少 7 个 —— 就是 `verdict` 的 7 个 key 换上了真译文（`messages.test.ts` 的四语 key 一致用例由补齐机制保证，不能用来证明上游翻译齐了）。
- 等级标签在 ja/de 界面恢复母语：`verdict.hard_success` 显示「困難成功」/「Schwerer Erfolg」，测试断言同步改回，并补了 de 的两条（原先只验了 ja）。
- `types.ts` 镜像已重拷至上游 main（整文件重拷 + 还原扩展段，镜像段与上游逐字一致）：新增 `gm_title`（5 个接口）、战斗目标 `zones`、`TtsVoiceArchetype` 与 `TtsVoiceCatalog.archetypes`，均为上游可选字段，本端无行为改动。
- `local-kokoro`（上游 v3.4.0 新增的服务端朗读引擎）：此前 `serverTtsAvailable` 只认 edge-tts / openai-compatible / gpt-sovits，服务端选了本机 Kokoro 时本端会把它当成「未配置」，`ttsEnabled` 为 false，服务器朗读入口直接消失。现在它与 Edge 归为同一类——不依赖服务商引用（上游 `config_with_resolved_api_refs` 只在引用缺失时降级 openai-compatible / gpt-sovits，仍不动 local-kokoro；管理页选它时会清空 `tts_provider_ref`）。公开 `/api/config` 不暴露本地模型的下载状态，所以模型没装好时仍会在合成请求处报错，本端不假装能提前知道。

## 发版：0.7.0 正式版

- **最低服务器版本 2.6.1 → 3.3.3**（`src/lib/version-compat.ts`）：本端硬依赖的契约——席位控制、货币 V2、结团流程（`run_lifecycle`）、待报价（`pending_purchase_quotes`）、扫码登录配对端点与房间密码加固（上游 92f91d6e）——已逐条核对均在 v3.3.3 内（`git grep` + `merge-base --is-ancestor`），低于它的服务器在连接入口阻断。README、AGENTS 与本文件同步。
- **不抬到 3.4.0（试过，又改回来）**：3.4.0 唯一的新增硬字段是 ADR-0015 的 `verdict_code`，但它不是硬依赖——v3.3.3 的 API 透传引擎原始等级标签（`game_queries.py` 直传 `result.get("verdict")`），本端按与上游 `src/compat/verdict_labels.py` 同表的精确标签回推，中/英/日/德全覆盖，等级细分不丢。而就算抬到 3.4.0 也删不掉这张表（旧存档与只回显标签的自定义运行时在 3.4.0 服务端上仍不带 code，上游自己也是“没有生产者写裸标签前不删”），纯粹把一批能正常玩的服务器挡在门外。
- **其余「旧服务端」注释点不按版本删**：它们属能力存在性降级（404 / 缺字段 → 隐藏或退化），如内容同步 `/list`、check-modes 端点、quick-actions 缺字段、冒险 v2 投影。`/adventures`、`/worlds/clone-from-template`、`/worlds/{id}/gm-style` 这三个端点上游早已实现（本轮核对：`routes/adventures.py` 自 `cdbc9e585`、clone-from-template 自 `d8113a8ba`），此前的「预设端点」注释已改正；降级分支保留为能力判断，不按版本删。

## 上轮补齐（上游 v3.3.3）

- 从正式版重拷 `types.ts` 与四语镜像，保留移动端扩展段。API 默认带当前界面语言 `Accept-Language`，不覆盖调用方显式指定的语言。
- 孤注一掷：服务端超时或 GM 强制推进后，检定卡解释为何沿用原结果。仍有运气／孤注一掷待决项时，GM 走有确认的「按失败继续」，不从普通推进跳过选择。
- 邀请席位：保留移动端已有的房主／玩家凭证隔离。回归同机以邀请席位加入、轮换后只清席位凭证，以及房主全局访问不受影响。不移植 Web 的房主身份回退。
- Quick Tunnel：上游 Web 对 `.trycloudflare.com` 用 2 秒轮询；移动端仍走现有 SSE 与轮询降级。是否需要隧道专用快轮询，待实机验证。最低服务器版本未上调。
- 待报价（上游 #777）：时间线显示 `pending_purchase_quotes`，GM 可开单、玩家可给自己出价。报价表单沿用投影里的付款角色、物品和数量，输入整单总价。提交只创建支付提案，仍由付款角色另行确认；本轮不重复提示已开单的同一笔。
- CoC 7e 检定（上游 #692）：实时、历史和运气待决卡共用难度与对抗明细。卡面区分服务端要求的阈值、骰面等级和最终结论；对抗按回包显示对手的出目、技能及胜负／平局。点击揭示模式下，待决运气卡也先遮住结果。
- CoC 7e 建卡：角色卡库、开局快速建卡、玩家加入共用规则下发的属性范围、总预算和技能基础值。标准规则的技能点为 EDU×4 + INT×2（一个合计池），只计高于基础值的部分；闪避和母语的基础值随属性变化。完整卡在开局／入场前预检，不强制升级轻量加入或旧式部分卡，也不拿开卡上限覆盖已有成长卡。装备、派生资源和最终准入仍由服务器处理；入场流程待实机验收。
- 玩家侧结团：GM 提交结算后，当前席位可在游玩页查看公开尾声和全程团录，导出团录与自己的结算角色 JSON。两类导出均走 `/run-story/export` 的只读请求，不发放成长或奖励，也不自动写入角色库。准备中仍按既有只读提示处理，GM 结团操作留在 Web。

## 此前补齐（上游 a2e7e2f6 及之后已合入项）

- 镜像同步：`types.ts`（`run_lifecycle` / `gm_workspace_revision` / `rest_activity`、战斗目标 `is_dead` / `side`、法术目标约束）与四语文案；上游这轮只更新了中英，日德缺的 key 按约定以英文补齐。
- 结团只读：GM 准备结团时对局 state 仍是行动阶段，但服务端已拒收全部写请求（409 `RUN_READ_ONLY` / `RUN_ENDED`）；移动端按 `run_lifecycle.status` 锁住行动与语音输入，状态显示「准备中」，并给出明确提示，不再落到「刷新后重试」。SSE 新事件 `run_story_changed` 按刷新处理（原有兜底已覆盖）。
- 错误码文案：`RUN_READ_ONLY` / `RUN_ENDED` / `ADVENTURE_ENDED` 在上游 apiErrors 里没有文案，移动端补了自有映射。
- 行动恢复：新增 `CHECK_MODEL_NOT_CONFIGURED`（502，独立检定模型未配置，行动已保留）与 `ROUND_ROLLBACK_FAILED`（500），先刷新并提示具体原因。
- DF Agent 可续跑审批（上游 #564）：批量计划（资料册可见性）执行到一半失败、取消或遇到服务重启时，保留服务端回包里的 `pending`，显示逐项执行报告，「确认并继续剩余目标」走 `POST /assistant/agent/resume`；可续跑审批不按原时限判过期。
- 冒险面板（移动端 #19）：已接节点完成、多选一路线确认与提议、AI 完成建议和结局提示；不再是移动端游玩冒险包的阻断项。
- GM 席位（移动端 #25 / #26）：建局不再留下等待认领的 GM 席位，旧存档的 GM 可以「由我操作」收回。

## 更早补齐（上游 ec3964ab）

- 镜像同步：`types.ts` 与四语文案；上游为大写错误码单独提供了文案（如 `PLAYER_ACCESS_CLOSED`）。
- CoC 孤注一掷：检定卡内申请 / 告知风险 / 拒绝 / 确认重掷 / 接受失败，待决项阻断行动输入。
- 剧情「角色对话」模式：`LogEntry.story` 旁白卡 + 说话人台词气泡（逐条朗读），SSE `story_update` 流式快照。
- 本局偏好（GM）：孤注一掷开关、默认显示快捷建议、骰子揭示方式、剧情表现；玩家可按对局 + 角色独立隐藏建议。
- CoC 奖励/惩罚骰明细：共享个位、十位组合与采用项。
- 行动提交失败恢复：已回滚可改后重发；已入账/结果不确定先刷新核对，已入账的行动刷新后清空草稿。
- 行动技能：行动区「本次技能」选择，随行动提交 `selected_skill`。
- 检定模式：玩家申请优势/劣势（CoC 奖励/惩罚骰），GM 授予/拒绝/清除，自动来源预览。
- 剧情立绘管理（GM）：换说话人头像、合并重复临时人物。
- 点击揭示：`dice_reveal_mode = click` 时检定卡先遮住，GM 或行动者揭开，显示揭示人。
- DF Agent 房主助手：流式对话、内容草稿审阅、待确认操作、页面跳转、会话管理（语音入口未移植）。
- 骰灵形象与跑团反应：对局时间线左下角的玻璃 d20，按检定、剧情、成长、同桌事件换表情并弹气泡；设置里可按类别关闭。战斗类反应等专业战斗界面落地后接入。

## 后续功能

| 范围 | 待补能力 |
|---|---|
| 荣誉殿堂管理 | 点亮铭牌（领取码 `/honors/activate`）、设为主打（`/honors/featured`）、移除（`DELETE /honors`）与图鉴放大检视、纪念卡导出；展示侧已只读接入 |
| 战术场景 | `/tactical-scenes`、Foundry 场景导入与棋盘投影（`RulesetGridBoard` / `spatial_position`），属专业战斗界面范畴；SSE `tactical_scene_updated` 已按上游口径忽略 |
| CoC 7e 技能成长 | 对局内编辑已标记技能时须保留技能身份（上游 #722）；与卡库建卡分开验收 |
| GM 侧结团 | 准备/冻结、手写或 AI 起草尾声与团录、提交、取消、带角色进新局（`/run-story/prepare\|materials\|commit\|cancel\|generate/finale\|carry`）；剧情计划编辑表单重，建议留在 Web |
| 场景过渡叙事 | `LogEntry.state_changes`（GAL 场景推进写入）移动端不渲染 |
| AI 席位 | GM 为 AI 托管席位选服务商 / 模型 / 风格、失败重试（`/ai-seats`）；涉及服务商选择，纳入前需产品确认 |
| 队伍休息与资源恢复 | 规则支持休息中心时的全队长/短休入口与进度；CoC（`freeform_coc`）的过夜休息 / 治疗申请、GM 批准与发放（`/games/{key}/recovery*`）、所有人可见的 `rest_activity` 休息通知；D&D 短休预算与仪式（上游 `RestShortRecovery` / `RitualOption`）同样挂这里 |
| DF Agent | 授权模式（建议 / 自动处理日常 / 接管本次任务，`/assistant/agent/authorization`）、任务进度与预算用完后「继续任务」（SSE `authorization` / `task`）、停止时调 `/assistant/agent/cancel`、能力目录（`/assistant/agent/capabilities`）、语音对话（`/assistant/speech`、`/assistant/transcription`） |
| 对局触控 | 快捷建议与显隐开关提到 44px（上游 #631）；当前约 30px |
| GAL 建局 | `play_mode: 'gal'`（强制单人 + `gal_narrative`，不带冒险包）及 `GAL_REQUIRES_SOLO` / `GAL_REQUIRES_NARRATIVE_RULE` 文案；上游 Web 也只是实验开关，好感度没有对外投影 |
| 战斗掷骰证据 | 战斗事件的 `rolls` / `advantage_mode` / `advantage_sources` 展示；移动端尚无专业战斗界面可挂载，随下方「专业规则战斗」一起做 |
| 俄语界面 | 上游新增 ru；移动端仍是四语，加语言需补全 df 文案簇 |
| 专业规则战斗 | 先对服务端要求结构化行动的阶段给出不支持提示和 Web 指引，再接 `available-actions`、`intents`、`decisions`。不在手机端重算 D&D 2024 等规则 |
| 专业角色 | 规则建卡、跨规则转换复核、休息/生命骰、对局内升级资格和 XP 发放 |
| 专业战役 | 会前确认、教程、提案及队伍分支裁决 |
| 角色卡库 | DiceFrame/酒馆卡文件导入、选卡导出 |
| 规则库 | 实际规则内容编辑，当前只支持复制/删除 |
| 世界书 | 高级触发与注入配置、角色视角预览、批量生成与 JSON 导入/导出 |
| Hub 偏好 | 匿名统计开关/清除 Hub 身份，是否纳入手机管理范围需产品取舍 |

邀请链接与扫码载荷格式未变（`#/join?game=&share=1`、`diceframe://pair`）。上游当前下发的 `min_client_version` 是 `0.7.0`（`src/version.py`），与本端 `app.json` 的 `version` 相等，不触发「App 过旧」；本轮镜像全是新增可选字段，没有删除或改写旧契约，所以 `APP_MIN_SERVER_VERSION` 仍停在 3.3.3。上轮列为「尚未纳入正式版基线」的购买结算与助手规则上下文（#837 / #834）已随 v3.4.0 发布。

运行中的 Web 曾出现本地上游源码未找到的“剧情奖励发放”设置；接入前先核实实际部署版本及契约。AI 服务商设置、P2P 仍在仓库范围之外。
