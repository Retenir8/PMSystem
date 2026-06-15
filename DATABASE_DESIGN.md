# PMSystem 数据库设计

> 文档快照日期：2026-05-15  
> 依据：当前 `services/backend/app/models` 与 Alembic 迁移头 `20260505_0002`  
> 数据库定位：`PostgreSQL + PostGIS + pgvector`，同时支持业务交易数据、空间定位数据、知识检索数据和 Agent 状态日志

## 1. 总体设计概览

当前数据库可以理解为 5 个主要子域：

- `输电资产域`
  - 线路
  - 杆塔/设备台账
- `人员与定位域`
  - 作业人员
  - 人员实时/历史定位
- `隐患与工单域`
  - 隐患记录
  - 隐患附件
  - 工单
  - 工单反馈
  - 工单反馈附件
- `知识库域`
  - 规范、SOP、案例等知识条目
  - 向量嵌入与元数据检索
- `Agent/流程状态域`
  - 图状态日志
  - 为未来 LangGraph / 多智能体链路预留

从设计取向上看，这不是一个纯业务 CRUD 库，而是一个：

- `事务型业务库`
- `空间数据支撑库`
- `知识检索库`
- `智能体运行日志库`

的混合型设计。

## 2. 数据库底座

## 2.1 数据库类型

- 数据库：`PostgreSQL`
- ORM：`SQLAlchemy 2.0`
- 迁移：`Alembic`

## 2.2 已启用扩展

当前 schema 初始化会启用以下扩展：

- `uuid-ossp`
  - 用于 `uuid_generate_v4()`
- `postgis`
  - 用于空间点位字段和空间索引
- `vector`
  - 用于知识库 embedding 向量字段

## 2.3 主键与时间戳规范

所有核心表统一遵循：

- 主键：`UUID`
- 生成方式：`uuid_generate_v4()`
- 通用时间戳：
  - `created_at`
  - `updated_at`

其中：

- `created_at` 默认 `now()`
- `updated_at` 默认 `now()`，并在 ORM 更新时自动刷新

## 2.4 命名约定

项目统一使用 SQLAlchemy metadata naming convention：

- 主键：`pk_<table>`
- 外键：`fk_<table>_<column>_<referred_table>`
- 索引：`ix_<table>_<column...>`
- 唯一约束：`uq_<table>_<column>`

这使得迁移和后期排查更稳定。

## 3. 当前枚举设计

数据库使用 PostgreSQL enum 来约束关键状态字段。

## 3.1 工人状态

枚举名：`worker_status_enum`

- `idle`
- `busy`
- `rest`
- `offline`

## 3.2 隐患来源

枚举名：`hazard_source_enum`

- `edge_detection`
- `manual_report`
- `sensor_fusion`

## 3.3 隐患状态

枚举名：`hazard_status_enum`

- `reported`
- `analyzing`
- `dispatched`
- `in_progress`
- `pending_review`
- `closed`
- `rejected`

## 3.4 风险等级

枚举名：`risk_level_enum`

- `critical`
- `high`
- `medium`
- `low`

## 3.5 附件类型

枚举名：`attachment_kind_enum`

- `hazard_image`
- `annotation`
- `before_image`
- `after_image`
- `voice_note`
- `document`

## 3.6 知识库分类

枚举名：`knowledge_category_enum`

- `regulation`
- `history_case`
- `sop`
- `incident_review`

## 3.7 工单状态

枚举名：`work_order_status_enum`

- `pending_accept`
- `in_progress`
- `pending_review`
- `closed`
- `reopened`
- `cancelled`

## 3.8 工单动作类型

枚举名：`work_order_action_type_enum`

- `cleared`
- `reinforced`
- `isolated`
- `monitoring`
- `other`

## 3.9 反馈审核状态

枚举名：`feedback_review_status_enum`

- `submitted`
- `accepted`
- `rejected`
- `needs_recheck`

## 3.10 图节点状态

枚举名：`graph_node_status_enum`

- `running`
- `suspended`
- `failed`
- `completed`

## 4. 核心 ER 关系

可以把当前主关系理解为：

```mermaid
erDiagram
    transmission_lines ||--o{ assets_ledger : contains
    workers ||--o{ worker_location_logs : records
    workers ||--o{ hazard_records : reports
    workers ||--o{ work_orders : assigned_to
    workers ||--o{ work_order_feedbacks : submits
    workers ||--o{ hazard_attachments : uploads

    assets_ledger ||--o{ hazard_records : has
    hazard_records ||--o{ hazard_attachments : has
    hazard_records ||--o{ work_orders : generates
    hazard_records ||--o{ graph_state_logs : traces

    work_orders ||--o{ work_order_feedbacks : has
    work_orders ||--o{ graph_state_logs : traces
    work_order_feedbacks ||--o{ work_order_feedback_attachments : has
```

几个关键业务链：

- `线路 -> 杆塔 -> 隐患 -> 工单 -> 工单反馈`
- `工人 -> 位置日志`
- `知识库` 独立存在，但服务于隐患研判和处置建议
- `图状态日志` 可关联 `隐患` 或 `工单`

## 5. 表结构总览

当前核心表共 11 张：

1. `transmission_lines`
2. `assets_ledger`
3. `workers`
4. `worker_location_logs`
5. `hazard_records`
6. `hazard_attachments`
7. `work_orders`
8. `work_order_feedbacks`
9. `work_order_feedback_attachments`
10. `knowledge_base`
11. `graph_state_logs`

## 6. 分表设计说明

## 6.1 `transmission_lines`

用途：

- 存储输电线路主数据

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `line_code` | varchar(64) unique not null | 线路编码 |
| `line_name` | varchar(128) not null | 线路名称 |
| `voltage_level` | integer not null | 电压等级 |
| `region` | varchar(128) nullable | 区域 |
| `jurisdiction` | varchar(128) nullable | 管辖单位 |
| `properties` | jsonb not null default `{}` | 扩展属性 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `line_code` 唯一约束
- `properties` GIN 索引

关系：

- 一条线路对应多座杆塔

## 6.2 `assets_ledger`

用途：

- 存储杆塔/设备台账，是空间资产核心表

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `line_id` | UUID FK not null | 所属线路 |
| `tower_code` | varchar(64) unique not null | 杆塔编码 |
| `tower_name` | varchar(128) nullable | 杆塔名称 |
| `voltage_level` | integer not null | 电压等级 |
| `jurisdiction` | varchar(128) nullable | 管辖信息 |
| `geom` | geometry(POINT, 4326) not null | 杆塔坐标 |
| `properties` | jsonb not null default `{}` | 扩展属性 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `tower_code` 唯一约束
- `geom` GiST 空间索引
- `properties` GIN 索引

外键：

- `line_id -> transmission_lines.id`
- 删除策略：`RESTRICT`

关系：

- 多对一到线路
- 一对多到隐患记录

设计点评：

- 这是整个系统“空间资产骨架”的核心表
- 后续地图、附近塔位、隐患落点都依赖这张表

## 6.3 `workers`

用途：

- 存储作业人员主档

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `employee_code` | varchar(64) unique not null | 工号 |
| `name` | varchar(64) not null | 姓名 |
| `team_name` | varchar(128) nullable | 班组 |
| `role_label` | varchar(128) nullable | 角色标签 |
| `specialty` | varchar(128) nullable | 专长 |
| `status` | worker_status_enum not null default `idle` | 当前状态 |
| `current_geom` | geometry(POINT, 4326) nullable | 当前坐标 |
| `profile` | jsonb not null default `{}` | 扩展资料 |
| `last_seen_at` | timestamptz not null default now() | 最近在线/活动时间 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `employee_code` 唯一约束
- `current_geom` GiST 空间索引
- `profile` GIN 索引

关系：

- 一对多到位置日志
- 一对多到被指派工单
- 一对多到上报隐患
- 一对多到提交反馈
- 一对多到上传的隐患附件

设计点评：

- `current_geom` 表示当前最新位置
- `worker_location_logs` 保留历史轨迹
- 这是“当前状态 + 历史定位”双层设计

## 6.4 `worker_location_logs`

用途：

- 存储工人位置历史

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `worker_id` | UUID FK not null | 所属工人 |
| `geom` | geometry(POINT, 4326) not null | 定位点 |
| `accuracy_meters` | float nullable | 精度 |
| `speed_kmh` | float nullable | 速度 |
| `source` | varchar(32) not null default `gps` | 来源 |
| `captured_at` | timestamptz not null default now() | 采集时间 |

索引：

- `(worker_id, captured_at)` 复合索引
- `geom` GiST 空间索引

外键：

- `worker_id -> workers.id`
- 删除策略：`CASCADE`

设计点评：

- 适合做轨迹回放、定位历史、最近位置分析

## 6.5 `hazard_records`

用途：

- 存储隐患主记录，是业务主链路入口

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `tower_id` | UUID FK nullable | 关联杆塔 |
| `reported_by_worker_id` | UUID FK nullable | 上报工人 |
| `source` | hazard_source_enum not null | 来源 |
| `status` | hazard_status_enum not null default `reported` | 隐患状态 |
| `title` | varchar(128) nullable | 标题 |
| `description` | text nullable | 描述 |
| `hazard_type` | varchar(80) not null | 隐患类型 |
| `risk_level` | risk_level_enum nullable | 风险等级 |
| `confidence_score` | float nullable | 识别置信度 |
| `reported_geom` | geometry(POINT, 4326) nullable | 上报坐标 |
| `primary_image_url` | varchar(512) nullable | 主图 URL |
| `edge_raw_result` | jsonb not null default `{}` | 边缘识别原始结果 |
| `weather_context` | jsonb not null default `{}` | 气象上下文 |
| `fusion_context` | jsonb not null default `{}` | 多源融合结果 |
| `captured_at` | timestamptz not null default now() | 采集时间 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `reported_geom` GiST 空间索引
- `(status, risk_level)` 复合索引
- `edge_raw_result` GIN 索引
- `fusion_context` GIN 索引

外键：

- `tower_id -> assets_ledger.id`
- `reported_by_worker_id -> workers.id`
- 删除策略均为：`SET NULL`

关系：

- 多对一到杆塔
- 多对一到上报工人
- 一对多到隐患附件
- 一对多到工单
- 一对多到图状态日志

设计点评：

- 这是业务枢纽表之一
- 一条隐患可以继续演进成多个工单或多轮流程追踪
- `SET NULL` 表示允许资产或人员档案变更后仍保留历史隐患

## 6.6 `hazard_attachments`

用途：

- 存储隐患相关附件

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `hazard_id` | UUID FK not null | 所属隐患 |
| `uploaded_by_worker_id` | UUID FK nullable | 上传工人 |
| `kind` | attachment_kind_enum not null default `hazard_image` | 附件类型 |
| `file_name` | varchar(255) nullable | 文件名 |
| `storage_url` | varchar(512) not null | 存储地址 |
| `content_type` | varchar(128) nullable | MIME 类型 |
| `file_size_bytes` | bigint/integer nullable | 文件大小 |
| `checksum` | varchar(128) nullable | 校验值 |
| `annotations` | jsonb not null default `{}` | 标注信息 |
| `extra_payload` | jsonb not null default `{}` | 扩展信息 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `(hazard_id, kind)` 复合索引
- `annotations` GIN 索引

外键：

- `hazard_id -> hazard_records.id`，`CASCADE`
- `uploaded_by_worker_id -> workers.id`，`SET NULL`

设计点评：

- 与隐患主表分离是合理的
- 后续支持多图、标注、语音等附件类型时扩展空间大

## 6.7 `work_orders`

用途：

- 存储调度派发后的工单主记录

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `work_order_code` | varchar(64) unique nullable | 工单编码 |
| `hazard_id` | UUID FK not null | 来源隐患 |
| `assigned_worker_id` | UUID FK nullable | 指派工人 |
| `title` | varchar(128) nullable | 标题 |
| `summary` | text not null | 摘要 |
| `status` | work_order_status_enum not null default `pending_accept` | 状态 |
| `final_risk_level` | risk_level_enum not null | 最终风险等级 |
| `location_text` | varchar(255) nullable | 位置文本 |
| `dispatched_at` | timestamptz nullable | 派单时间 |
| `accepted_at` | timestamptz nullable | 接单时间 |
| `started_at` | timestamptz nullable | 开始时间 |
| `due_at` | timestamptz nullable | 截止时间 |
| `finished_at` | timestamptz nullable | 完成时间 |
| `closed_at` | timestamptz nullable | 关闭时间 |
| `agent_reasoning` | jsonb not null default `{}` | Agent 推理结果 |
| `dispatch_context` | jsonb not null default `{}` | 调度上下文 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `work_order_code` 唯一约束
- `(status, due_at)` 复合索引
- `agent_reasoning` GIN 索引
- `dispatch_context` GIN 索引

外键：

- `hazard_id -> hazard_records.id`，`CASCADE`
- `assigned_worker_id -> workers.id`，`SET NULL`

关系：

- 多对一到隐患
- 多对一到工人
- 一对多到工单反馈
- 一对多到图状态日志

设计点评：

- 这张表是“隐患 -> 执行任务”的承接层
- `agent_reasoning` / `dispatch_context` 说明后端已为智能派单留出结构化结果承载区

## 6.8 `work_order_feedbacks`

用途：

- 存储一线人员对工单的反馈/闭环提交

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `work_order_id` | UUID FK not null | 所属工单 |
| `submitted_by_worker_id` | UUID FK nullable | 提交工人 |
| `action_type` | work_order_action_type_enum not null | 处置动作 |
| `remark` | text nullable | 备注 |
| `assistance_requested` | boolean not null default false | 是否请求支援 |
| `review_status` | feedback_review_status_enum not null default `submitted` | 审核状态 |
| `review_comment` | text nullable | 审核意见 |
| `structured_payload` | jsonb not null default `{}` | 结构化反馈内容 |
| `reviewed_at` | timestamptz nullable | 审核时间 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `(work_order_id, created_at)` 复合索引
- `structured_payload` GIN 索引

外键：

- `work_order_id -> work_orders.id`，`CASCADE`
- `submitted_by_worker_id -> workers.id`，`SET NULL`

设计点评：

- 这是“现场反馈闭环”的主表
- 反馈内容和附件分开存，有利于支持多轮反馈或审核流程

## 6.9 `work_order_feedback_attachments`

用途：

- 存储工单反馈附件，当前主要承载 after 图片

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `feedback_id` | UUID FK not null | 所属反馈 |
| `kind` | attachment_kind_enum not null default `after_image` | 附件类型 |
| `file_name` | varchar(255) nullable | 文件名 |
| `storage_url` | varchar(512) not null | 存储地址 |
| `content_type` | varchar(128) nullable | MIME 类型 |
| `file_size_bytes` | bigint/integer nullable | 文件大小 |
| `checksum` | varchar(128) nullable | 校验值 |
| `annotations` | jsonb not null default `{}` | 标注/扩展信息 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `(feedback_id, kind)` 复合索引
- `annotations` GIN 索引

外键：

- `feedback_id -> work_order_feedbacks.id`，`CASCADE`

设计点评：

- 当前偏向“after 图片”
- 但设计上也可以支持更多反馈附件类型

## 6.10 `knowledge_base`

用途：

- 存储知识库条目，支持文本检索、元数据过滤和向量召回

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `category` | knowledge_category_enum not null | 知识分类 |
| `title` | varchar(255) nullable | 标题 |
| `content_chunk` | text not null | 知识内容分片 |
| `embedding` | vector(1536) not null | 向量嵌入 |
| `metadata` | jsonb not null default `{}` | 元数据，模型属性名为 `chunk_metadata` |
| `source_uri` | varchar(512) nullable | 来源 URI |
| `source_version` | varchar(64) nullable | 来源版本 |
| `is_active` | boolean not null default true | 是否启用 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `(category, is_active)` 复合索引
- `metadata` GIN 索引
- `embedding` HNSW 向量索引，`vector_cosine_ops`

设计点评：

- 这是当前数据库里最明显的“检索增强”设计
- 既支持传统 metadata filter，也支持向量召回
- 字段名有一个重要细节：
  - Python 属性名：`chunk_metadata`
  - 数据库列名：`metadata`

## 6.11 `graph_state_logs`

用途：

- 记录 Agent / 图流程状态，用于未来智能体运行日志和可追踪性

关键字段：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | UUID PK | 主键 |
| `trace_id` | varchar(100) not null | 流程追踪 ID |
| `hazard_id` | UUID FK nullable | 关联隐患 |
| `work_order_id` | UUID FK nullable | 关联工单 |
| `current_node` | varchar(100) not null | 当前节点 |
| `node_status` | graph_node_status_enum not null default `running` | 节点状态 |
| `state_payload` | jsonb not null default `{}` | 当前状态上下文 |
| `error_payload` | jsonb not null default `{}` | 错误信息 |
| `checkpoint_hash` | varchar(128) nullable | 检查点哈希 |
| `note` | text nullable | 备注 |
| `created_at` | timestamptz | 创建时间 |
| `updated_at` | timestamptz | 更新时间 |

索引：

- `(trace_id, created_at)` 复合索引
- `(hazard_id, created_at)` 复合索引
- `(work_order_id, created_at)` 复合索引
- `state_payload` GIN 索引

外键：

- `hazard_id -> hazard_records.id`，`SET NULL`
- `work_order_id -> work_orders.id`，`SET NULL`

设计点评：

- 这张表说明数据库已经为“多智能体流程编排”预留了状态追踪能力
- 但当前更偏“能力预留”，不是完整生产运行链路

## 7. 外键与删除策略总结

当前数据库删除策略很有层次，基本遵循：

- 核心业务主链路上的从表，通常 `CASCADE`
- 历史记录里引用到的人/塔位等主档，通常 `SET NULL`
- 关键上游主数据，通常 `RESTRICT`

具体来说：

### 7.1 `CASCADE`

- `worker_location_logs.worker_id`
- `hazard_attachments.hazard_id`
- `work_orders.hazard_id`
- `work_order_feedbacks.work_order_id`
- `work_order_feedback_attachments.feedback_id`

这表示：

- 主记录删掉后，紧密附属数据一起删

### 7.2 `SET NULL`

- `hazard_records.tower_id`
- `hazard_records.reported_by_worker_id`
- `hazard_attachments.uploaded_by_worker_id`
- `work_orders.assigned_worker_id`
- `work_order_feedbacks.submitted_by_worker_id`
- `graph_state_logs.hazard_id`
- `graph_state_logs.work_order_id`

这表示：

- 历史业务记录应该尽量保留
- 即使人员、塔位或流程对象发生变化，也不直接把历史记录删掉

### 7.3 `RESTRICT`

- `assets_ledger.line_id`

这表示：

- 有杆塔挂靠的线路不能随意删除

## 8. 当前索引设计总结

当前索引策略大致分三类：

## 8.1 传统业务索引

- 唯一编码：
  - `line_code`
  - `tower_code`
  - `employee_code`
  - `work_order_code`
- 业务状态查询：
  - `hazard_records(status, risk_level)`
  - `work_orders(status, due_at)`
  - `knowledge_base(category, is_active)`

## 8.2 空间索引

GiST 索引字段：

- `assets_ledger.geom`
- `workers.current_geom`
- `worker_location_logs.geom`
- `hazard_records.reported_geom`

说明：

- 这些索引支持附近人员、附近塔位、隐患位置等空间检索场景

## 8.3 JSONB / 向量索引

GIN 索引：

- `transmission_lines.properties`
- `assets_ledger.properties`
- `workers.profile`
- `hazard_records.edge_raw_result`
- `hazard_records.fusion_context`
- `hazard_attachments.annotations`
- `work_orders.agent_reasoning`
- `work_orders.dispatch_context`
- `work_order_feedbacks.structured_payload`
- `work_order_feedback_attachments.annotations`
- `knowledge_base.metadata`
- `graph_state_logs.state_payload`

向量索引：

- `knowledge_base.embedding` 使用 HNSW

说明：

- 当前数据库明显不是只靠结构化列查询
- JSONB 和 vector 已经是设计一等公民

## 9. 当前数据库设计的几个特点

## 9.1 “结构化字段 + JSONB 扩展字段”并存

几乎每个核心领域表都保留了 JSONB 扩展空间，例如：

- `properties`
- `profile`
- `edge_raw_result`
- `fusion_context`
- `agent_reasoning`
- `dispatch_context`
- `structured_payload`

优点：

- 便于快速迭代
- 能容纳 AI/Agent/上下文数据
- 不必每次都立刻改表结构

代价：

- 数据治理和字段规范需要更强约束
- 长期容易出现 schema 漂移

## 9.2 空间能力是核心能力，不是附属能力

从表设计来看，地理位置不是补充字段，而是主业务能力之一：

- 杆塔坐标
- 工人当前位置
- 工人位置历史
- 隐患上报位置

这说明系统天然面向：

- 地图态势
- 就近派单
- 巡检定位
- 空间分析

## 9.3 知识库已经按 RAG 方向设计

`knowledge_base` 的设计已经明确体现出 RAG/向量检索思路：

- 文本块 `content_chunk`
- embedding 向量
- metadata 过滤
- active 开关
- 来源 URI 与版本

这为后续：

- 规范检索
- 案例召回
- AI 处置建议

提供了很自然的基础。

## 9.4 Agent 运行日志已预埋

虽然当前还没有完整 LangGraph 运行时，但 `graph_state_logs` 表已经说明：

- 项目目标不是简单 CRUD 系统
- 后续会走流程图式、状态机式的 Agent 编排

## 10. 当前迁移状态

当前 Alembic 迁移头为：

- `20260505_0001_initial_schema`
- `20260505_0002_nullable_set_null_fks`

其中第二个迁移做了一个很重要的调整：

- 把部分关联外键改成了 `nullable=True`

涉及：

- `hazard_records.tower_id`
- `hazard_records.reported_by_worker_id`
- `hazard_attachments.uploaded_by_worker_id`
- `work_orders.assigned_worker_id`
- `work_order_feedbacks.submitted_by_worker_id`
- `graph_state_logs.hazard_id`
- `graph_state_logs.work_order_id`

这说明当前数据库设计更强调：

- 历史数据保留
- 弱化主档缺失对历史记录的破坏性

## 11. 现阶段数据库设计结论

一句话总结当前数据库设计：

`这是一个以 PostgreSQL 为核心、融合空间能力、向量检索能力和流程状态追踪能力的输电运维业务数据库，既能承载传统业务交易链路，也为后续智能体编排与知识增强提供了结构基础。`

更具体一点说：

- 业务链条主线已经完整：
  - 线路 -> 杆塔 -> 隐患 -> 工单 -> 反馈
- 空间数据能力已经到位：
  - 杆塔、工人、隐患都可定位
- 知识库能力已经到位：
  - 支持 metadata + vector
- Agent 运行日志已经预留：
  - 但完整编排逻辑尚未彻底落地

## 12. 相关代码入口

- 模型导出：
  - `services/backend/app/models/__init__.py`
- 基础模型：
  - `services/backend/app/models/base.py`
- 枚举：
  - `services/backend/app/models/enums.py`
- 资产域：
  - `services/backend/app/models/transmission.py`
- 人员域：
  - `services/backend/app/models/worker.py`
- 隐患域：
  - `services/backend/app/models/hazard.py`
- 工单域：
  - `services/backend/app/models/work_order.py`
- 知识库：
  - `services/backend/app/models/knowledge.py`
- Agent 状态：
  - `services/backend/app/models/graph.py`
- 扩展初始化：
  - `services/backend/sql/init_extensions.sql`
- 迁移脚本：
  - `services/backend/alembic/versions/20260505_0001_initial_schema.py`
  - `services/backend/alembic/versions/20260505_0002_nullable_set_null_fks.py`
