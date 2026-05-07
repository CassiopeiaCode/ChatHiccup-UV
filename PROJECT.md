# 项目说明

## 项目结构

```
voice-chat/
├── src/voice_chat/
│   └── server.py           # FastAPI 后端服务（Edge TTS 代理）
├── frontend/
│   ├── src/
│   │   ├── App.vue         # 主 Vue 组件
│   │   ├── main.ts         # Vue 入口
│   │   └── modules/        # 核心模块
│   │       ├── audio.ts    # 音频采集（麦克风）
│   │       ├── vad.ts      # 语音活动检测
│   │       ├── asr.ts      # 语音识别（Whisper）
│   │       ├── llm.ts      # LLM 客户端
│   │       └── tts.ts      # TTS 播放器
│   ├── index.html
│   ├── vite.config.ts
│   └── package.json
├── cache/audio/            # TTS 音频缓存目录
├── test_backend.py         # 后端测试脚本
├── start.bat               # Windows 启动脚本
├── README.md               # 项目文档
├── USAGE.md                # 使用说明
└── pyproject.toml          # Python 依赖配置
```

## 技术架构

### 数据流

```
用户说话
  ↓
[麦克风采集] (audio.ts)
  ↓ Float32Array (16kHz PCM)
[VAD 检测] (vad.ts)
  ↓ 检测到说话结束
[ASR 识别] (asr.ts - Whisper)
  ↓ 文本
[LLM 对话] (llm.ts)
  ↓ 响应文本
[TTS 合成] (tts.ts → server.py)
  ↓ 音频流
[播放器] (HTMLAudioElement)
  ↓
用户听到回复
```

### 后端特性（参考 tts_engine.py）

1. **缓存机制**
   - 使用 MD5 哈希生成缓存键
   - 缓存有效期 30 天
   - 自动清理过期缓存
   - 支持查看缓存统计

2. **参数控制**
   - 语音选择（voice）
   - 语速调整（rate: -50% 到 +100%）
   - 音量调整（volume: -50% 到 +50%）
   - 音调调整（pitch: -50Hz 到 +50Hz）

3. **API 端点**
   - `GET /tts`: 带缓存的 TTS（推荐）
   - `GET /tts/stream`: 流式 TTS（低延迟，无缓存）
   - `GET /voices`: 获取可用语音列表
   - `GET /cache/stats`: 查看缓存统计
   - `POST /cache/clear`: 清除所有缓存

### 前端特性

1. **VAD（语音活动检测）**
   - 电话式参数：200ms 开始，900ms 结束
   - 简单能量检测（临时方案）
   - 待升级：Silero VAD ONNX

2. **ASR（语音识别）**
   - 目标：Transformers.js + Whisper ONNX
   - 当前：占位实现（需要安装依赖）
   - 支持中英文

3. **LLM（对话）**
   - OpenAI 兼容接口
   - 支持流式响应（代码已实现）
   - 保留最近 10 轮对话

4. **TTS（语音合成）**
   - Edge TTS 高质量中文语音
   - 支持缓存（加速重复内容）
   - 可调语速、音量

5. **Barge-in（打断）**
   - 用户说话时自动停止播放
   - 电话式交互体验

## 依赖说明

### 后端依赖
```toml
[project]
dependencies = [
    "fastapi>=0.128.0",
    "uvicorn>=0.40.0",
    "edge-tts>=7.2.7",
]
```

### 前端依赖
```json
{
  "dependencies": {
    "vue": "^3.5.13"
  },
  "devDependencies": {
    "@vitejs/plugin-vue": "^5.2.1",
    "typescript": "~5.7.2",
    "vite": "^6.0.11",
    "vue-tsc": "^2.2.0"
  }
}
```

### 待安装（完整功能）
```bash
# Whisper 和 VAD 模型
npm install @xenova/transformers onnxruntime-web
```

## 配置说明

### 后端配置

在 `server.py` 中可调整：

```python
CACHE_DIR = Path("cache/audio")  # 缓存目录
CACHE_DAYS = 30                  # 缓存有效期
```

### 前端配置

在 `vad.ts` 中可调整 VAD 参数：

```typescript
private readonly START_FRAMES = 10   // 200ms 连续有声才算开始
private readonly END_FRAMES = 45     // 900ms 连续静音才算结束
private readonly SPEECH_THRESHOLD = 0.5  // 语音检测阈值
```

## 开发计划

### Phase 1: 基础功能 ✅
- [x] 后端 Edge TTS 代理
- [x] 前端 Vue 界面
- [x] 音频采集
- [x] 简单 VAD
- [x] LLM 集成
- [x] TTS 播放
- [x] 缓存机制

### Phase 2: 完整 ASR/VAD 🚧
- [ ] 安装 @xenova/transformers
- [ ] 集成 Whisper ONNX
- [ ] 集成 Silero VAD ONNX
- [ ] 实时转录显示

### Phase 3: 高级功能 📋
- [ ] IndexedDB 长期记忆
- [ ] 流式 LLM 响应
- [ ] 多语言支持
- [ ] 语音情感分析
- [ ] 对话导出
- [ ] 移动端适配

## 性能优化

### 缓存策略
- 相同文本+参数的 TTS 请求直接返回缓存
- 减少 Edge TTS API 调用
- 加快响应速度

### 延迟优化
- 使用 ScriptProcessor（兼容性好）
- VAD 实时检测（20ms 帧）
- 可选流式 TTS（`/tts/stream`）

### 内存管理
- 自动清理过期缓存
- 音频数据及时释放
- 对话历史限制 10 轮

## 测试

### 后端测试
```bash
# 测试 TTS 功能
uv run python test_backend.py

# 测试 API
curl http://localhost:8000/
curl http://localhost:8000/cache/stats
curl "http://localhost:8000/tts?text=你好&voice=zh-CN-XiaoxiaoNeural" -o test.mp3
```

### 前端测试
```bash
cd frontend
npm run dev
# 在浏览器中打开 http://localhost:5173
```

## 常见问题

### 1. 依赖安装失败
**问题**: `npm install` 时 sharp 依赖超时

**解决**:
```bash
npm install --no-optional
# 或使用国内镜像
npm config set registry https://registry.npmmirror.com
```

### 2. Whisper 模型未加载
**问题**: ASR 提示需要安装依赖

**解决**:
```bash
cd frontend
npm install @xenova/transformers --legacy-peer-deps
```

### 3. 缓存占用空间过大
**解决**:
```bash
# 查看缓存统计
curl http://localhost:8000/cache/stats

# 清除缓存
curl -X POST http://localhost:8000/cache/clear
```

## 参考资料

- [Edge TTS](https://github.com/rany2/edge-tts)
- [Transformers.js](https://huggingface.co/docs/transformers.js)
- [Silero VAD](https://github.com/snakers4/silero-vad)
- [FastAPI](https://fastapi.tiangolo.com/)
- [Vue 3](https://vuejs.org/)
