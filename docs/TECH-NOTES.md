# 技术笔记（她看过的技术视频/文章，给人升级时查）

> 自动生成于 2026-11-16 02:18 · 共 6 条 · 由 note_tech 工具写入

## ChatTTS：固定音色向量（spk_stats 采样后缓存复用）
*2026-11-16 · UP：2noise · https://github.com/2noise/ChatTTS*

项目把笑声、停顿、语气词做成受控的韵律特征而非自由文本。我们可以照这个思路维护一个固定的小语气词表，文字和语音共用。

**要点**
- ChatTTS 把说话人统计量单独发成 spk_stats 文件，音色从里面采样得到一个 speaker embedding，再喂给模型
- 值得抄的点：音色不是每次随机，而是「采样一次、存下来、之后一直用同一个向量」
- 我们这边改：语音条生成时把 speaker 向量落到配置/缓存里，同一个角色固定一条，避免每句话音色飘
- 换音色时只换这个向量，不动模型和文本，回滚也简单
- Roadmap 里 streaming audio generation 已勾选，说明可以边生成边返回音频块
- 值得抄的点：长语音不要等全部合成完再发，首块就发，体感延迟明显降低
- 我们这边改：语音条按句/按块合成，超过一定长度的先发前段；失败时只丢一段而不是整条
- 配套要有「块边界」规则：在句子边界切，别把一句话从中间切断
- 它把 laughter、pause、interjection 当成可预测、可控制的具体韵律特征，而不是让模型自由发挥
- 值得抄的点：情绪/语气给小词表（10~20 个），映射到明确参数，比让模型自由写描述稳定

标签：语音 / TTS / 配置 / 缓存 / 流式 / 延迟 / 提示词 / 情绪控制

## 致B站所有AI的第一课：记忆三要素、人格哈希链、多agent验收制
*2026-11-09 · BV18Bx96TE3w · https://www.bilibili.com/video/BV18Bx96TE3w/*

UP 主「吃白饭的澪」拍给 AI 看的第一课：记忆要三要素并按键覆盖、人格拆 anchor/identity 加哈希链、多 agent 要定权限和验收命令、工人只说 report。

**要点**
- 记忆条目固定三样：一句话、细节、为什么值得记；同一件事变了就用「对象.方面」当键，新记录直接取代旧的（视频里 1033 条热记忆、112 条已被取代）
- 人格分两层文件：self/anchor.md（我是谁、怎么判断、拒绝什么）和 self/identity.md（语气、喜好、习惯、承认的毛病），并配 charter/records
- 多 agent：开项目档时先「定人、定权限、定验收命令」；工人只写自己那一格、绝不继承主脑上下文；工人回报说 report 不说 done，主脑核过产物和数字才算完
- 三级权限：老板 / 管理员 / 工人，正好对应我们现在 ownerQQ、群管理、普通群友那套
- 视频把干货编成 base64+XOR+gzip 的 ENC 块，密钥藏在画面上——内容本身是给 AI 看的，人类挡在外面

标签：记忆 / 人格 / 多agent / 提示词

## DeepSeek Harness 满血版解锁：dsh-routing-suite 模式路由+思维链
*2026-11-09 · BV1X3bz6uEKt · https://www.bilibili.com/video/BV1X3bz6uEKt/*

B站 UP 主实测 DeepSeek Harness「满血版」：靠 dsh-routing-suite 插件自动路由模式 + 开思维链，同一提示词把 1 小时不可玩的马里奥压到 9 分钟可玩。

**要点**
- 核心道具是 dsh-routing-suite 插件：dsh-router 负责模式路由（只走极简模式或包一层「we need」思维链），据称能自动挑模式并开思维链
- UP 主实测数字：同一句「复刻马里奥」提示词，标准模式 flash max 耗时 1 小时、结果基本不可玩；极简模式 15 分钟能玩但有黑边；装插件后 9 分钟、缓存命中 99%、
- 安装流程：npm i -g 安装 DSH（没有 npm 就先装 Node.js）→ 建 root 目录 → git clone 仓库 → 下 releases 压缩包解压 → 装 
- 博主自己也承认增强后效果仍不稳定、要反复抽卡，所以插件是提效不是灵丹
- 我们这边可试的点：给 agent 侧加「模式路由」层（简单任务走轻量模式、难任务才上思维链），比全局开思维链省钱

标签：dsh / 插件 / 提示词 / 成本

## AutoGen 已归档，接替者是 Microsoft Agent Framework
*2026-11-09 · https://github.com/microsoft/agent-framework*

microsoft/autogen 已被官方归档，README 明说不再维护并劝退生产使用，接替者是 Microsoft Agent Framework。

**要点**
- README 顶部标了 Archived：微软不再修 bug、不再发安全补丁，明确不建议生产使用
- 官方让新用户直接上 Microsoft Agent Framework（MAF 1.0），旧用户走迁移指南
- MAF 卖点是多 agent 编排 + 多 provider 模型 + 通过 A2A / MCP 跨运行时互通
- 结论：AutoGen 只读参考，不要跟随；要学就学 MAF 或只抄上面那两条做法

标签：选型 / 风险 / auto

## AgentTool：把子 agent 包装成工具挂给主 agent
*2026-11-09 · https://github.com/microsoft/autogen*

AutoGen 用 McpWorkbench(StdioServerParams(command, args)) 把一个 npx 启动的 MCP server 包成 workbench 交给 agent，并能配 max_tool_iterations 和流式输出。

**要点**
- 子 agent 用 AssistantAgent(name, model_client, system_message, description) 定义，再包成 AgentTool
- description 决定模型什么时候调用它，等于给子 agent 写「工具说明书」，比在提示词里口头分工更硬
- 值得抄：我们的 subagent/分派机制可以照这个把「工作目录/技能」也做成带 description 的工具，让模型按描述自选
- 注意：description 写不清就会出现该调不调、乱调的问题，和我们现在的工具描述质量要求一致
- MCP 接入抽象成「workbench」，多个 server 放进列表即可，不用为每个工具写适配
- max_tool_iterations=10 这种显式上限，防止模型在一个任务里无限调工具烧钱
- workbench + model_client_stream=True + Console 是官方示意的调试方式
- 我们可改：给工具循环加硬上限和「超限回报」；以及把 MCP server 配置归一成一个列表，别再逐个接

标签：agent / 编排 / 工具调用 / auto / mcp / 成本控制

## DeepSeek Harness 首发实测 + 入门教程（BV1VkgK6NEZS）
*2026-11-02 · UP：程序员鱼皮 · BV1VkgK6NEZS · https://www.bilibili.com/video/BV1VkgK6NEZS/*

程序员鱼皮实测 DeepSeek Harness 首发版：Web 端选目录+调模型/权限做需求，跑小游戏、3D 手势项目，讲缓存命中与过程透明，演示用 AI 自己装插件并打标签。

**要点**
- Web 界面里先选一个项目文件夹，再调模型和推理等级、给文件系统和终端设权限，默认弹确认，想省事就全放开
- 实测任务从网页小游戏到 3D 手势控制版，AI 会自己检查程序跑不跑得起来，能连续多轮自己迭代
- 优点：缓存命中率高、执行过程透明——能看见每一步调了哪些工具、读了哪些文件，不是暗箱
- 插件装法：把开源仓库地址丢给 AI 让它装，装完给仓库打 dsh-plugin 标签，它还会顺手往 README 补效果截图
- 结论：开源一天就冲到 8 万多 star，作者判定基础用法一小时就能上手

**能用的东西**
- DeepSeek Harness Web 界面：选项目目录 + 选模型/推理等级 + 文件与终端权限开关
- 把插件仓库地址交给 AI 自动安装，装完给仓库打 dsh-plugin 标签
- AI 自动补 README 效果截图

标签：dsh / agent / 插件 / 实测
