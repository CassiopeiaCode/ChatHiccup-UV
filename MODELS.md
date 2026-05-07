# 模型说明

## 前端需要的两个模型

### 1. Whisper 模型（ASR 语音识别）

**用途**：将语音转换为文字

**模型选择**：
- `whisper-tiny`：~39M，最快，准确率较低（推荐开发测试）
- `whisper-base`：~74M，平衡，准确率中等（推荐生产使用）
- `whisper-small`：~244M，较慢，准确率高

**下载方式**：
- ✅ **自动下载**：首次运行时自动从 HuggingFace 下载
- 📦 **缓存位置**：浏览器 IndexedDB（`transformers-cache`）
- 🌐 **下载源**：https://huggingface.co/Xenova/whisper-tiny

**修改模型**：
在 `frontend/src/modules/asr.ts` 中修改：
```typescript
private modelName = 'Xenova/whisper-tiny'  // 改为 whisper-base 或 whisper-small
```

### 2. Silero VAD 模型（语音活动检测）

**用途**：检测用户是否在说话

**模型信息**：
- 大小：~1.5M
- 类型：ONNX 格式
- 语言：语言无关（支持所有语言）

**下载方式**：
- ✅ **自动下载**：首次运行时自动从 HuggingFace 下载
- 📦 **缓存位置**：浏览器缓存
- 🌐 **下载源**：https://huggingface.co/onnx-community/silero-vad

**降级方案**：
如果 VAD 模型加载失败，会自动降级到简单能量检测（RMS）

## 首次启动流程

1. **启动前端**
   ```bash
   cd frontend
   npm run dev
   ```

2. **打开浏览器**
   访问 http://localhost:5173

3. **点击"开始对话"**
   - 系统会开始下载模型
   - 浏览器控制台会显示下载进度
   - 首次下载需要 1-3 分钟（取决于网络速度）

4. **下载进度示例**
   ```
   正在加载 Whisper 模型: Xenova/whisper-tiny...
   首次加载会从 HuggingFace 下载模型，请耐心等待...
   下载进度: onnx/model.onnx - 45%
   下载进度: onnx/model.onnx - 89%
   ✓ onnx/model.onnx 下载完成
   ✓ Whisper 模型加载完成！
   
   正在加载 Silero VAD 模型...
   ✓ Silero VAD 模型加载完成！
   ```

5. **后续启动**
   - 模型已缓存，秒开！
   - 无需重新下载

## 模型缓存管理

### 查看缓存
打开浏览器开发者工具（F12）：
- Chrome/Edge：Application → Storage → IndexedDB → `transformers-cache`
- Firefox：Storage → IndexedDB → `transformers-cache`

### 清除缓存
如果模型损坏或需要重新下载：
1. 打开开发者工具（F12）
2. Application → Storage → IndexedDB
3. 右键 `transformers-cache` → Delete
4. 刷新页面重新下载

### 缓存大小
- Whisper tiny: ~39M
- Whisper base: ~74M
- Silero VAD: ~1.5M
- 总计：~40-75M（取决于选择的 Whisper 模型）

## 网络问题

### 国内访问 HuggingFace 慢？

**方案 1：使用镜像站**
修改 `frontend/src/modules/asr.ts`：
```typescript
// 使用 HuggingFace 镜像
this.pipeline = await pipeline(
  'automatic-speech-recognition',
  this.modelName,
  {
    // 添加镜像配置
    // 注意：需要 transformers.js 支持
  }
)
```

**方案 2：手动下载模型**
1. 从 HuggingFace 下载模型文件
2. 放到本地服务器
3. 修改代码指向本地路径

**方案 3：使用代理**
- 浏览器设置代理
- 或使用 VPN

## 模型性能对比

| 模型 | 大小 | 速度 | 准确率 | 推荐场景 |
|------|------|------|--------|----------|
| whisper-tiny | 39M | 最快 | 中等 | 开发测试 |
| whisper-base | 74M | 快 | 良好 | 生产使用 |
| whisper-small | 244M | 中等 | 很好 | 高准确率需求 |

## 常见问题

### Q: 模型下载失败？
A: 
1. 检查网络连接
2. 查看浏览器控制台错误信息
3. 尝试清除缓存重新下载
4. 考虑使用代理或镜像

### Q: 模型加载很慢？
A: 
1. 首次下载需要时间，请耐心等待
2. 后续启动会使用缓存，很快
3. 可以选择更小的 whisper-tiny 模型

### Q: 识别准确率不高？
A: 
1. 升级到 whisper-base 或 whisper-small
2. 确保环境安静
3. 说话清晰，不要太快

### Q: VAD 检测不准？
A: 
1. 调整 `vad.ts` 中的阈值参数
2. 确保 Silero VAD 模型加载成功
3. 检查麦克风质量

### Q: 浏览器兼容性？
A: 
- Chrome/Edge: ✅ 完全支持
- Firefox: ✅ 完全支持
- Safari: ⚠️ 部分支持（ONNX Runtime 可能有问题）
- 移动浏览器: ⚠️ 性能可能较差

## 技术细节

### Whisper 模型格式
- 原始格式：PyTorch
- 转换格式：ONNX（量化）
- 运行环境：浏览器 WASM

### Silero VAD 架构
- 类型：LSTM 神经网络
- 输入：16kHz PCM 音频（512 samples）
- 输出：语音概率（0-1）
- 状态：有状态模型（需要保持 h, c）

### 性能优化
- 使用量化模型（减少大小）
- WASM 加速
- 浏览器缓存
- 分块处理长音频
