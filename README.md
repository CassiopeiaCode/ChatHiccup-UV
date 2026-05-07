# ChatHiccup-UV

浏览器端语音聊天项目，支持实时对话、打断、前后端一体部署，以及本地加载 VAD/ASR 模型。

## 功能

- 实时语音对话和打断（barge-in）
- 浏览器端 VAD 与 Whisper ASR
- OpenAI 兼容 LLM 接口
- Edge TTS 语音合成
- FastAPI 提供 API、模型静态文件和前端产物
- 配置自动保存到浏览器本地

## 架构

```text
Mic -> VAD (Silero) -> ASR (Whisper) -> LLM -> TTS (Edge TTS)
```

## 快速开始

### 1. 安装依赖

```bash
uv sync
cd frontend
npm install
cd ..
```

### 2. 下载模型

默认直连下载；如果你的网络环境需要代理，可以设置 `MODEL_DOWNLOAD_PROXY`。

```bash
uv run python download_models.py
```

### 3. 启动开发环境

后端：

```bash
uv run python -m voice_chat.server
```

前端：

```bash
cd frontend
npm run dev
```

访问 `http://localhost:5173`。

### 4. 构建一体化部署版本

```bash
uv run python build.py
uv run python -m voice_chat.server
```

访问 `http://localhost:8000`。

## 环境变量

- `MODEL_DOWNLOAD_PROXY`: 模型下载代理，可选
- `EDGE_TTS_PROXY`: Edge TTS 代理，可选
- `HTTP_PROXY` / `HTTPS_PROXY`: 通用代理，可选
- `DOUBAO_ASR_CREDENTIAL_PATH`: 豆包 ASR 凭据文件路径，默认 `credentials.json`
- `DOUBAO_ASR_WS_PROXY`: 豆包 ASR WebSocket 代理，可选

## 项目结构

```text
src/voice_chat/         FastAPI 后端与语音逻辑
frontend/               Vue 3 前端
download_models.py      下载本地模型
build.py                构建前端并准备部署
test_backend.py         后端基础测试
```

## 发布说明

- 仓库默认不提交本地凭据、模型文件、前端构建产物和 `node_modules`
- 运行前请自行准备 `credentials.json` 或通过环境变量指定凭据路径

## 文档

- `QUICKSTART.md`
- `SETUP.md`
- `DEPLOY.md`
- `FEATURES.md`
- `MODELS.md`
- `USAGE.md`

## License

MIT
