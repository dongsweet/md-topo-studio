# md-topo Studio

AI 驱动的拓扑图、流程图与技术 Markdown 文档工作台，直接复用本地引擎仓库 [`md-topo`](../md-topo) 的核心解析/渲染引擎与 `docs/DSL_SPEC.md` 唯一语法规范。

## 架构概览

- **前端 (`client/`)**：React 19 + Vite 6 + TypeScript + Tailwind CSS v4
  - 多栏工作台：本地文档列表 + AI 多轮流式对话 + 源码编辑器（可折叠/拖拽调宽）+ 实时 SVG / Markdown 预览
  - 完整保留 Playground 能力：明暗主题与端口标签持久化、SVG 复制（兼容纯 HTTP 降级）、SVG 与 2× 高清 PNG 导出（TOPO 与 Markdown 内嵌图表均支持）
- **后端 (`server/`)**：NestJS 11 + TypeScript
  - `GET /api/health`：健康检查、规范加载状态与默认模型信息
  - `POST /api/ai/validate`：调用 `md-topo` 的 `parseDiagram()` 校验 TOPO 或 Markdown 内嵌代码块
  - `POST /api/ai/generate`：SSE 流式接口，自动将 `md-topo/docs/DSL_SPEC.md` 注入 System Prompt，调用 OpenAI 兼容大模型并在捕获 `ParseSyntaxError` 时自动回传报错信息重试修复（默认最多 2 轮）

## 快速启动（本地开发）

1. 确保同级目录存在 `../md-topo` 且已执行过 `npm run build:lib`。
2. 复制环境变量并按需填写默认模型 Key（也可留空，在网页右上角「模型设置」中临时填写）：
   ```bash
   cp .env.example .env
   ```
3. 安装依赖并启动前后端：
   ```bash
   npm run install:all
   npm run dev
   ```
   - 前端开发地址：`http://localhost:5174`（自动代理 `/api` 到 `http://127.0.0.1:3001`）
   - 后端服务地址：`http://localhost:3001/api/health`

## 构建与测试

```bash
npm test      # 运行后端校验与自动修复闭环单测
npm run build # 构建前端静态产物与后端 TypeScript 代码
npm start     # 生产模式启动（NestJS 自动托管 client/dist）
```

## Docker 部署（测试机参考端口 `17009`）

在同时包含 `md-topo/` 与 `md-topo-studio/` 的父目录下执行：

```bash
cp md-topo-studio/.env.example md-topo-studio/.env
# 编辑 md-topo-studio/.env 填入默认 LLM_BASE_URL / LLM_MODEL / LLM_API_KEY
docker compose -f md-topo-studio/docker/docker-compose.yml up -d --build
```

启动后访问 `http://<server-ip>:17009`。
