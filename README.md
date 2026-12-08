# 期末复习 · 闪卡

一个本地运行的期末复习闪卡应用：左侧按「课程 → 章节」选题库，右侧一次专注一道题；支持单选、多选、判断对错，作答后可展开查看正确答案与解析。做错的题会自动进入**错题本**，做对后自动移出。课程可以只提供已经拿到的章节，随复习进度逐章补充。

- **前端**：React 19 + Vite + TypeScript，简洁的纸感复习界面；课程栏可展开为章节题库，错题本与课程并列，支持“全部章节”聚合视图、键盘操作与移动端布局。
- **后端**：Node.js + Express + Zod，分层架构；从 `data/courses/<course-id>/chapters/` 读取一章一个的结构化题库，对外提供 REST API。
- **启动方式**：`npm start` 自动构建、启动本地服务，并用 Edge/Chrome 的 `--app` 模式唤起一个无地址栏的应用窗口（不依赖 Electron）。
- **扩展方式**：新增课程 = 新建课程子目录；新增一章 = 在 `chapters/` 下新增一个 JSON 文件，无需改代码。

## 界面预览

| 作答前 | 答错后自动加入错题本 |
| --- | --- |
| ![闪卡首屏](docs/assets/preview-home.png) | ![自动加入错题本](docs/assets/preview-answer.png) |

<p align="center">
  <img src="docs/assets/preview-notebook.png" alt="错题本视图" width="700" />
  <br />
  <sub>错题本：与课程并列，跨课程/章节复习，答对后自动移出</sub>
</p>

<p align="center">
  <img src="docs/assets/preview-mobile.png" alt="移动端布局" width="300" />
  <br />
  <sub>移动端：错题本 chip + 课程 chips + 章节 chips</sub>
</p>

---

## 快速开始

前置条件：Node.js ≥ 20.19（开发机验证版本 26.x）。

```bash
cd ~/exam-flashcards
npm install          # 首次运行
npm start            # 构建前后端 → 启动 http://127.0.0.1:4317 → 自动打开窗口
```

也可以在 Finder 中双击 **`启动闪卡.command`**（首次会自动安装依赖）。

> 本仓库不附带题库数据。首次运行前请在 `data/courses/` 下添加自己的课程题库（该目录已被 gitignore 忽略）；创建流程见下方「题库结构」。

其他常用命令：

```bash
npm run dev          # 开发模式：后端 tsx watch（4317）+ Vite（5174，热更新）
npm run build        # 构建前端 dist/web 与后端 dist/server
npm run start:no-build  # 跳过 prestart 构建，直接运行当前 dist
npm test             # 全部 Vitest 测试（后端 + 前端纯逻辑）
npm run typecheck    # TypeScript 严格类型检查
npm run validate:data   # 校验题库文件，写题后必跑
npm run new:course -- <slug> "<课程名>"          # 生成课程目录 + 空 chapters/
npm run new:chapter -- <课程ID> <章节ID> "<章节名>"  # 生成一个章节 JSON 骨架
```

停止：在终端按 `Ctrl+C`。窗口关闭不等于服务停止。

### 启动后发生什么

1. 后端在 `127.0.0.1:4317` 启动，服务 `dist/web` 静态前端与 `/api/*` 接口；
2. 若本机装有 Microsoft Edge 或 Google Chrome，则以 `--app=<url>` 打开独立应用窗口（没有地址栏与标签页）；否则回退默认浏览器；
3. 每次请求都会重新扫描题库目录，因此新增/修改题目后刷新窗口即可生效，无需重启。

> 无窗口环境 / 自动化测试：加 `--no-open`（或 `NO_OPEN=1`）启动。
> 端口被占用：`PORT=4318 npm start`（Vite 开发代理默认跟随 `PORT`）。

---

## 界面与操作

| 操作 | 说明 |
| --- | --- |
| 课程栏 | 左侧课程树：点击课程名选中「全部章节」并展开，右侧箭头按钮展开/收起章节；子项含「全部章节」与各章题库；移动端为课程 chips + 章节 chips |
| 章节复习 | 选中某章只练该章题目；选「全部章节」按课程顺序练整门课 |
| 错题本 | 与课程并列；选错并查看解答后自动收集，做对后自动移出；跨课程/章节复习 |
| 选项 | 单选/判断为单选；多选可点击多个，未揭晓前可自由修改 |
| 查看解答 | 展开正确答案与解析；再点「收起解答」收起（选项仍锁定） |
| 重新作答 | 揭晓后出现，清空本题选择与解答状态 |
| 上一题 / 下一题 | 切换题目并重置状态，首尾自动禁用 |
| 键盘 | `←` / `→` 切题，`1`–`4` 选择选项，`Space` / `Enter` 查看或收起解答 |
| 记忆 | 自动记住上次复习的课程与章节；错题本也持久化在 localStorage |

三种题型：单选（4 个选项，恰 1 个答案）、多选（4 个选项，2–4 个答案）、判断（T/F 2 个选项，恰 1 个答案）。正确/错误同时用图标与文字标识，不只依赖颜色。


---

## 错题本

- **自动收集**：在课程、单章或「全部章节」视图中，先选择选项再点「查看解答」：
  - 答案错误（多选少选/多选也算错）→ 自动加入错题本；重复做错不会重复收录；
  - 答案正确且该题已在错题本中 → 自动移出；
  - 未作答直接查看解答 → 不改变错题本。
- **只在做对时移除**：错题本没有手动删除/清空按钮，只有再次做对才会移出。
- **独立视图**：桌面侧栏「错题本」与课程列表并列（带实时数量），移动端在课程 chips 同级；题面顶部显示题目来源（课程 · 章节）。
- **持久化边界**：错题本保存在浏览器 `localStorage`（key：`exam-flashcards:mistakes:v1`），不会上传到后端或题库目录；换浏览器或清除站点数据会丢失。
- **容错**：题库更新后已删除的题目会被安全跳过；错题本加载成功后会自动清理这些失效引用，保持数量与可见题目一致；存储损坏按空错题本处理，不会崩溃。

---

## 题库结构（课程 → 章节）

**完整规范见 [`docs/question-format.md`](docs/question-format.md)。**

```text
data/courses/<course-id>/              # 一门课程一个子目录，目录名 = course-id
├─ course.json                         # 课程元数据：id / title / description / examDate? / order?
└─ chapters/                           # 章节题库：一章一个文件，可随时增删
   ├─ 01-basics.json                   # chapter-id = 文件名（不含 .json）
   ├─ 02-advanced.json
   └─ 03-extension.json
```

每个章节文件就是一个独立题库，包含章节信息与题目数组：

```json
{
  "id": "01-basics",
  "title": "第 1 章 · 示例基础",
  "description": "可选：本章范围 / 占位说明",
  "order": 1,
  "questions": [
    {
      "id": "example-single-1",
      "type": "single",
      "stem": "题干文本，可含换行",
      "options": [
        { "key": "A", "text": "选项 A" },
        { "key": "B", "text": "选项 B" },
        { "key": "C", "text": "选项 C" },
        { "key": "D", "text": "选项 D" }
      ],
      "answer": ["B"],
      "explanation": "解析：讲清为什么。",
      "tags": ["示例标签"]
    }
  ]
}
```

**逐章增量，不必等全部资料**：课程不要求一次性提供所有章节。每拿到一章资料，就新增 `chapters/<chapter-id>.json`；缺失章节不会显示，已有章节照常复习。单个章节文件出错只会跳过该章并产生警告，不影响同课程其他章节。旧版单文件 `questions.json` / `questions/` 已不再支持，需要迁移为章节文件。

写题流程：

```bash
npm run new:course -- my-course "我的课程"                       # 1. 课程目录 + 空 chapters/
npm run new:chapter -- my-course 01-overview "第 1 章 概述"      # 2. 章节骨架
# 3. 编辑 data/courses/my-course/chapters/01-overview.json
npm run validate:data                                            # 4. 校验，0 错误再收工
# 5. 闪卡窗口刷新，展开课程即可看到新章节
```

校验失败时，`validate:data` 会打印**章节文件、章节 id、第几题、题目 id 和具体原因**；坏章节不会让整个服务崩溃，只会在前端顶部显示警告并跳过。

> 本仓库**不附带任何课程题库**：`data/courses/` 已加入 `.gitignore`，请把自己的题库留在本地。首次使用可按下方流程创建课程与章节，格式见 [写题规范](docs/question-format.md)。

---

## API

所有接口均为本地 `GET`，响应 `application/json`、`Cache-Control: no-store`。

| 接口 | 说明 |
| --- | --- |
| `GET /api/health` | `{ status: "ok", courseCount, warningCount }` |
| `GET /api/courses` | `{ courses: CourseSummary[], warnings: DataWarning[] }`；每门课含 `chapterCount`、`questionCount` 与按序排列的 `chapters[]` |
| `GET /api/courses/:courseId/questions` | 全部章节聚合：`{ course: CourseMeta, questions: ChapterQuestion[] }`；每题带 `chapterId` / `chapterTitle`（错题本定位用）；课程不存在/无有效章节 → 404 |
| `GET /api/courses/:courseId/chapters/:chapterId/questions` | 单章题库：`{ course, chapter: ChapterSummary, questions: Question[] }`；章节不存在/数据无效 → 404 |
| 其他 `/api/*` | `404 { error: { code, message } }` |

`warnings` 中的章节级问题会带 `chapterId`；坏章节被跳过后，其余章节仍然可用。

TypeScript 契约的**唯一来源**是 [`src/shared/contract.ts`](src/shared/contract.ts)，后端、前端与测试共同引用。

---

## 架构

```text
┌──────────────────────────── 浏览器（dist/web） ────────────────────────────┐
│  components/  ──  hooks/  ──  api/client.ts  ──  model/（纯函数 + 单测）    │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │  /api/*
┌──────────────────────────────────▼──────────────────────────────────────────┐
│  http/          Express 路由、统一错误体、静态资源 + SPA fallback            │
│  application/   CourseService（用例编排） / CourseRepository 端口            │
│  domain/        Zod schema、题型规则、DataIssue、领域错误（无 fs 依赖）      │
│  infrastructure/FileCourseRepository（热扫描、容错）/ appWindow / logger     │
└──────────────────────────────────┬──────────────────────────────────────────┘
                                   │  JSON 文件
                  data/courses/<course-id>/{course.json, chapters/*.json}
```

设计要点：

- **分层明确**：`domain` 纯函数校验 → `application` 编排 → `infrastructure` 文件/窗口适配 → `http` 交付；前端同样拆成 `model / api / hooks / components`。
- **契约单一来源**：DTO 与题型常量只在 `src/shared/contract.ts` 定义，避免前后端各写一份。
- **可替换的仓储端口**：`CourseRepository` 是接口；当前实现读 JSON 文件，以后换成 SQLite/远程 API 只需新增一个 adapter。
- **数据隔离 + 增量章节**：单章数据错误收集为带 `chapterId` 的 `DataWarning`，只跳过该章，其他章节照常可用；课程可以随时追加章节文件，无需迁移或改代码。
- **课程 → 章节领域模型**：`domain` 分别校验课程元数据与章节文件，`application` 汇总章节摘要/排序，前端只消费统一契约。
- **热更新**：每次请求重新扫描文件（无缓存），省掉“改完数据重启服务”的步骤。
- **不引入 Electron**：用系统已装 Chromium 系浏览器的 `--app` 模式获得桌面窗口，依赖少、启动快。
- **可扩展点**：新增章节 = 纯数据文件；新增题型 = 扩展 shared contract + 后端 `validateQuestionRules` + 前端题型配置/选项渲染。

更细的设计决策与扩展步骤见 [`docs/architecture.md`](docs/architecture.md)。

---

## 配置

| 参数 | 环境变量 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `--port` | `PORT` | `4317` | HTTP 服务端口 |
| `--host` | `HOST` | `127.0.0.1` | 监听地址 |
| `--data-dir` | `DATA_DIR` | `<项目根>/data` | 数据根目录（其下是 `courses/`） |
| `--web-dist-dir` | `WEB_DIST_DIR` | `<项目根>/dist/web` | 前端构建产物目录 |
| `--no-open` | `NO_OPEN=1` | 自动打开 | 禁用自动唤起窗口 |
| `--help` | — | — | 打印帮助 |

数据目录示例：想用另一套题库，可 `DATA_DIR=~/my-courses-data npm start`，其中应包含 `courses/<id>/...`。

---

## 测试与质量

```bash
npm run typecheck     # TypeScript strict（noUncheckedIndexedAccess 等）
npm test              # 195 个测试：后端 126 + 前端 69
npm run validate:data # 校验本地题库（需先在 data/courses/ 中放入课程）
npm run build         # 产物：dist/web + dist/server
```

后端测试覆盖题型校验（选项数量/key/答案越界/重复 id）、章节模型与章节隔离、文件仓储容错、旧格式迁移提示、API 状态码与契约、配置解析、窗口启动器、CLI 退出码；前端测试覆盖章节选择与回退、判分、键盘映射、错题本收集/移除与存储容错、localStorage 兼容等纯逻辑。视觉与端到端交互另由 headless Edge 截图与 QA 人工复核验证。

---

## 已知边界

- 单用户本地应用，**没有登录/鉴权**，默认只监听 `127.0.0.1`；不要直接暴露到公网。
- 窗口模式依赖本机 Edge/Chrome 的安装位置（`/Applications` 或 `~/Applications`）；找不到时回退默认浏览器（此时是带地址栏的普通页面）。
- 题干/选项/解析目前是纯文本（保留换行），不支持 Markdown、图片、LaTeX 公式渲染；公式请用 Unicode 字符（如 σ、ε、Δ）。
- 每次请求都全量扫描题库；题目规模到数千题时可给仓储加 mtime 缓存，但当前规模无必要。
- 窗口关闭不会停止后台服务；回到终端 `Ctrl+C` 停止。
- 仓库不包含题库数据；`data/courses/` 已被 gitignore，适合在本地存放个人/课程题库。
- 错题本仅存于当前浏览器的 localStorage，不跨设备同步；清除浏览器站点数据会丢失错题记录。
- 旧版单文件 `questions.json` / `questions/` 已不再加载，需按 [写题规范](docs/question-format.md) 迁移到 `chapters/`；检测到旧文件会显示迁移警告。
- 章节文件只有通过校验且至少有 1 道题才会显示；材料未到手的章节不必提前创建空文件。
