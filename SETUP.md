# 安装和设置指南

## 一、下载模型文件

模型文件需要先下载到后端，前端从后端加载。

### 1. 下载模型

```bash
cd voice-chat
uv run python download_models.py
```

**下载内容：**
- Whisper tiny 模型：~39M（语音识别）
- Silero VAD 模型：~1.5M（语音检测）
- 总计：~40M

**代理配置：**
- 模型下载支持可选代理：`MODEL_DOWNLOAD_PROXY`
- TTS 支持可选代理：`EDGE_TTS_PROXY`

### 2. 验证下载

下载完成后会显示：

```
目录结构:

silero-vad/
  onnx\model.onnx (2.1 MB)

whisper-tiny/
  config.json (0.0 MB)
  generation_config.json (0.0 MB)
  preprocessor_config.json (0.0 MB)
  tokenizer.json (2.4 MB)
  onnx\decoder_model_merged_quantized.onnx (29.3 MB)
  onnx\encoder_model_quantized.onnx (9.7 MB)
```

## 二、启动服务

### 1. 启动后端

```bash
cd voice-chat
uv run python -m voice_chat.server
```

后端会：
- 启动 TTS 代理服务（端口 8000）
- 提供模型文件服务（`/models/` 路径）
- 如有需要，可通过 `EDGE_TTS_PROXY` 访问 Edge TTS

### 2. 启动前端

```bash
cd frontend
npm install  # 首次需要安装依赖
npm run dev
```

前端会：
- 启动开发服务器（端口 5173）
- 从后端加载模型文件

### 3. 访问应用

打开浏览器访问：http://localhost:5173

## 三、配置说明

### 后端配置

在 `src/voice_chat/server.py` 中：

```python
# TTS 代理
EDGE_TTS_PROXY = "http://127.0.0.1:7890"

# 模型目录
MODELS_DIR = Path("models")
```

### 前端配置

在 `frontend/src/modules/asr.ts` 中：

```typescript
// 模型加载地址
env.remoteURL = 'http://localhost:8000/models/'
env.remotePathTemplate = '{model}/{file}'
```

在 `frontend/src/modules/vad.ts` 中：

```typescript
// VAD 模型地址
const modelUrl = 'http://localhost:8000/models/silero-vad/onnx/model.onnx'
```

## 四、使用流程

1. **填写配置**
   - LLM API Key
   - LLM API 地址
   - 模型名称
   - 系统提示词
   - 语音参数（可选）

2. **点击"开始对话"**
   - 系统会从后端加载模型
   - 首次加载需要几秒钟
   - 浏览器会缓存模型，后续秒开

3. **开始说话**
   - 直接说话，系统自动检测
   - 停顿约 1 秒后自动识别
   - 机器人回复时可以打断

## 五、故障排除

### 问题 1：模型下载失败

**症状**：`download_models.py` 报错

**解决**：
1. 如果使用代理下载模型，检查 `MODEL_DOWNLOAD_PROXY` 是否可用
2. 检查网络连接
3. 查看错误信息，可能是 HuggingFace 访问问题

### 问题 2：后端启动失败

**症状**：`uv run python -m voice_chat.server` 报错

**解决**：
1. 确认模型文件已下载（`models/` 目录存在）
2. 检查端口 8000 是否被占用
3. 查看错误日志

### 问题 3：前端加载模型失败

**症状**：浏览器控制台报错 "模型加载失败"

**解决**：
1. 确认后端正常运行（访问 http://localhost:8000）
2. 检查模型文件服务（访问 http://localhost:8000/models/whisper-tiny/config.json）
3. 查看浏览器控制台详细错误

### 问题 4：语音识别不准确

**解决**：
1. 确保环境安静
2. 说话清晰，不要太快
3. 调整 VAD 参数（`frontend/src/modules/vad.ts`）
4. 考虑升级到 whisper-base 模型（需要重新下载）

### 问题 5：TTS 无声音

**解决**：
1. 确认后端正常运行
2. 如果通过代理访问 TTS，检查 `EDGE_TTS_PROXY` 是否可用
3. 测试 TTS 接口：`curl "http://localhost:8000/tts?text=测试" -o test.mp3`
4. 查看后端日志

## 六、代理说明

项目使用两个不同的代理：

### 模型下载代理
- 环境变量：`MODEL_DOWNLOAD_PROXY`
- 用途：下载 HuggingFace 模型文件
- 使用场景：运行 `download_models.py`

### TTS 代理
- 环境变量：`EDGE_TTS_PROXY`
- 用途：访问 Edge TTS 服务
- 使用场景：后端运行时

## 七、目录结构

```
voice-chat/
├── models/                    # 模型文件（下载后生成）
│   ├── whisper-tiny/
│   │   ├── onnx/
│   │   │   ├── decoder_model_merged_quantized.onnx
│   │   │   └── encoder_model_quantized.onnx
│   │   ├── config.json
│   │   ├── tokenizer.json
│   │   └── ...
│   └── silero-vad/
│       └── onnx/
│           └── model.onnx
├── src/voice_chat/
│   └── server.py             # 后端服务
├── frontend/
│   └── src/
│       └── modules/
│           ├── asr.ts        # Whisper ASR
│           ├── vad.ts        # Silero VAD
│           ├── llm.ts        # LLM 客户端
│           └── tts.ts        # TTS 播放器
├── download_models.py        # 模型下载脚本
└── README.md
```

## 八、性能优化

### 减少首次加载时间
- 模型已在后端，前端加载很快
- 浏览器会缓存模型文件
- 后续启动几乎瞬间完成

### 提高识别准确率
- 使用更大的模型（whisper-base）
- 调整 VAD 参数
- 确保环境安静

### 降低延迟
- VAD 使用 20ms 帧处理
- TTS 使用流式输出
- 可以打断机器人说话

## 九、常见命令

```bash
# 下载模型
uv run python download_models.py

# 启动后端
uv run python -m voice_chat.server

# 启动前端
cd frontend && npm run dev

# 测试后端
curl http://localhost:8000/

# 测试模型文件
curl http://localhost:8000/models/whisper-tiny/config.json

# 测试 TTS
curl "http://localhost:8000/tts?text=你好" -o test.mp3
```
