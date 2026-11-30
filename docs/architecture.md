# 架构与扩展指南

本文面向维护者与后续 agent，解释代码为什么这样分层、数据如何流动，以及常见扩展该改哪里。写题请先看 [`question-format.md`](question-format.md)。

## 1. 目录总览

```text
exam-flashcards/
├─ data/courses/<course-id>/     # 题库：每门课一个子目录（运行时读取，不是代码）
├─ docs/                          # 写题规范、内容来源、本文件
├─ scripts/new-course.mjs         # 新课目录脚手架（纯 Node，无依赖）
├─ src/
│  ├─ shared/contract.ts          # 前后端共享类型/常量（唯一契约）
│  ├─ server/
│  │  ├─ index.ts                 # 组合根：config → repository → service → app → listen → window
│  │  ├─ config.ts                # CLI/env/默认值解析；src 与 dist 下都能定位项目根
│  │  ├─ domain/                  # 纯领域层（无 fs / Express）
│  │  │  ├─ validation.ts         # Zod schema + 题型规则 + 多文件合并 + 重复 id
│  │  │  ├─ course.ts             # Course 领域模型、course id 规则
│  │  │  ├─ dataIssue.ts          # 可定位的错误/警告结构（文件、题号、题目 id）
│  │  │  └─ errors.ts             # AppError / CourseNotFoundError
│  │  ├─ application/             # 用例层
│  │  │  ├─ courseRepository.ts   # 仓储端口（接口）
│  │  │  └─ courseService.ts      # listCourses / getCourseQuestions、DTO 映射、排序
│  │  ├─ infrastructure/          # 适配器层
│  │  │  ├─ fileCourseRepository.ts  # JSON 文件仓储：每次重扫、坏课隔离、防穿越
│  │  │  ├─ appWindow.ts             # Edge/Chrome --app 启动器（可注入测试）
│  │  │  └─ logger.ts
│  │  ├─ http/                    # 交付层
│  │  │  ├─ app.ts                # 路由、API 404 JSON、错误中间件挂载
│  │  │  ├─ middleware.ts         # asyncHandler、错误响应
│  │  │  └─ staticAssets.ts       # dist/web 静态服务 + SPA fallback + 缺失产物提示页
│  │  └─ cli/validateData.ts      # 面向写题 agent 的题库校验 CLI
│  └─ web/
│     ├─ api/client.ts            # typed fetch、错误归一化、响应守卫
│     ├─ model/                   # 纯函数：选择语义、判分、显示格式、键盘、storage
│     ├─ hooks/                   # useCourses / useCourseQuestions（AbortController）/ 快捷键
│     ├─ components/              # 侧栏、闪卡、选项、解答面板、导航、状态页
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
                                │
                                ▼
                          http/app.ts  (Express Router)
                                │ CourseService.listCourses()
                                ▼
                     FileCourseRepository.scan()
                                │ readdir(data/courses)
                                │ 每门课：course.json + questions.json|questions/*.json
                                ▼
                     validateCourseData()  (纯函数，Zod + 题型规则)
                                │
                     ┌──────────┴──────────┐
                     ▼                     ▼
              有效课程 → DTO          DataIssue → warnings
                     └──────────┬──────────┘
                                ▼
                 { courses: CourseSummary[], warnings: DataWarning[] }
```

单门课程详情同理：`CourseService.getCourseQuestions(courseId)` 每次重新读取该目录，课程 id 先过正则与目录路径约束，再交给校验器。

## 3. 关键设计决策

### 3.1 契约单一来源

`src/shared/contract.ts` 同时被三端引用：

- 后端 `CourseService` 用它构造 DTO；
- 前端 `api/client.ts` 用它守卫/标注响应类型；
- 测试用它构造夹具。

因此改字段时只需改这一处（再加校验逻辑），不存在两份协议漂移。shared 模块保持零 Node/DOM 依赖。

### 3.2 domain 不碰 fs，infrastructure 不碰业务规则

- `domain/validation.ts` 只接受 `unknown` JSON，返回 `Course` 或 `DataIssue[]`，可在无文件系统环境下单测；
- `FileCourseRepository` 只负责读目录/JSON、隔离错误、拼装 `QuestionSource`，不判断“多选题几个答案算合法”；
- 想换存储（SQLite、Git 仓库、远端 API）时实现 `CourseRepository` 端口即可，domain 与 service 无需改动。

### 3.3 容错与可定位错误

读取阶段把问题收集为 `DataIssue { file?, questionIndex?, questionId?, message }`：

- `listCourses()` 把坏课程转成 `DataWarning`（前端警示条），**不影响其他课程**；
- `validate:data` CLI 逐条打印文件、题号、题目 id，退出码 0/1 便于 agent 自动化；
- 只有“整个题库目录读不了”这类基础设施故障才会影响全局。

### 3.4 热更新而非缓存

题库规模小，本地复习时经常在浏览器打开的情况下补题，因此每次请求重扫目录，换取“改完刷新即生效”。若未来题目上千，可在 `FileCourseRepository` 内按目录 `mtime` 做缓存，HTTP 层无感。

### 3.5 窗口启动

`appWindow.ts` 优先 `open -na "Microsoft Edge" --args --app=<url>`（Chrome 同理），用浏览器内置 app 模式得到近似桌面窗口，同时避免 Electron 的体积与打包成本。启动器把平台、应用探测、进程启动都做成可注入依赖，因而测试不需要真的弹窗。找不到 Chromium 系浏览器则回退 `open <url>` / 默认浏览器。

### 3.6 前端状态划分

- **服务端状态**：`useCourses`、`useCourseQuestions` 管 loading/error/data，AbortController 防止切课竞态；
- **纯逻辑**：`model/quiz.ts` 中选项选择语义（单选替换、多选 toggle）、判分、答案格式化、进度夹取全部是纯函数并有单测；
- **UI 状态**：`App.tsx` 持有当前课程、题号、已选 key、是否揭晓；切课/切题时统一重置；
- **持久化**：只有“上次课程 id”写 localStorage，读写均有容错（隐私模式/损坏值不会崩）。

## 4. 扩展怎么做

### 4.1 新增一门课程 / 题目（无需改代码）

```bash
npm run new:course -- <slug> "<title>"
# 编辑 data/courses/<slug>/course.json 与 questions.json
npm run validate:data
```

一个课程一个子目录，课程目录名必须等于 `course.json.id`。题目可单文件，也可拆成 `questions/*.json`。详细字段与示例见 [`question-format.md`](question-format.md)。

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
| `npm test` | 后端 103 + 前端 30 个纯逻辑/HTTP/仓储测试 |
| `npm run validate:data` | 对真实题库做领域规则校验 |
| `npm run build` | 前端产物与后端单文件 bundle（esbuild，deps external） |

改动建议顺序：先补/改测试 → 再改实现 → 跑三条门禁 → 启动 `npm start` 看真实窗口。

## 6. 已知取舍

- 无鉴权、仅本机监听，定位是个人复习工具；
- 前端为 CSR 单页，题库小，未做分页/虚拟列表；
- 纯文本题目，未接 Markdown/LaTeX/图片渲染（后续可作为独立 renderer 注入，不影响数据契约）；
- 答案随题目一起下发到浏览器（本地应用无防作弊需求），前端仅在“查看解答”后展示；
- 题库加载为全量重扫，未做缓存与索引。
