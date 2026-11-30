# 期末复习 · 闪卡

一个本地运行的期末复习闪卡应用：左侧选课程，右侧一次专注一道题；支持单选、多选、判断对错，作答后可展开查看正确答案与解析。

- **前端**：React 19 + Vite + TypeScript，简洁的纸感复习界面，支持键盘操作与移动端布局。
- **后端**：Node.js + Express + Zod，分层架构；从 `data/courses/<course-id>/` 读取结构化题库，对外提供 REST API。
- **启动方式**：`npm start` 自动构建、启动本地服务，并用 Edge/Chrome 的 `--app` 模式唤起一个无地址栏的应用窗口（不依赖 Electron）。
- **扩展方式**：新增一门课 = 新建一个数据子目录；新增题目只需编辑 JSON，无需改代码。

## 界面预览

| 作答前 | 展开解答 |
| --- | --- |
| ![闪卡首屏](docs/assets/preview-home.png) | ![展开解答](docs/assets/preview-answer.png) |

<p align="center">
  <img src="docs/assets/preview-mobile.png" alt="移动端布局" width="300" />
  <br />
  <sub>移动端自动切换为顶部课程 chips</sub>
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

其他常用命令：

```bash
npm run dev          # 开发模式：后端 tsx watch（4317）+ Vite（5174，热更新）
npm run build        # 构建前端 dist/web 与后端 dist/server
npm run start:no-build  # 跳过 prestart 构建，直接运行当前 dist
npm test             # 全部 Vitest 测试（后端 + 前端纯逻辑）
npm run typecheck    # TypeScript 严格类型检查
npm run validate:data   # 校验题库文件，写题后必跑
npm run new:course -- <slug> "<课程名>"   # 生成一门新课的数据目录模板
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
| 课程栏 | 左侧固定课程列表；移动端变为顶部横向课程 chips |
| 选项 | 单选/判断为单选；多选可点击多个，未揭晓前可自由修改 |
| 查看解答 | 展开正确答案与解析；再点「收起解答」收起（选项仍锁定） |
| 重新作答 | 揭晓后出现，清空本题选择与解答状态 |
| 上一题 / 下一题 | 切换题目并重置状态，首尾自动禁用 |
| 键盘 | `←` / `→` 切题，`1`–`4` 选择选项，`Space` / `Enter` 查看或收起解答 |
| 记忆 | 自动记住上次复习的课程（localStorage） |

三种题型：单选（4 个选项，恰 1 个答案）、多选（4 个选项，2–4 个答案）、判断（T/F 2 个选项，恰 1 个答案）。正确/错误同时用图标与文字标识，不只依赖颜色。

---

## 题库结构（面向后续写题 agent）

**完整规范见 [`docs/question-format.md`](docs/question-format.md)。**

```text
data/courses/<course-id>/          # 一门课程一个子目录，目录名 = course-id
├─ course.json                     # 课程元数据：id / title / description / examDate? / order?
├─ questions.json                  # 推荐：单文件，题目数组
└─ questions/                      # 可选：按章节拆成多个 *.json（与单文件二选一）
   ├─ 01-xxx.json
   └─ 02-xxx.json
```

最小题目对象（完整字段与约束见规范文档）：

```json
{
  "id": "example-single-1",
  "type": "single",
  "stem": "示例单选题：题干文本，可含换行（本题无实际含义）。",
  "options": [
    { "key": "A", "text": "示例选项 A" },
    { "key": "B", "text": "示例选项 B" },
    { "key": "C", "text": "示例选项 C" },
    { "key": "D", "text": "示例选项 D" }
  ],
  "answer": ["B"],
  "explanation": "示例解析：占位内容，无实际含义；正式题库请写清答案依据。",
  "tags": ["示例标签"]
}
```

写题流程：

```bash
npm run new:course -- my-course "我的课程"   # 1. 建课程目录（也可手动建）
# 2. 编辑 data/courses/my-course/questions.json，格式见 docs/question-format.md
npm run validate:data                      # 3. 校验，0 错误才算完成
# 4. 闪卡窗口刷新即可看到新课程
```

校验失败时，`validate:data` 会打印**文件名、第几题、题目 id 和具体原因**；坏课程不会让整个服务崩溃，只会在前端顶部显示一条警告并暂不展示。

> 当前内置 1 门示例题库（ID：`example`，6 题：单选 2 / 多选 2 / 判断 2），**所有题目均为占位内容、没有实际含义**，仅用于演示界面与数据结构。正式复习时请整体替换为自己的课程题库（可参考下方写题流程）。

---

## API

所有接口均为本地 `GET`，响应 `application/json`、`Cache-Control: no-store`。

| 接口 | 说明 |
| --- | --- |
| `GET /api/health` | `{ status: "ok", courseCount, warningCount }` |
| `GET /api/courses` | `{ courses: CourseSummary[], warnings: DataWarning[] }`，按 `order → title → id` 稳定排序 |
| `GET /api/courses/:courseId/questions` | `{ course: CourseMeta, questions: Question[] }`；课程不存在/数据无效 → 404 |
| 其他 `/api/*` | `404 { error: { code, message } }` |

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
                           data/courses/<course-id>/
```

设计要点：

- **分层明确**：`domain` 纯函数校验 → `application` 编排 → `infrastructure` 文件/窗口适配 → `http` 交付；前端同样拆成 `model / api / hooks / components`。
- **契约单一来源**：DTO 与题型常量只在 `src/shared/contract.ts` 定义，避免前后端各写一份。
- **可替换的仓储端口**：`CourseRepository` 是接口；当前实现读 JSON 文件，以后换成 SQLite/远程 API 只需新增一个 adapter。
- **数据隔离**：单门课数据错误被收集为 `DataWarning`，其他课程照常可用；`validate:data` 提供面向写题 agent 的详细定位。
- **热更新**：每次请求重新扫描文件（无缓存），省掉“改完数据重启服务”的步骤。
- **不引入 Electron**：用系统已装 Chromium 系浏览器的 `--app` 模式获得桌面窗口，依赖少、启动快。
- **可扩展点**：新增题型 = 扩展 shared contract + 后端 `validateQuestionRules` + 前端题型配置/选项渲染；新增课程/题目 = 纯数据操作。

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
npm test              # 133 个测试：后端 103 + 前端 30
npm run validate:data # 示例题库 1 门课 / 6 题
npm run build         # 产物：dist/web + dist/server
```

后端测试覆盖题型校验（选项数量/key/答案越界/重复 id）、文件仓储容错、多文件合并、API 状态码与契约、配置解析、窗口启动器、CLI 退出码；前端测试覆盖选择语义、判分、键盘映射、localStorage 容错等纯逻辑。视觉与端到端交互另由 headless Edge 截图与 QA 人工复核验证。

---

## 已知边界

- 单用户本地应用，**没有登录/鉴权**，默认只监听 `127.0.0.1`；不要直接暴露到公网。
- 窗口模式依赖本机 Edge/Chrome 的安装位置（`/Applications` 或 `~/Applications`）；找不到时回退默认浏览器（此时是带地址栏的普通页面）。
- 题干/选项/解析目前是纯文本（保留换行），不支持 Markdown、图片、LaTeX 公式渲染；公式请用 Unicode 字符（如 σ、ε、Δ）。
- 每次请求都全量扫描题库；题目规模到数千题时可给仓储加 mtime 缓存，但当前规模无必要。
- 窗口关闭不会停止后台服务；回到终端 `Ctrl+C` 停止。
- 内置的 `data/courses/example` 是纯占位示例题库（无真实课程内容），请在正式复习前替换成自己的题目。
