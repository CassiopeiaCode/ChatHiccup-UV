"""
Edge TTS HTTP 代理服务
提供流式 TTS 接口，支持可选 HTTP 代理
提供本地模型文件服务和前端服务
"""
from fastapi import FastAPI, Query, File, UploadFile, HTTPException
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
import edge_tts
import logging
import os
from pathlib import Path
import struct
import subprocess

from voice_chat.doubaoasr import ASRConfig, transcribe

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = FastAPI(title="Edge TTS Proxy", version="2.0.0")

# 允许跨域（开发环境）
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # 生产环境改为具体域名
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# HTTP 代理配置（用于 TTS，可选）
HTTP_PROXY = os.environ.get("EDGE_TTS_PROXY") or os.environ.get("HTTPS_PROXY") or os.environ.get("HTTP_PROXY")

# 目录配置
MODELS_DIR = Path("models")
FRONTEND_DIST = Path("frontend/dist")

logger.info(f"使用 HTTP 代理: {HTTP_PROXY or '未设置（直连）'}")
logger.info(f"模型目录: {MODELS_DIR.absolute()}")
logger.info(f"前端目录: {FRONTEND_DIST.absolute()}")


# ============ API 路由（必须在静态文件挂载之前） ============

@app.get("/api")
async def api_root():
    """API 信息"""
    # 检查模型文件
    models_status = {}
    if MODELS_DIR.exists():
        for model_dir in MODELS_DIR.iterdir():
            if model_dir.is_dir():
                files = list(model_dir.rglob("*.onnx"))
                models_status[model_dir.name] = {
                    "files": len(files),
                    "size_mb": round(sum(f.stat().st_size for f in files) / 1024 / 1024, 1)
                }
    
    return {
        "service": "Edge TTS Proxy",
        "version": "2.0.0",
        "proxy": HTTP_PROXY or "",
        "models_dir": str(MODELS_DIR.absolute()),
        "frontend_dist": str(FRONTEND_DIST.absolute()),
        "models": models_status,
        "frontend_available": FRONTEND_DIST.exists(),
        "endpoints": {
            "/api": "API 信息",
            "/tts": "文本转语音（流式）",
            "/voices": "获取可用语音列表",
            "/models/{model_name}/{file_path}": "获取模型文件",
            "/": "前端应用（如果已构建）"
        }
    }


@app.get("/tts")
async def text_to_speech(
    text: str = Query(..., description="要转换的文本"),
    voice: str = Query("zh-CN-XiaoxiaoNeural", description="语音名称"),
    rate: str = Query("+0%", description="语速调整，如 +20% 或 -10%"),
    pitch: str = Query("+0Hz", description="音调调整，如 +50Hz 或 -20Hz"),
    volume: str = Query("+0%", description="音量调整，如 +20% 或 -10%")
):
    """
    文本转语音（流式返回）
    
    常用中文语音：
    - zh-CN-XiaoxiaoNeural (女声，温柔)
    - zh-CN-YunxiNeural (男声，沉稳)
    - zh-CN-YunyangNeural (男声，新闻播报)
    - zh-CN-XiaoyiNeural (女声，活泼)
    """
    logger.info(f"TTS请求: text={text[:50]}..., voice={voice}")
    
    try:
        communicate = edge_tts.Communicate(
            text, 
            voice, 
            rate=rate, 
            pitch=pitch,
            volume=volume,
            proxy=HTTP_PROXY
        )
        
        async def generate():
            total_bytes = 0
            try:
                async for chunk in communicate.stream():
                    if chunk["type"] == "audio":
                        data = chunk["data"]
                        total_bytes += len(data)
                        yield data
                logger.info(f"TTS完成: 生成 {total_bytes} 字节音频")
            except Exception as e:
                logger.error(f"TTS流式传输错误: {e}")
                raise
        
        return StreamingResponse(
            generate(),
            media_type="audio/mpeg",
            headers={
                "Cache-Control": "no-cache",
                "X-Content-Type-Options": "nosniff",
                "Connection": "keep-alive"
            }
        )
    except Exception as e:
        logger.error(f"TTS错误: {e}")
        return {"error": str(e)}, 500


@app.get("/voices")
async def list_voices():
    """获取所有可用的语音列表"""
    try:
        voices = await edge_tts.list_voices()
        zh_voices = [
            {
                "name": v["ShortName"],
                "gender": v["Gender"],
                "locale": v["Locale"],
                "display_name": v["FriendlyName"]
            }
            for v in voices
            if v["Locale"].startswith("zh-")
        ]
        return {"voices": zh_voices, "total": len(zh_voices)}
    except Exception as e:
        logger.error(f"获取语音列表错误: {e}")
        return {"error": str(e)}, 500


def _ffmpeg_decode_to_pcm16_mono(audio_bytes: bytes, input_ext: str) -> bytes:
    """
    Decode arbitrary audio bytes to raw PCM s16le (16kHz mono) via ffmpeg.
    Requires ffmpeg in PATH.
    """
    cmd = [
        "ffmpeg",
        "-hide_banner",
        "-loglevel", "error",
        "-f", input_ext,
        "-i", "pipe:0",
        "-ac", "1",
        "-ar", "16000",
        "-f", "s16le",
        "pipe:1",
    ]
    try:
        p = subprocess.run(
            cmd,
            input=audio_bytes,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            check=False,
        )
    except FileNotFoundError as e:
        raise RuntimeError("ffmpeg not found in PATH") from e

    if p.returncode != 0:
        err = (p.stderr or b"").decode(errors="ignore").strip()
        raise RuntimeError(f"ffmpeg decode failed: {err or 'unknown error'}")

    return p.stdout


def _extract_wav_pcm16_mono(wav_bytes: bytes) -> bytes:
    """
    Extract raw PCM bytes from a WAV (RIFF) file.
    Expect: 16-bit PCM, mono, 16kHz.
    Returns: raw PCM bytes (little-endian int16).
    """
    if len(wav_bytes) < 44:
        raise ValueError("WAV too small")

    if wav_bytes[0:4] != b"RIFF" or wav_bytes[8:12] != b"WAVE":
        raise ValueError("Not a RIFF/WAVE file")

    offset = 12
    fmt_found = False
    data_found = False
    num_channels = None
    sample_rate = None
    bits_per_sample = None
    audio_format = None
    pcm_data = b""

    while offset + 8 <= len(wav_bytes):
        chunk_id = wav_bytes[offset:offset + 4]
        chunk_size = struct.unpack_from("<I", wav_bytes, offset + 4)[0]
        chunk_data_off = offset + 8
        chunk_next = chunk_data_off + chunk_size + (chunk_size % 2)

        if chunk_next > len(wav_bytes):
            break

        if chunk_id == b"fmt ":
            if chunk_size < 16:
                raise ValueError("Invalid fmt chunk")
            audio_format, num_channels, sample_rate = struct.unpack_from(
                "<HHI", wav_bytes, chunk_data_off
            )
            bits_per_sample = struct.unpack_from("<H", wav_bytes, chunk_data_off + 14)[0]
            fmt_found = True

        if chunk_id == b"data":
            pcm_data = wav_bytes[chunk_data_off:chunk_data_off + chunk_size]
            data_found = True

        offset = chunk_next
        if fmt_found and data_found:
            break

    if not (fmt_found and data_found):
        raise ValueError("Missing fmt/data chunk")

    if audio_format != 1:
        raise ValueError(f"Unsupported WAV format (audio_format={audio_format})")
    if num_channels != 1:
        raise ValueError(f"Unsupported channel count (channels={num_channels})")
    if sample_rate != 16000:
        raise ValueError(f"Unsupported sample rate (sample_rate={sample_rate})")
    if bits_per_sample != 16:
        raise ValueError(f"Unsupported bits per sample (bits_per_sample={bits_per_sample})")

    return pcm_data


@app.post("/api/asr")
async def doubao_asr(
    audio: UploadFile = File(..., description="要识别的音频文件（推荐 wav；也支持 webm/opus，经 ffmpeg 解码）"),
    realtime: bool = Query(False, description="是否模拟实时发送（更像客户端但更慢）"),
    enable_punctuation: bool = Query(True, description="是否启用标点"),
):
    """
    豆包输入法 ASR（非官方协议客户端）

    Windows 下为避免 `miniaudio` 原生编译依赖，本接口默认只支持 WAV(16k/mono/16-bit)。
    前端已按该格式编码上传。

    代理说明（WebSocket）：
    - DOUBAO_ASR_WS_PROXY 未设置：使用环境代理（默认 True）
    - DOUBAO_ASR_WS_PROXY=none/false/0：禁用代理（None）
    - DOUBAO_ASR_WS_PROXY=http://127.0.0.1:7890：显式指定代理
    """
    credential_path = os.environ.get("DOUBAO_ASR_CREDENTIAL_PATH", "credentials.json")

    ws_proxy_env = os.environ.get("DOUBAO_ASR_WS_PROXY")
    # Default to NO proxy for ASR to avoid being affected by HTTP_PROXY/HTTPS_PROXY
    # that may be set for other features (e.g. TTS).
    ws_proxy: str | bool | None = None
    if ws_proxy_env is not None:
        v = ws_proxy_env.strip().lower()
        if v in ("", "none", "null", "false", "0", "off"):
            ws_proxy = None
        else:
            ws_proxy = ws_proxy_env.strip()

    cfg = ASRConfig(
        credential_path=credential_path,
        enable_punctuation=enable_punctuation,
        ws_proxy=ws_proxy,
    )

    try:
        raw = await audio.read()

        filename = (audio.filename or "").lower()
        ctype = (audio.content_type or "").lower()

        if ctype == "audio/webm" or filename.endswith(".webm"):
            pcm = _ffmpeg_decode_to_pcm16_mono(raw, "webm")
        elif ctype == "audio/ogg" or filename.endswith(".ogg"):
            pcm = _ffmpeg_decode_to_pcm16_mono(raw, "ogg")
        elif ctype in ("audio/opus", "audio/ogg; codecs=opus") or filename.endswith(".opus"):
            pcm = _ffmpeg_decode_to_pcm16_mono(raw, "ogg")
        else:
            pcm = _extract_wav_pcm16_mono(raw)

        text = await transcribe(pcm, config=cfg, realtime=realtime)
        return {"text": text}
    except Exception as e:
        msg = str(e)
        logger.error(f"ASR错误: {msg}")
        raise HTTPException(status_code=500, detail=msg)


# ============ 静态文件服务（必须在最后） ============

# 挂载模型文件目录（带缓存头）
if MODELS_DIR.exists():
    from fastapi.responses import FileResponse
    from fastapi import Request
    import mimetypes
    
    @app.get("/models/{model_name}/{file_path:path}")
    async def serve_model_file(model_name: str, file_path: str):
        """提供模型文件，带强缓存头"""
        file_full_path = MODELS_DIR / model_name / file_path
        
        if not file_full_path.exists() or not file_full_path.is_file():
            return {"error": "File not found"}, 404
        
        # 检测 MIME 类型
        mime_type, _ = mimetypes.guess_type(str(file_full_path))
        if mime_type is None:
            # 为 ONNX 和其他模型文件设置默认类型
            if file_full_path.suffix == '.onnx':
                mime_type = 'application/octet-stream'
            elif file_full_path.suffix == '.json':
                mime_type = 'application/json'
            else:
                mime_type = 'application/octet-stream'
        
        # 返回文件，带强缓存头
        return FileResponse(
            path=str(file_full_path),
            media_type=mime_type,
            headers={
                # 强缓存：1 年（模型文件不会变）
                "Cache-Control": "public, max-age=31536000, immutable",
                # ETag 用于验证
                "ETag": f'"{file_full_path.stat().st_mtime}"',
                # 允许跨域
                "Access-Control-Allow-Origin": "*",
            }
        )
    
    logger.info("✓ 模型文件服务已启动（带缓存）")
else:
    logger.warning(f"⚠ 模型目录不存在: {MODELS_DIR.absolute()}")
    logger.warning("  请运行: uv run python download_models.py")

# 挂载前端静态文件（必须最后挂载，因为会捕获所有路由）
if FRONTEND_DIST.exists():
    # 自定义静态文件类，为 WASM 和 JS 文件添加缓存头
    class CachedStaticFiles(StaticFiles):
        async def get_response(self, path: str, scope):
            response = await super().get_response(path, scope)
            
            # 为 WASM、JS、CSS 等静态资源添加缓存
            if path.endswith(('.wasm', '.js', '.css', '.woff', '.woff2', '.ttf', '.eot')):
                response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
            # 为 HTML 文件禁用缓存（确保总是获取最新版本）
            elif path.endswith('.html') or path == '':
                response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
            
            return response
    
    app.mount("/", CachedStaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
    logger.info("✓ 前端服务已启动（带静态资源缓存）")
    logger.info("  访问: http://localhost:8000")
else:
    logger.warning(f"⚠ 前端构建目录不存在: {FRONTEND_DIST.absolute()}")
    logger.warning("  开发模式: cd frontend && npm run dev")
    logger.warning("  生产模式: cd frontend && npm run build")


if __name__ == "__main__":
    import uvicorn
    import sys
    
    # 支持命令行参数指定端口
    port = 8000
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            logger.warning(f"无效的端口号: {sys.argv[1]}，使用默认端口 8000")
    
    logger.info(f"启动服务器: http://0.0.0.0:{port}")
    uvicorn.run(app, host="0.0.0.0", port=port, log_level="info")
