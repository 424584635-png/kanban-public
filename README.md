# 排班产能规划看板 · 前端

骑手排班产能规划看板的**前端代码**与 GitHub Pages 自动部署配置。

## 在线地址

https://424584635-png.github.io/kanban-public/

## 架构

```
master 分支  → kanban.html / css / js / .github/workflows
data 分支    → dashboard-data.json（数据，不含代码）
           ↓  GitHub Actions 合成
GitHub Pages → dist/（index.html + css + js + data）
```

数据与代码分离，`master` 分支不含任何业务数据。

## 本地开发

```bash
# 直接打开（需要 data/dashboard-data.json）
python -m http.server 8080
# → http://localhost:8080/kanban.html
```

## 部署

`master` 有 push 时自动触发 Pages 构建；也可用 `repository_dispatch` 手动触发。