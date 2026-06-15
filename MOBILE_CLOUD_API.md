# Mobile 端与云端接口及数据传输文档

> 文档快照日期：2026-05-14  
> 适用范围：当前 `apps/mobile` 与 `services/backend` 的真实联调接口  
> 结论先行：当前移动端主要通过 `REST + multipart/form-data + WebSocket` 与云端通信，且工作台总览数据是`移动端本地聚合`出来的，不是后端单独提供的 dashboard 接口。

## 1. 通信总览

当前移动端与云端的通信分为三类：

- `JSON REST`
  - 获取工人信息
  - 更新工人状态
  - 上报工人定位
  - 获取杆塔列表
  - 获取工单、隐患、知识库数据
- `multipart/form-data`
  - 上传隐患图片并创建隐患记录
  - 上传工单 after 图片并提交闭环反馈
- `WebSocket`
  - 工人实时接收派单事件

## 2. 当前移动端启动数据流

移动端当前启动顺序大致如下：

1. 加载当前工人资料
2. 建立工人专属 WebSocket 通道
3. 拉取该工人的工单列表
4. 针对每个工单，再补拉对应隐患和杆塔详情
5. 在本地把工人信息 + 工单列表聚合成工作台快照

这意味着：

- 当前没有独立的 `mobile dashboard summary API`
- 移动端工作台是由本地 `dashboardAggregator.ts` 根据已有接口结果计算得到

## 3. 基础配置

## 3.1 API 基址

移动端默认环境变量：

```bash
VITE_API_BASE_URL=http://127.0.0.1:8000/api
VITE_WS_URL=ws://127.0.0.1:8000/ws
VITE_MOCK_ENABLED=false
VITE_WORKER_EMPLOYEE_CODE=WK-001
VITE_EDGE_INFERENCE_ENABLED=true
```

说明：

- 后端实际 API 前缀是 `/api`
- 移动端 service 里的路径写法是 `/workers`、`/work-orders` 这类相对路径
- 拼接后完整地址形如：
  - `http://127.0.0.1:8000/api/workers`
  - `ws://127.0.0.1:8000/ws/workers/{worker_id}`

## 3.2 当前没有鉴权头

当前移动端请求里：

- 没有 `Authorization` 头
- 没有 token 刷新机制
- 也没有签名字段

因此当前联调是`无鉴权模式`。

## 4. 数据传输约定

## 4.1 通用字段约定

- 所有主键 ID：`UUID 字符串`
- 时间字段：`ISO 8601 字符串`
- 经纬度字段：`number`
- 后端枚举：以`小写下划线字符串`返回
- JSON 对象型上下文：
  - `profile`
  - `properties`
  - `edge_raw_result`
  - `weather_context`
  - `fusion_context`
  - `agent_reasoning`
  - `dispatch_context`
  - `metadata`
  - `structured_payload`

## 4.2 JSON 请求规则

移动端 `apiClient.request()` 约定：

- GET 默认不带 body
- 非 GET 请求默认加：

```http
Content-Type: application/json
```

- 查询参数会自动省略：
  - `undefined`
  - `null`
  - 空字符串 `""`

## 4.3 文件上传规则

移动端 `apiClient.upload()` 使用 `uni.uploadFile`：

- 单文件上传：
  - 使用 `filePath + fileFieldName`
- 多文件上传：
  - 使用 `files: [{ name, uri }]`

后端接收方式：

- 隐患上报：单图主文件字段名是 `image`
- 工单反馈：多图字段名是 `after_images`

## 4.4 错误处理规则

移动端对错误响应优先读取：

1. `detail` 字符串
2. `detail[0].msg`
3. `message`
4. 默认 `Request failed with status xxx`

## 4.5 坐标说明

移动端定位来自：

```ts
uni.getLocation({ type: "gcj02", isHighAccuracy: true })
```

所以当前移动端上传到后端的坐标，是`GCJ-02 来源的经纬度值`。  
当前后端没有在接口层做坐标系转换。

## 4.6 端侧视觉推理约定

当前 `apps/mobile` 已新增一层 Android UTS/原生插件，用于单张巡检图片的端侧视觉分类推理。

- 当前启用平台：
  - `Android App`
- 当前不启用平台：
  - `H5`
  - `iOS`（已预留 fallback，但尚未实现原生推理）
- 当前模型运行时：
  - `ONNX Runtime Android`
- 当前移动端直接使用的模型文件：
  - `my_mobilenet_v3_small.onnx`
  - `my_mobilenet_v3_small.onnx.data`
- 当前 `.pth` 文件用途：
  - 仅保留为训练/导出参考，不参与 mobile 运行时推理

当前模型标签来自 `edge_computing_model/mobilenet/main.py` 的 `torchvision.datasets.ImageFolder` 设计。`ImageFolder(root=dataset).classes` 会按数据集子目录名排序，因此端侧必须使用以下 5 类输出顺序：

| class_index | label_id | label_display |
| --- | --- | --- |
| 0 | `channel_risk` | 通道风险 |
| 1 | `fire` | 山火/烟火 |
| 2 | `ice_covered` | 覆冰 |
| 3 | `normal` | 正常巡检画面 |
| 4 | `substation_equipment` | 变电设备 |

当前推理能力边界：

- 仅支持`单图推理`
- 默认对隐患速报页`首张主图`执行推理
- 不做实时视频流巡检
- 推理结果不会单独走新接口，而是并入 `/api/hazards/upload` 的 `raw_edge_result`

当前端侧推理结果统一字段如下：

```json
{
  "visual_label": "channel_risk",
  "visual_label_display": "通道风险",
  "hazard_type": "channel_risk",
  "confidence_score": 0.88,
  "conf": 0.88,
  "title": "通道风险待复核",
  "model_inference": {
    "status": "succeeded",
    "runtime": "onnxruntime-android",
    "model_id": "powerline-scene-classifier-mobilenet-v3-small",
    "model_format": "onnx",
    "latency_ms": 28.4,
    "input_width": 224,
    "input_height": 224,
    "analyzed_at": "2026-05-14T11:20:00.000Z",
    "top_prediction": {
      "class_index": 0,
      "label_id": "channel_risk",
      "label_display": "通道风险",
      "score": 0.88,
      "raw_score": 3.96
    },
    "predictions": [
      {
        "class_index": 0,
        "label_id": "channel_risk",
        "label_display": "通道风险",
        "score": 0.88,
        "raw_score": 3.96
      }
    ]
  }
}
```

说明：

- `visual_label` / `visual_label_display` 是端侧模型真实输出的图像分类标签
- `hazard_type` 是当前 mobile 与 backend 对齐的兼容字段，后端会优先把它用于 `HazardRecord.hazard_type`；当前值等于端侧 top-1 `visual_label`
- `conf` 与 `confidence_score` 同时保留，是为了兼容当前后端 `upload_hazard()` 中的容错解析逻辑
- `title` 会直接进入后端新建隐患记录时的标题初值
- `model_inference` 是结构化推理详情，供后端 Agent、审计与后续分析使用

## 5. 当前真实使用的 REST 接口

下面只列`移动端当前真实调用到`的后端接口。

## 5.1 工人解析与工人资料

### 5.1.1 获取工人列表

- 方法：`GET`
- 路径：`/api/workers`
- 用途：
  - 启动时先拉全量工人列表
  - 根据 `VITE_WORKER_ID` 或 `VITE_WORKER_EMPLOYEE_CODE` 解析当前工人

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `limit` | number | 否 | 当前移动端固定传 `200` |

示例：

```http
GET /api/workers?limit=200
```

响应类型：`BackendWorkerResponse[]`

单项结构：

```json
{
  "id": "uuid",
  "employee_code": "WK-001",
  "name": "张三",
  "team_name": "班组A",
  "role_label": "现场作业人员",
  "specialty": "异物清除",
  "status": "idle",
  "latitude": 30.23,
  "longitude": 120.16,
  "profile": {},
  "last_seen_at": "2026-05-14T08:00:00Z",
  "created_at": "2026-05-14T08:00:00Z",
  "updated_at": "2026-05-14T08:00:00Z"
}
```

### 5.1.2 获取单个工人详情

- 方法：`GET`
- 路径：`/api/workers/{worker_id}`
- 用途：
  - 启动时确定当前工人后拉详情

响应类型：`BackendWorkerResponse`

## 5.2 工人状态同步

### 5.2.1 更新工人状态

- 方法：`PATCH`
- 路径：`/api/workers/{worker_id}/status`
- 用途：
  - 移动端切换个人状态

请求体：

```json
{
  "status": "busy"
}
```

可用状态枚举：

- `idle`
- `busy`
- `rest`
- `offline`

响应类型：`BackendWorkerResponse`

后端副作用：

- 更新工人状态
- 更新时间 `last_seen_at`
- 向 PC 端广播：

```json
{
  "type": "worker_status_changed",
  "payload": {
    "workerId": "uuid",
    "status": "busy"
  }
}
```

说明：

- 这个广播是发给 PC 端的，不是发给工人 WebSocket 通道

## 5.3 工人定位同步

### 5.3.1 上报当前工人位置

- 方法：`POST`
- 路径：`/api/workers/{worker_id}/location`
- 用途：
  - 移动端获取设备定位后，同步到后端
  - 作为后续距离计算和工人最近位置 fallback

请求体：

```json
{
  "latitude": 30.2369,
  "longitude": 120.1664,
  "accuracy_meters": 8.5,
  "speed_kmh": 0,
  "source": "gps"
}
```

字段说明：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `latitude` | number | 是 | 纬度 |
| `longitude` | number | 是 | 经度 |
| `accuracy_meters` | number | 否 | 定位精度 |
| `speed_kmh` | number | 否 | 速度 |
| `source` | string | 否 | 默认 `gps` |

响应类型：`BackendWorkerResponse`

## 5.4 杆塔接口

### 5.4.1 获取杆塔列表

- 方法：`GET`
- 路径：`/api/towers`
- 用途：
  - 附近杆塔页
  - 隐患速报页匹配最近杆塔
  - 本地缓存杆塔数据

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `limit` | number | 否 | 当前移动端固定传 `200` |

示例：

```http
GET /api/towers?limit=200
```

响应类型：`BackendTowerResponse[]`

单项结构：

```json
{
  "id": "uuid",
  "line_id": "uuid",
  "tower_code": "T-104",
  "tower_name": "104号塔",
  "voltage_level": 220,
  "jurisdiction": "滨江班组",
  "latitude": 30.2369,
  "longitude": 120.1664,
  "properties": {},
  "created_at": "2026-05-14T08:00:00Z",
  "updated_at": "2026-05-14T08:00:00Z"
}
```

### 5.4.2 获取单个杆塔详情

- 方法：`GET`
- 路径：`/api/towers/{tower_id}`
- 用途：
  - 工单详情页在本地组装任务数据时补拉杆塔详情

响应类型：`BackendTowerResponse`

## 5.5 隐患上报接口

### 5.5.1 上传隐患并创建隐患记录

- 方法：`POST`
- 路径：`/api/hazards/upload`
- 类型：`multipart/form-data`
- 用途：
  - 隐患速报页提交主图、位置、文字描述和额外上下文

当前移动端发送的表单字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `image` | file | 是 | 当前只上传首张主图 |
| `tower_id` | string(UUID) | 是 | 匹配到的杆塔 ID |
| `lat` | number | 是 | 上报纬度 |
| `lng` | number | 是 | 上报经度 |
| `description` | string | 否 | 现场描述 |
| `reported_by_worker_id` | string(UUID) | 否 | 当前工人 ID |
| `raw_edge_result` | string(JSON) | 否 | 客户端补充上下文，后端按 JSON 解析 |

`raw_edge_result` 当前移动端示例：

```json
{
  "annotationNotes": "",
  "voiceNotePending": true,
  "extraImageCount": 2,
  "clientSource": "mobile_uni_app",
  "coordinateSystem": "gcj02",
  "visual_label": "channel_risk",
  "visual_label_display": "通道风险",
  "hazard_type": "channel_risk",
  "confidence_score": 0.88,
  "conf": 0.88,
  "title": "通道风险待复核",
  "model_inference": {
    "status": "succeeded",
    "runtime": "onnxruntime-android",
    "model_id": "powerline-scene-classifier-mobilenet-v3-small",
    "model_format": "onnx",
    "latency_ms": 28.4,
    "input_width": 224,
    "input_height": 224,
    "analyzed_at": "2026-05-14T11:20:00.000Z",
    "top_prediction": {
      "class_index": 0,
      "label_id": "channel_risk",
      "label_display": "通道风险",
      "score": 0.88,
      "raw_score": 3.96
    },
    "predictions": [
      {
        "class_index": 0,
        "label_id": "channel_risk",
        "label_display": "通道风险",
        "score": 0.88,
        "raw_score": 3.96
      }
    ]
  }
}
```

重要说明：

- 当前移动端虽然支持多图草稿，但真正上传到后端的只有`首张主图`
- 其他图片数量只是通过 `extraImageCount` 作为上下文写进 `raw_edge_result`
- 也就是说，多图隐患上报链路目前还没有完整落地

请求示意：

```text
multipart/form-data
  image=<binary>
  tower_id=<uuid>
  lat=30.2369
  lng=120.1664
  description=现场发现导线上悬挂异物
  reported_by_worker_id=<uuid>
  raw_edge_result={"annotationNotes":"","voiceNotePending":true,"extraImageCount":0,"clientSource":"mobile_uni_app","coordinateSystem":"gcj02","visual_label":"channel_risk","visual_label_display":"通道风险","hazard_type":"channel_risk","confidence_score":0.88,"conf":0.88,"title":"通道风险待复核","model_inference":{"status":"succeeded","runtime":"onnxruntime-android","model_id":"powerline-scene-classifier-mobilenet-v3-small","model_format":"onnx","latency_ms":28.4,"input_width":224,"input_height":224,"analyzed_at":"2026-05-14T11:20:00.000Z","top_prediction":{"class_index":0,"label_id":"channel_risk","label_display":"通道风险","score":0.88,"raw_score":3.96},"predictions":[{"class_index":0,"label_id":"channel_risk","label_display":"通道风险","score":0.88,"raw_score":3.96}]}}
```

响应类型：`BackendHazardUploadResponse`

响应结构：

```json
{
  "status": "success",
  "message": "已接收上报，后台智能分析中",
  "hazard_id": "uuid",
  "image_url": "/static/uploads/hazard-xxx.jpg"
}
```

后端副作用：

- 创建 `HazardRecord`
- 创建 `HazardAttachment`
- 设置初始状态为 `reported`
- 背景任务中把状态推进到 `analyzing`
- 向 PC 端广播 `hazard_analysis_queued`

## 5.6 工单接口

### 5.6.1 获取当前工人的工单列表

- 方法：`GET`
- 路径：`/api/work-orders`
- 用途：
  - 启动时加载工单中心
  - 工作台总览本地聚合

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `assigned_worker_id` | string(UUID) | 是 | 当前工人 ID |
| `limit` | number | 否 | 当前移动端固定传 `200` |

示例：

```http
GET /api/work-orders?assigned_worker_id=<worker_id>&limit=200
```

响应类型：`BackendWorkOrderResponse[]`

单项结构：

```json
{
  "id": "uuid",
  "work_order_code": "WO-001",
  "hazard_id": "uuid",
  "assigned_worker_id": "uuid",
  "title": "清除异物",
  "summary": "请处理某塔位异物隐患",
  "status": "pending_accept",
  "final_risk_level": "high",
  "location_text": "某线路某杆塔",
  "agent_reasoning": {},
  "dispatch_context": {},
  "dispatched_at": "2026-05-14T08:00:00Z",
  "accepted_at": null,
  "started_at": null,
  "due_at": "2026-05-14T12:00:00Z",
  "finished_at": null,
  "closed_at": null,
  "created_at": "2026-05-14T08:00:00Z",
  "updated_at": "2026-05-14T08:00:00Z"
}
```

### 5.6.2 获取单个工单详情

- 方法：`GET`
- 路径：`/api/work-orders/{work_order_id}`
- 用途：
  - 工单详情页打开时
  - WebSocket 收到派单后补拉详情
  - 提交反馈后重新刷新工单状态

响应类型：`BackendWorkOrderResponse`

## 5.7 工单关联补拉接口

工单详情在移动端不是只依赖工单表本身，而是还会补拉以下数据：

### 5.7.1 获取隐患详情

- 方法：`GET`
- 路径：`/api/hazards/{hazard_id}`
- 用途：
  - 给工单拼出隐患等级、图片、天气、诊断上下文等

响应类型：`BackendHazardResponse`

结构示例：

```json
{
  "id": "uuid",
  "tower_id": "uuid",
  "reported_by_worker_id": "uuid",
  "source": "edge_detection",
  "status": "dispatched",
  "title": "鸟巢隐患",
  "description": "导线附近有鸟巢",
  "hazard_type": "bird_nest",
  "risk_level": "high",
  "confidence_score": 0.94,
  "latitude": 30.2369,
  "longitude": 120.1664,
  "primary_image_url": "/static/uploads/hazard-xxx.jpg",
  "edge_raw_result": {},
  "weather_context": {},
  "fusion_context": {},
  "captured_at": "2026-05-14T08:00:00Z",
  "created_at": "2026-05-14T08:00:00Z",
  "updated_at": "2026-05-14T08:00:00Z"
}
```

## 5.8 工单反馈接口

### 5.8.1 提交工单闭环反馈

- 方法：`POST`
- 路径：`/api/work-orders/{work_order_id}/feedback`
- 类型：`multipart/form-data`
- 用途：
  - 上传 after 图片
  - 提交处置动作、备注、是否请求支援

当前移动端发送的字段：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `action_type` | string | 是 | 处置动作 |
| `remark` | string | 否 | 备注 |
| `assistance_requested` | boolean | 否 | 是否请求支援 |
| `submitted_by_worker_id` | string(UUID) | 否 | 当前工人 ID |
| `structured_payload` | string(JSON) | 否 | 客户端结构化上下文 |
| `after_images` | file[] | 否 | after 图片数组 |

当前移动端动作枚举：

- `cleared`
- `reinforced`
- `isolated`
- `monitoring`
- `other`

当前移动端 `structured_payload` 示例：

```json
{
  "before_images": [
    "https://.../before.jpg"
  ],
  "after_images_preview": [
    "file:///local/after1.jpg"
  ],
  "action_type": "cleared",
  "assistance_requested": false,
  "client_source": "mobile_uni_app",
  "submitted_at": "2026-05-14T10:30:00.000Z"
}
```

请求示意：

```text
multipart/form-data
  action_type=cleared
  remark=已清除异物并复拍
  assistance_requested=false
  submitted_by_worker_id=<uuid>
  structured_payload={"before_images":["..."],"after_images_preview":["file:///..."],"action_type":"cleared","assistance_requested":false,"client_source":"mobile_uni_app","submitted_at":"..."}
  after_images=<binary file 1>
  after_images=<binary file 2>
```

响应类型：`BackendWorkOrderFeedbackResponse`

响应结构：

```json
{
  "id": "uuid",
  "work_order_id": "uuid",
  "submitted_by_worker_id": "uuid",
  "action_type": "cleared",
  "remark": "已处理",
  "assistance_requested": false,
  "review_status": "submitted",
  "review_comment": null,
  "structured_payload": {},
  "reviewed_at": null,
  "created_at": "2026-05-14T10:30:00Z",
  "updated_at": "2026-05-14T10:30:00Z"
}
```

后端副作用：

- 创建 `WorkOrderFeedback`
- 保存 `after_images`
- 将工单状态更新为 `pending_review`
- 向 PC 端广播：

```json
{
  "type": "work_order_feedback_submitted",
  "payload": {
    "workOrderId": "uuid",
    "feedbackId": "uuid"
  }
}
```

移动端后续动作：

- 不直接使用这个反馈响应体做 UI 渲染
- 会再次请求 `GET /api/work-orders/{id}`
- 再在本地重建任务对象

## 5.9 知识库接口

### 5.9.1 搜索知识库

- 方法：`GET`
- 路径：`/api/knowledge`
- 用途：
  - 知识检索页
  - 按关键字返回知识条目列表

请求参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `q` | string | 否 | 检索关键字 |
| `is_active` | boolean | 否 | 当前移动端固定传 `true` |
| `limit` | number | 否 | 当前移动端固定传 `20` |

示例：

```http
GET /api/knowledge?q=鸟巢&is_active=true&limit=20
```

响应类型：`BackendKnowledgeResponse[]`

单项结构：

```json
{
  "id": "uuid",
  "category": "sop",
  "title": "鸟巢隐患处置 SOP",
  "content_chunk": "......",
  "metadata": {
    "hazard_type": "bird_nest",
    "voltage": 220
  },
  "source_uri": "seed://sop/bird-nest",
  "source_version": "2026-demo",
  "is_active": true,
  "created_at": "2026-05-14T08:00:00Z",
  "updated_at": "2026-05-14T08:00:00Z"
}
```

重要说明：

- 后端只返回知识条目列表
- 移动端页面里看到的“Agent 摘要答复”是客户端本地拼出来的，不是后端返回的 LLM 总结

## 6. 当前真实使用的 WebSocket 接口

## 6.1 工人实时通道

- 路径：`/ws/workers/{worker_id}`
- 完整示例：

```text
ws://127.0.0.1:8000/ws/workers/<worker_id>
```

当前连接特征：

- 无鉴权
- 服务端 accept 后保持长连接
- 客户端目前没有主动发送业务消息

## 6.2 当前已处理的服务端消息

当前移动端代码里真正处理的只有一种：

### `work_order_assigned`

服务端消息格式：

```json
{
  "type": "work_order_assigned",
  "payload": {
    "workOrderId": "uuid"
  }
}
```

客户端收到后的处理：

1. 取出 `workOrderId`
2. 调用 `GET /api/work-orders/{workOrderId}`
3. 再补拉：
   - `GET /api/hazards/{hazard_id}`
   - `GET /api/towers/{tower_id}`
4. 本地组装成 `DispatchTask`
5. 向前端 store 派发本地事件 `urgent-task-assigned`

## 6.3 当前未消费的后端事件

后端还会广播一些事件，但当前移动端工人通道并没有实际消费这些：

- `hazard_analysis_queued`
- `worker_status_changed`
- `work_order_created`
- `work_order_feedback_submitted`

其中：

- 这些主要发给 PC 端
- 移动端当前 WebSocket 逻辑只认 `work_order_assigned`

## 7. 后端原始模型到移动端页面模型的映射

## 7.1 `BackendWorkerResponse -> WorkerProfile`

关键映射规则：

- `employee_code -> employeeId`
- `team_name -> teamName`
- `role_label -> roleLabel`
- `last_seen_at -> lastSeenAt`
- `profile.avatarLabel` 优先作为头像标签
- `profile.shiftLabel` 优先作为班次标签
- `metrics` 不是后端直接给的完整业务统计，而是客户端结合任务数据再加工

## 7.2 `BackendTowerResponse -> NearbyTower`

关键映射规则：

- `tower_code -> code`
- `tower_name -> name`
- `jurisdiction -> jurisdiction`
- `distanceKm`：客户端根据当前定位和塔位坐标本地计算
- `status`：客户端根据距离划分
  - `<= 1km` -> `urgent`
  - `<= 2.5km` -> `attention`
  - 其他 -> `normal`

## 7.3 `BackendKnowledgeResponse -> KnowledgeResult`

关键映射规则：

- `content_chunk -> summary`
- `metadata` 里的字符串/数字值会被抽成前端展示用 `tags`
- 若 `metadata` 无可用值，则退回使用 `category`
- “摘要回答”由客户端本地生成，不来自后端

## 7.4 `WorkOrder + Hazard + Tower -> DispatchTask`

当前任务详情不是单接口返回，而是客户端把三份数据拼起来。

核心映射规则：

| 移动端字段 | 来源 |
| --- | --- |
| `id` | `workOrder.id` |
| `hazardId` | `workOrder.hazard_id` |
| `towerId` | `tower.id` 或 `hazard.tower_id` |
| `level` | `hazard.risk_level` 优先，否则 `workOrder.final_risk_level` |
| `status` | `workOrder.status` 映射后得到 |
| `towerCode` | `tower.tower_code` |
| `towerName` | `tower.tower_name` 或 `workOrder.location_text` |
| `locationText` | `workOrder.location_text` |
| `beforeImages` | `hazard.primary_image_url`，没有则使用本地占位图 |
| `weatherHint` | 从 `hazard.weather_context` 提取 |
| `agentSuggestion` | 从 `workOrder.agent_reasoning` 和 `dispatch_context` 提取 |
| `guidance` | `dispatch_context.dispatch_reason` 优先，否则 `location_text` |

状态映射规则：

- `closed` / `cancelled` -> 前端 `completed`
- `reopened` -> 前端 `in_progress`
- 其他状态保持原值

## 8. 当前接口层的几个关键限制

## 8.1 隐患上报还不是完整多图上传

当前隐患草稿支持多图，但后端真实接收到的只有：

- 1 张主图 `image`
- 额外图片数量描述 `extraImageCount`

这意味着：

- 多图隐患证据链还没真正打通

## 8.1.1 端侧视觉推理当前也是单图模式

虽然隐患草稿支持多图，但当前端侧视觉模型只会对`首张主图`执行分类推理：

- 端侧推理不会遍历所有图片
- 推理结果只会跟随首张主图一起写入 `raw_edge_result`
- 后续如果要升级多图融合或多张投票，需要单独扩展 mobile 端推理编排逻辑

## 8.2 知识页摘要不是后端生成

当前知识检索页虽然显示了类似“Agent 回答”的内容，但本质上：

- 后端只返回知识条目列表
- 摘要是前端根据查询词和返回条目本地拼接的文案

## 8.3 移动端工作台没有专门聚合接口

当前工作台快照来自本地聚合，不是后端直接返回：

- 工人信息
- 工单列表
- 本地计算的告警摘要
- 本地计算的绩效指标

这会导致：

- 接口调用次数偏多
- 工单列表页需要继续补拉隐患和杆塔详情

## 8.4 WebSocket 当前能力偏窄

当前工人 WebSocket 实时能力主要只有：

- 接收派单

其他更多状态变化仍主要依赖 REST 刷新或本地状态维护。

## 8.5 端侧视觉插件需要 Android 原生运行环境

当前端侧视觉推理层基于 `UTS + Kotlin + ONNX Runtime Android`：

- `H5` 预览页只会显示“当前平台不支持端侧推理”的降级提示
- 真机运行和云打包前，需要确保模型文件已同步到 `uni_modules/pm-vision-inference/utssdk/app-android/assets/models`
- 如引入新的 `.onnx` 导出文件，需同步替换插件 assets 中的模型资源

## 9. 建议的后续接口优化方向

如果后面要继续演进，这几个方向收益最大：

- 增加移动端专用 dashboard 聚合接口
- 隐患上报支持真正的多图/标注/语音附件上传
- 为工人 WebSocket 增加更多事件类型
  - 工单状态变更
  - 审核结果
  - 支援确认
- 知识检索改成后端直接返回结构化问答摘要
- 增加鉴权与角色权限

## 10. 相关代码入口

- 移动端 API 客户端：
  - `apps/mobile/src/services/apiClient.ts`
- 工人接口封装：
  - `apps/mobile/src/services/workerService.ts`
- 工单接口封装：
  - `apps/mobile/src/services/taskService.ts`
- 隐患上报接口封装：
  - `apps/mobile/src/services/hazardService.ts`
- 知识库接口封装：
  - `apps/mobile/src/services/knowledgeService.ts`
- 定位与杆塔接口封装：
  - `apps/mobile/src/services/locationService.ts`
- WebSocket 封装：
  - `apps/mobile/src/services/socketService.ts`
- 端侧视觉推理服务：
  - `apps/mobile/src/services/visionInferenceService.ts`
- 端侧视觉模型配置：
  - `apps/mobile/src/config/vision.ts`
- Android UTS 原生插件：
  - `apps/mobile/uni_modules/pm-vision-inference`
- 客户端 DTO：
  - `apps/mobile/src/types/backend.ts`
  - `apps/mobile/src/types/domain.ts`
- 后端 Schema：
  - `services/backend/app/schemas/domain.py`
- 后端接口实现：
  - `services/backend/app/api/endpoints.py`
  - `services/backend/app/api/websocket.py`
