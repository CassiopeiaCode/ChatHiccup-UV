# 快速启动指南

## 🚀 5 分钟上手

### 第一步：下载模型

```bash
cd voice-chat
uv run python download_models.py
```

等待下载完成（~40M，需要 1-2 分钟）

### 第二步：选择模式

#### 开发模式（推荐开发调试）

```bash
# 终端 1：启动后端
uv run python -m voice_chat.server

# 终端 2：启动前端
cd frontend
npm install  # 首次需要
npm run dev
```

访问：http://localhost:5173

#### 生产模式（一键部署）

```bash
# 构建
uv run python build.py

# 启动
uv run python -m voice_chat.server
```

访问：http://localhost:8000

### 第三步：配置和使用

1. 打开浏览器访问应用
2. 填写配置：
   - LLM API Key
   - API 地址
   - 模型名称
   - 系统提示词
3. 点击"开始对话"
4. 允许麦克风权限
5. 开始说话！

## 📋 命令速查

```bash
# 下载模型
uv run python download_models.py

# 测试后端
uv run python test_backend.py

# 构建项目
uv run python build.py

# 启动后端
uv run python -m voice_chat.server

# 前端开发
cd frontend && npm run dev

# 前端构建
cd frontend && npm run build
```

## 🔧 常见问题

### Q: 模型下载失败？
A: 如果你使用代理下载模型，检查 `MODEL_DOWNLOAD_PROXY` 是否配置正确；否则直接联网下载。

### Q: 前端无法访问？
A: 
- 开发模式：确保运行了 `npm run dev`
- 生产模式：确保运行了 `npm run build`

### Q: 语音识别不工作？
A: 
1. 检查麦克风权限
2. 查看浏览器控制台（F12）
3. 确认模型已加载

### Q: TTS 无声音？
A: 如果你通过代理访问 Edge TTS，检查 `EDGE_TTS_PROXY`、`HTTP_PROXY` 或 `HTTPS_PROXY` 是否配置正确。

## 📚 更多文档

- `README.md` - 项目介绍
- `SETUP.md` - 详细安装指南
- `DEPLOY.md` - 部署指南
- `USAGE.md` - 使用说明

## ✅ 验证清单

- [ ] 模型已下载（`models/` 目录存在）
- [ ] 后端正常启动（访问 http://localhost:8000/api）
- [ ] 前端可访问（开发或生产模式）
- [ ] 麦克风权限已允许
- [ ] LLM API Key 已配置

全部完成？开始使用吧！🎉
