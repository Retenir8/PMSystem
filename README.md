# PMSystem / 天网智巡

面向输电线路巡检、隐患上报、智能派单和闭环处置的多端协同系统。仓库包含 Web 管理端、uni-app 移动作业端、FastAPI 后端、PostgreSQL 空间数据库，以及 Android 端侧视觉推理能力。

## 核心能力

- 输电线路、杆塔、人员、隐患和工单的统一管理
- 移动作业端巡检、定位、隐患图片上报和处置反馈
- REST API 与 WebSocket 派单/状态通知
- PostgreSQL + PostGIS + pgvector 数据底座
- LangGraph 风险研判、知识检索、派单和反馈审核流程
- MobileNetV3-Small ONNX Runtime Android 端侧单图分类

## 仓库结构

```text
PMSystem/
|-- apps/
|   |-- web/                    # React + TypeScript + Vite 管理端
|   `-- mobile/                 # uni-app + Vue 3 移动作业端
|-- services/backend/           # FastAPI、SQLAlchemy、Alembic、LangGraph
|-- edge_computing_model/       # 视觉模型训练、评估和导出代码
|-- android-inference-test/     # Android ONNX Runtime 真机测试工程
|-- DATABASE_DESIGN.md          # 数据库设计
|-- MOBILE_CLOUD_API.md         # 移动端与云端接口约定
`-- PROJECT_MEMORY.md           # 当前实现范围与项目背景
```

## 快速启动

建议准备 Node.js、pnpm、Python 3.11+、Docker Desktop。Android 端侧推理还需要 Android Studio 或 HBuilderX。

### 1. 启动数据库与后端

```bash
cd services/backend
cp .env.example .env
docker compose up -d db
docker compose run --rm init-db

python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

需要济南演示数据时执行：

```bash
python scripts/seed_jinan_data.py
```

### 2. 启动 Web 管理端

```bash
cd apps/web
cp .env.example .env
pnpm install
pnpm dev
```

常用校验命令：`pnpm build`、`pnpm lint`、`pnpm typecheck`。

### 3. 启动移动端

```bash
cd apps/mobile
cp .env.example .env
pnpm install
pnpm dev:h5
```

真机联调时，将 `.env` 中的 `127.0.0.1` 改为后端所在电脑的局域网 IP。App-Plus 打包前执行：

```bash
pnpm prepare:app-plus
```

随后使用 HBuilderX 打开 `apps/mobile` 源码目录进行 Android 构建，确保 UTS 原生插件和 ONNX 模型被编译进 APK。

## 模型资产

仓库保留移动端运行所需的 ONNX 模型、Android 插件资产和模型训练/导出代码。原始训练数据、PyTorch 检查点、训练输出及本地工作区压缩包体积较大，不纳入 Git；详见 [`edge_computing_model/README.md`](edge_computing_model/README.md)。

## 配置与安全

- 所有本地 `.env`、数据库数据目录、运行时上传文件和构建产物均已忽略。
- 提交配置时只修改 `.env.example`，不要提交真实数据库密码、地图 Key 或 LLM API Key。
- 后端 `PMSYSTEM_AGENT_MODE=auto` 会在配置 LLM Key 时使用模型，否则回退到本地确定性流程。

## 详细文档

- [项目现状与能力边界](PROJECT_MEMORY.md)
- [数据库设计](DATABASE_DESIGN.md)
- [移动端与云端 API](MOBILE_CLOUD_API.md)
- [后端运行说明](services/backend/README.md)
- [Android 端侧推理测试](android-inference-test/README.md)
