# 架构与扩展指南

本文面向维护者与后续 agent，解释代码为什么这样分层、数据如何流动，以及常见扩展该改哪里。写题请先看 [`question-format.md`](question-format.md)。

## 1. 目录总览

```text
exam-flashcards/
├─ data/courses/<course-id>/     # 题库：一门课一个子目录，其下 chapters/ 一章一个 JSON
├─ docs/                          # 写题规范、架构文档、截图
├─ scripts/                       # new-course / new-chapter 数据脚手架（纯 Node）
├─ src/
│  ├─ shared/contract.ts          # 前后端共享类型/常量（唯一契约）
│  ├─ server/
│  │  ├─ index.ts                 # 组合根：config → repository → service → app → listen → window
│  │  ├─ config.ts                # CLI/env/默认值解析；src 与 dist 下都能定位项目根
│  │  ├─ domain/                  # 纯领域层（无 fs / Express）
│  │  │  ├─ validation.ts         # Zod 校验：课程元数据 / 章节 / 题目规则 / 章内 id 唯一
│  │  │  ├─ chapter.ts            # Chapter 领域模型、chapter id 与文件名规则
│  │  │  ├─ course.ts             # Course 领域模型（meta + 有效章节）、course id 规则
│  │  │  ├─ dataIssue.ts          # 可定位的错误/警告结构（文件、章、题号、题目 id）
│  │  │  └─ errors.ts             # AppError / CourseNotFoundError / ChapterNotFoundError
│  │  ├─ application/             # 用例层
│  │  │  ├─ courseRepository.ts   # 仓储端口（listCourses / getCourse / getChapter）
│  │  │  └─ courseService.ts      # 列表摘要、章节排序、单章/聚合题目 DTO
│  │  ├─ infrastructure/          # 适配器层
│  │  │  ├─ fileCourseRepository.ts  # JSON 文件仓储：每次重扫、坏章隔离、旧格式提示、防穿越
│  │  │  ├─ appWindow.ts             # Edge/Chrome --app 启动器（可注入测试）
│  │  │  └─ logger.ts
│  │  ├─ http/                    # 交付层
│  │  │  ├─ app.ts                # 路由、API 404 JSON、错误中间件挂载
│  │  │  ├─ middleware.ts         # asyncHandler、错误响应
│  │  │  └─ staticAssets.ts       # dist/web 静态服务 + SPA fallback + 缺失产物提示页
│  │  └─ cli/validateData.ts      # 面向写题 agent 的题库校验 CLI
│  └─ web/
│     ├─ api/client.ts            # typed fetch、错误归一化、响应守卫
│     ├─ model/                   # 纯函数：选择/判分/键盘/storage/错题本(mistakes)/ReviewItem
│     ├─ hooks/                   # useCourses / useQuestionBank / useMistakeNotebook / useMistakeBank / 快捷键
│     ├─ components/              # 侧栏（含错题本入口）、闪卡、选项、解答面板、导航、状态页
│     └─ styles/global.css        # 设计变量 + 分层样式
├─ tests/server/                  # 后端 Vitest（临时目录夹具，不依赖真实 data/）
├─ index.html                     # Vite 入口
├─ vite.config.ts / vitest.config.ts / tsconfig.json
└─ package.json
```

## 2. 请求数据流

```text
浏览器
  useCourses()  ──fetch──►  GET /api/courses
  useQuestionBank(选择) ──►  GET /api/courses/:id/questions         (全部章节)
                         或  GET /api/courses/:id/chapters/:cid/questions (单章)
  useMistakeNotebook()        localStorage 错题引用（不经过后端）
  useMistakeBank(错题条目) ─►  GET .../chapters/:cid/questions      (按章节解析错题)
                                │
                                ▼
                          http/app.ts  (Express Router)
                                │ CourseService.listCourses()
                                │ CourseService.getCourseQuestions / getChapterQuestions
                                ▼
                     FileCourseRepository
                                │ readdir(data/courses)
                                │ 每门课：course.json + chapters/*.json（一章一文件）
                                ▼
                     validateChapterData() × N  (纯函数，Zod + 题型规则)
                                │
                     ┌──────────┴─────────────┐
                     ▼                        ▼
              有效章节 → Course         DataIssue → DataWarning
                     │                  （带 chapterId，跳过该章）
                     ▼
            { courses: CourseSummary[] (含 chapters), warnings }
```

单章详情：`getChapter(courseId, chapterId)` 每次重新读取课程目录，课程/章节 id 先过正则与路径约束，再交给校验器；坏章不会连累同课程其它章。

全部章节接口的每道题会被 `CourseService` 附加 `chapterId/chapterTitle`，前端据此生成错题本需要的稳定引用（`courseId + chapterId + questionId`）；单章接口保持纯 Question。

## 3. 关键设计决策

### 3.1 契约单一来源

`src/shared/contract.ts` 同时被三端引用：

- 后端 `CourseService` 用它构造 DTO；
- 前端 `api/client.ts` 用它守卫/标注响应类型；
- 测试用它构造夹具。

因此改字段时只需改这一处（再加校验逻辑），不存在两份协议漂移。shared 模块保持零 Node/DOM 依赖。

### 3.2 domain 不碰 fs，infrastructure 不碰业务规则

- `domain/validation.ts` 只接受 `unknown` JSON，分别校验 `course.json` 与 `chapters/*.json`，返回领域模型或 `DataIssue[]`，可在无文件系统环境下单测；
- `FileCourseRepository` 只负责读目录/JSON、按章节隔离错误、拼装章节输入，不判断“多选题几个答案算合法”；
- 想换存储（SQLite、Git 仓库、远端 API）时实现 `CourseRepository` 端口即可，domain 与 service 无需改动。

### 3.3 容错与可定位错误

读取阶段把问题收集为 `DataIssue { file?, questionIndex?, questionId?, message }`：

- **章节级隔离**：坏章节转为带 `chapterId` 的 `DataWarning` 并跳过，同课程其他章照常可用；
- 课程元数据无效或一门课没有任何有效章节时，整门课不展示（仍产生警告，便于定位）；
- `validate:data` CLI 逐条打印章节文件、章节 id、题号、题目 id，退出码 0/1 便于 agent 自动化；
- 只有“整个题库目录读不了”这类基础设施故障才会影响全局。

### 3.4 热更新而非缓存

题库规模小，本地复习时经常在浏览器打开的情况下补题，因此每次请求重扫目录，换取“改完刷新即生效”。若未来题目上千，可在 `FileCourseRepository` 内按目录 `mtime` 做缓存，HTTP 层无感。

### 3.5 窗口启动

`appWindow.ts` 优先 `open -na "Microsoft Edge" --args --app=<url>`（Chrome 同理），用浏览器内置 app 模式得到近似桌面窗口，同时避免 Electron 的体积与打包成本。启动器把平台、应用探测、进程启动都做成可注入依赖，因而测试不需要真的弹窗。找不到 Chromium 系浏览器则回退 `open <url>` / 默认浏览器。

### 3.6 前端状态划分

- **服务端状态**：`useCourses` 拉课程树，`useQuestionBank(selection)` 根据 `{courseId, chapterId}` 请求单章或全部章节聚合接口，AbortController 防止切换竞态；
- **错题本状态**：`useMistakeNotebook` 读写 localStorage 并维护实时数量；`useMistakeBank` 把错题引用按章节分组解析为统一 `ReviewItem`，失效引用安全跳过；
- **纯逻辑**：`model/quiz.ts`（选项语义/判分/格式化）、`model/selection.ts`（选择回退与有效化）、`model/keyboard.ts`、`model/mistakes.ts`（收集/去重/移除/解析）全部纯函数并有单测；
- **UI 状态**：`App.tsx` 持有当前视图（题库/错题本）、课程选择、展开的课程集合、题号、已选 key、是否揭晓；切视图/课程/章节/题时统一重置；
- **持久化**：最后课程选择 `{courseId, chapterId}` 与错题本条目分别写 localStorage，读写均有容错；错题本不经过后端。

### 3.7 错题本

错题本是一个**前端本地状态**，不新增数据库/接口：

- 引用身份：`{courseId, chapterId, questionId}`，以 `courseId::chapterId::questionId` 去重；localStorage key 为 `exam-flashcards:mistakes:v1`，条目带 `addedAt/lastWrongAt` 时间戳。
- 规则集中在 `model/mistakes.ts` 的纯函数：答错 upsert（已存在则只刷新 lastWrongAt）、答对 remove、未作答不变；界面层没有手动删除入口。
- 展示时由 `useMistakeBank` 按 course+chapter 分组调用现有章节接口取回题目，并按条目顺序组装；题库已删除的引用先安全跳过，**成功解析后自动从 localStorage 清理**（网络失败不清理），加载失败可重试。
- “全部章节”聚合接口给每题附加 `chapterId/chapterTitle`，因此聚合视图答错也能得到准确的错题引用。
- 错题本视图使用会话快照：答对后立即写 localStorage/更新侧栏数量，但当前卡片保留解析；导航/重新进入时按已移除引用过滤，最后一张答对后导航会进入空状态。
- 错题本为空、存储损坏、引用全部失效都有独立空/错误状态。

## 4. 扩展怎么做

### 4.1 新增课程 / 章节 / 题目（无需改代码）

```bash
npm run new:course -- <slug> "<title>"                    # 课程目录 + 空 chapters/
npm run new:chapter -- <slug> 01-overview "第 1 章 概述"   # 一个章节文件
# 编辑 data/courses/<slug>/chapters/01-overview.json
npm run validate:data
```

一门课一个子目录，课程目录名必须等于 `course.json.id`；`chapters/<chapter-id>.json` 内 `id` 必须等于文件名。章节可随材料到手随时追加，坏章只会被跳过并产生 warning。详细字段与示例见 [`question-format.md`](question-format.md)。

### 4.2 新增题型（需要改三处）

假设加入 ``type: "fill"``（填空）：

1. `src/shared/contract.ts`：扩展 `QUESTION_TYPES`、`QUESTION_TYPE_LABELS`，必要时扩展 `Question`（如 `answer: string[]` 复用或新增字段）；
2. `src/server/domain/validation.ts`：在 `validateQuestionRules` 增加该题型的选项/答案约束，Zod 层调整可空字段；
3. `src/web`：在题型的展示与交互分支增加组件/逻辑（当前 `QuizHead`、`OptionList`、`quiz.ts` 按 type 分支；建议把新增题型的选择语义收敛进 `model/quiz.ts` 并补单测）。
4. 补后端校验测试 + 前端纯逻辑测试，跑 `npm test`、`npm run validate:data`。

数据文件本身不需要迁移，旧题型不受影响。

### 4.3 换存储（SQLite / 远端题库）

实现 `src/server/application/courseRepository.ts` 的 `CourseRepository` 接口：

```ts
interface CourseRepository {
  listCourses(): Promise<{ courses: Course[]; warnings: DataWarning[] }>;
  getCourse(courseId: string): Promise<Course>;
  getChapter(courseId: string, chapterId: string): Promise<ChapterResult>;
}
```

在 `src/server/index.ts` 组合根替换 `new FileCourseRepository(...)` 即可。domain、service、http 层均不变。

### 4.4 增加课程元数据字段

例如 `semester`：

1. `src/shared/contract.ts` 的 `CourseMeta` 加字段；
2. `src/server/domain/validation.ts` 的 `courseMetaSchema` 加对应 Zod 校验（`.strict()` 要求同步添加，否则数据会报多余字段）；
3. 前端 `CourseSidebar` 等组件展示；
4. 更新 `docs/question-format.md` 与示例数据。

### 4.5 改视觉

设计 token 集中在 `src/web/styles/global.css` 顶部的 CSS 变量（纸底、墨色、深绿强调、边框、字号、圆角等），优先改变量而不是散落写死颜色。组件样式按 block 分段组织，无 CSS-in-JS/组件库依赖。

## 5. 质量门禁

| 命令 | 作用 |
| --- | --- |
| `npm run typecheck` | 全项目 strict TS 检查（前后端 + 测试） |
| `npm test` | 后端 126 + 前端 69 个纯逻辑/HTTP/仓储测试 |
| `npm run validate:data` | 对真实题库做领域规则校验 |
| `npm run build` | 前端产物与后端单文件 bundle（esbuild，deps external） |

改动建议顺序：先补/改测试 → 再改实现 → 跑三条门禁 → 启动 `npm start` 看真实窗口。

## 6. 已知取舍

- 无鉴权、仅本机监听，定位是个人复习工具；
- 前端为 CSR 单页，题库小，未做分页/虚拟列表；
- 纯文本题目，未接 Markdown/LaTeX/图片渲染（后续可作为独立 renderer 注入，不影响数据契约）；
- 答案随题目一起下发到浏览器（本地应用无防作弊需求），前端仅在“查看解答”后展示；
- 仓库不附带题库数据；运行时 `data/courses/` 由 `.gitignore` 排除，个人题库不会随代码提交；
- 题库加载为全量重扫，未做缓存与索引；
- 旧版单文件 `questions.json` / `questions/` 已废弃，不做向后兼容加载（仅给迁移 warning）；
- 章节文件粒度为「一章一个 JSON」：超长章节可自行再拆文件或引入分页，但当前模型未支持章内分页；
- 错题本只存浏览器 localStorage，不跨设备同步、不进入题库数据；清除站点数据会丢失；错题只能通过做对移除（设计如此，无手动删除）；
- 错题本数量是本地引用条数；题库删题/改章节产生的失效引用只在打开错题本并成功解析后自动清理（浏览题库时徽标可能暂时大于真实可复习数）。
