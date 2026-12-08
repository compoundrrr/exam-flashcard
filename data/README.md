# 题库数据（本地，不提交）

本仓库只包含程序代码与文档，**不附带任何课程题库**。运行时题库放在：

```text
data/courses/<course-id>/
├─ course.json
└─ chapters/<chapter-id>.json
```

该目录已加入 `.gitignore`，个人题库不会误提交到公开仓库。创建方式：

```bash
npm run new:course -- my-course "我的课程"
npm run new:chapter -- my-course 01-intro "第 1 章 绪论"
# 编辑 chapters/01-intro.json 后：
npm run validate:data
```

字段与写作规范见 [`../docs/question-format.md`](../docs/question-format.md)。
