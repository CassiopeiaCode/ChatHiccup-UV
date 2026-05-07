# 部署指南

## 开发模式

### 方式一：前后端分离（推荐开发）

**后端：**
```bash
cd voice-chat
uv run python -m voice_chat.server
# 访问: http://localhost:8000/api
```

**前端：**
```bash
cd frontend
npm run dev
# 访问: http://localhost:5173
```

### 方式二：后端提供前端（需先构建）

```bash
# 1. 构建前端
cd frontend
npm run build

# 2. 启动后端（会自动提供前端）
cd ..
uv run python -m voice_chat.server
# 访问: http://localhost:8000
```

## 生产模式

### 一键构建

```bash
cd voice-chat

# 1. 下载模型（首次）
uv run python download_models.py

# 2. 构建项目
uv run python build.py

# 3. 启动服务
uv run python -m voice_chat.server
```

访问: http://localhost:8000

### 手动构建

```bash
# 1. 确保模型已下载
ls models/whisper-tiny/onnx/
ls models/silero-vad/onnx/

# 2. 安装前端依赖
cd frontend
npm install

# 3. 构建前端
npm run build
# 输出到: frontend/dist/

# 4. 启动后端
cd ..
uv run python -m voice_chat.server
```

## 目录结构

```
voice-chat/
├── models/                    # 模型文件
│   ├── whisper-tiny/
│   └── silero-vad/
├── frontend/
│   ├── src/                   # 源代码
│   ├── dist/                  # 构建输出（生产）
│   └── package.json
├── src/voice_chat/
│   └── server.py             # 后端服务
├── download_models.py        # 下载模型
└── build.py                  # 构建脚本
```

## 服务说明

### 后端服务（端口 8000）

**API 端点：**
- `GET /api` - API 信息
- `GET /tts` - 文本转语音
- `GET /voices` - 语音列表
- `GET /models/*` - 模型文件

**静态文件：**
- `/models/*` - 模型文件服务
- `/*` - 前端应用（如果已构建）

### 代理配置

- **TTS 代理**: `EDGE_TTS_PROXY`
- **模型下载代理**: `MODEL_DOWNLOAD_PROXY`

## 环境要求

### 后端
- Python 3.13+
- uv 包管理器
- 依赖：fastapi, uvicorn, edge-tts

### 前端
- Node.js 18+
- npm 或 yarn
- 依赖：vue, @xenova/transformers, onnxruntime-web

## 性能优化

### 生产环境建议

1. **使用 Nginx 反向代理**
```nginx
server {
    listen 80;
    server_name your-domain.com;
    
    location / {
        proxy_pass http://localhost:8000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

2. **启用 Gzip 压缩**
```python
# 在 server.py 中添加
from fastapi.middleware.gzip import GZipMiddleware
app.add_middleware(GZipMiddleware, minimum_size=1000)
```

3. **使用 Gunicorn + Uvicorn Workers**
```bash
gunicorn voice_chat.server:app \
    --workers 4 \
    --worker-class uvicorn.workers.UvicornWorker \
    --bind 0.0.0.0:8000
```

## Docker 部署（可选）

### Dockerfile

```dockerfile
FROM python:3.13-slim

WORKDIR /app

# 安装 uv
RUN pip install uv

# 复制项目文件
COPY . .

# 安装依赖
RUN uv sync

# 下载模型（如果未包含）
# RUN uv run python download_models.py

# 构建前端
RUN cd frontend && npm install && npm run build

# 暴露端口
EXPOSE 8000

# 启动服务
CMD ["uv", "run", "python", "-m", "voice_chat.server"]
```

### docker-compose.yml

```yaml
version: '3.8'

services:
  voice-chat:
    build: .
    ports:
      - "8000:8000"
    volumes:
      - ./models:/app/models
    environment:
      - EDGE_TTS_PROXY=http://127.0.0.1:7890
    restart: unless-stopped
```

## 故障排除

### 问题 1：前端构建失败

**症状**：`npm run build` 报错

**解决**：
```bash
# 清理缓存
rm -rf node_modules package-lock.json
npm install
npm run build
```

### 问题 2：后端找不到前端

**症状**：访问 http://localhost:8000 显示 404

**解决**：
1. 确认 `frontend/dist/` 目录存在
2. 检查 `dist/index.html` 文件存在
3. 重新构建：`cd frontend && npm run build`

### 问题 3：模型加载失败

**症状**：浏览器控制台报错 "模型加载失败"

**解决**：
1. 确认模型文件存在：`ls models/whisper-tiny/onnx/`
2. 检查后端日志
3. 测试模型服务：`curl http://localhost:8000/models/whisper-tiny/config.json`

### 问题 4：CORS 错误

**症状**：浏览器控制台显示 CORS 错误

**解决**：
- 开发模式：前端使用 `npm run dev`，会自动配置代理
- 生产模式：后端和前端在同一域名下，不会有 CORS 问题

## 监控和日志

### 查看日志

```bash
# 后端日志
uv run python -m voice_chat.server 2>&1 | tee server.log

# 使用 systemd（Linux）
journalctl -u voice-chat -f
```

### 健康检查

```bash
# 检查 API
curl http://localhost:8000/api

# 检查模型服务
curl http://localhost:8000/models/whisper-tiny/config.json

# 检查 TTS
curl "http://localhost:8000/tts?text=测试" -o test.mp3
```

## 安全建议

1. **生产环境修改 CORS 配置**
```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://your-domain.com"],  # 指定域名
    allow_credentials=True,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)
```

2. **使用 HTTPS**
- 配置 SSL 证书
- 使用 Let's Encrypt 免费证书

3. **限制请求频率**
```python
from slowapi import Limiter
from slowapi.util import get_remote_address

limiter = Limiter(key_func=get_remote_address)
app.state.limiter = limiter

@app.get("/tts")
@limiter.limit("10/minute")
async def text_to_speech(...):
    ...
```

## 备份和恢复

### 备份

```bash
# 备份模型文件
tar -czf models-backup.tar.gz models/

# 备份配置
cp -r .kiro/ kiro-backup/
```

### 恢复

```bash
# 恢复模型
tar -xzf models-backup.tar.gz

# 恢复配置
cp -r kiro-backup/ .kiro/
```
