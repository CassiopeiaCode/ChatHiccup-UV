# 使用说明

## 快速启动

### 方式一：使用启动脚本（推荐）

双击 `start.bat`，会自动启动后端和前端。

### 方式二：手动启动

**终端 1 - 启动后端：**
```bash
cd voice-chat
uv run python -m voice_chat.server
```

**终端 2 - 启动前端：**
```bash
cd voice-chat/frontend
npm run dev
```

## 配置说明

### 1. LLM 配置

#### OpenAI
- API Key: 从 https://platform.openai.com/api-keys 获取
- API 地址: `https://api.openai.com/v1/chat/completions`
- 模型: `gpt-3.5-turbo` 或 `gpt-4`

#### 国内大模型示例

**通义千问（阿里云）**
- API Key: 从阿里云控制台获取
- API 地址: `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions`
- 模型: `qwen-turbo` 或 `qwen-plus`

**文心一言（百度）**
- API Key: 从百度智能云获取
- API 地址: 需要先获取 access_token，然后使用对应接口
- 模型: `ERNIE-Bot` 或 `ERNIE-Bot-turbo`

**智谱 AI**
- API Key: 从智谱 AI 开放平台获取
- API 地址: `https://open.bigmodel.cn/api/paas/v4/chat/completions`
- 模型: `glm-4` 或 `glm-3-turbo`

### 2. TTS 配置

默认使用本地后端 `http://localhost:8000`，无需额外配置。

**可用语音：**
- `zh-CN-XiaoxiaoNeural`: 晓晓（女声，温柔）- 推荐日常对话
- `zh-CN-YunxiNeural`: 云希（男声，沉稳）- 推荐专业场景
- `zh-CN-YunyangNeural`: 云扬（男声，新闻播报风格）
- `zh-CN-XiaoyiNeural`: 晓伊（女声，活泼）- 推荐轻松场景

### 3. 系统提示词示例

**友好助手：**
```
你是一个友好、专业的AI语音助手。请用简洁、口语化的方式回答问题。
```

**专业客服：**
```
你是一个专业的客服助手，负责解答用户问题。请保持礼貌、耐心，用清晰简洁的语言回答。
```

**英语老师：**
```
你是一个英语老师，帮助用户练习英语口语。请用简单的英语回答，并在必要时提供中文解释。
```

## 使用流程

1. **填写配置**：在页面上填写 LLM API Key 等配置信息
2. **点击"开始对话"**：系统会请求麦克风权限
3. **开始说话**：系统会自动检测你的语音
4. **等待响应**：说完后停顿约 1 秒，系统会自动识别并回复
5. **打断功能**：在机器人说话时，你可以直接开口打断

## 常见问题

### Q: 麦克风权限被拒绝怎么办？
A: 在浏览器地址栏左侧点击锁图标，允许麦克风权限。建议使用 HTTPS 或 localhost。

### Q: 识别不准确怎么办？
A: 
- 确保环境安静
- 说话清晰，不要太快
- 调整 VAD 参数（在 `frontend/src/modules/vad.ts` 中）

### Q: 机器人响应太慢？
A: 
- 使用更快的 LLM 模型（如 `gpt-3.5-turbo`）
- 减少系统提示词长度
- 检查网络连接

### Q: TTS 无声音？
A: 
- 确认后端正常运行（访问 http://localhost:8000 应该看到 API 文档）
- 检查浏览器控制台是否有错误
- 尝试播放测试音频：`uv run python test_backend.py`

### Q: 如何调整说话结束的等待时间？
A: 在 `frontend/src/modules/vad.ts` 中修改：
```typescript
private readonly END_FRAMES = 45  // 默认 900ms，可以改小（如 30 = 600ms）
```

### Q: 支持英文吗？
A: 支持！只需：
1. 在系统提示词中说明使用英文
2. 选择英文语音（需要修改代码添加英文语音选项）
3. VAD 和 ASR 都支持多语言

## 性能优化建议

### 降低延迟
1. 使用更快的 LLM API（或本地部署）
2. 减少 VAD 的 `END_FRAMES`（但可能导致误判）
3. 使用流式 LLM 响应（需要修改代码）

### 提高识别准确率
1. 使用更大的 Whisper 模型（需要安装 `@xenova/transformers`）
2. 调整 VAD 阈值
3. 使用外部麦克风（降噪效果更好）

### 节省 API 费用
1. 使用更便宜的模型
2. 限制对话历史长度（默认保留 10 轮）
3. 优化系统提示词长度

## 高级功能（待实现）

- [ ] 长期记忆（IndexedDB）
- [ ] 流式 LLM 响应
- [ ] 多语言切换
- [ ] 语音情感分析
- [ ] 对话导出
- [ ] 自定义唤醒词

## 技术支持

遇到问题？
1. 查看浏览器控制台（F12）的错误信息
2. 查看后端日志
3. 参考 README.md 中的技术文档
