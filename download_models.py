"""下载模型文件到本地。"""
import asyncio
import os
from pathlib import Path

import aiohttp
from tqdm import tqdm

MODELS_DIR = Path("models")
MODELS_DIR.mkdir(exist_ok=True)

# 可选下载代理，未设置时直连
DOWNLOAD_PROXY = os.environ.get("MODEL_DOWNLOAD_PROXY") or os.environ.get("HTTPS_PROXY") or os.environ.get("HTTP_PROXY")

# 模型下载配置
MODELS = {
    "whisper-tiny": {
        "base_url": "https://huggingface.co/Xenova/whisper-tiny/resolve/main",
        "files": [
            "onnx/decoder_model_merged_quantized.onnx",
            "onnx/encoder_model_quantized.onnx",
            "tokenizer.json",
            "config.json",
            "generation_config.json",
            "preprocessor_config.json",
        ]
    },
    "silero-vad": {
        "base_url": "https://huggingface.co/onnx-community/silero-vad/resolve/main",
        "files": [
            "onnx/model.onnx",
        ]
    }
}

async def download_file(session: aiohttp.ClientSession, url: str, dest: Path):
    """下载单个文件"""
    dest.parent.mkdir(parents=True, exist_ok=True)
    
    if dest.exists():
        print(f"✓ 已存在: {dest}")
        return
    
    print(f"下载: {url}")
    
    try:
        request_kwargs = {"proxy": DOWNLOAD_PROXY} if DOWNLOAD_PROXY else {}
        async with session.get(url, **request_kwargs) as response:
            if response.status != 200:
                print(f"✗ 下载失败: {url} (HTTP {response.status})")
                return
            
            total_size = int(response.headers.get('content-length', 0))
            
            with open(dest, 'wb') as f:
                with tqdm(total=total_size, unit='B', unit_scale=True, desc=dest.name) as pbar:
                    async for chunk in response.content.iter_chunked(8192):
                        f.write(chunk)
                        pbar.update(len(chunk))
        
        print(f"✓ 完成: {dest}")
    except Exception as e:
        print(f"✗ 下载失败: {url}")
        print(f"  错误: {e}")
        if dest.exists():
            dest.unlink()

async def download_model(model_name: str, config: dict):
    """下载模型的所有文件"""
    print(f"\n{'='*60}")
    print(f"下载模型: {model_name}")
    print(f"{'='*60}")
    
    model_dir = MODELS_DIR / model_name
    base_url = config["base_url"]
    
    connector = aiohttp.TCPConnector(limit=5)
    timeout = aiohttp.ClientTimeout(total=600, connect=60)
    
    async with aiohttp.ClientSession(connector=connector, timeout=timeout) as session:
        for file_path in config["files"]:
            url = f"{base_url}/{file_path}"
            dest = model_dir / file_path
            await download_file(session, url, dest)
    
    print(f"✓ {model_name} 下载完成！")

async def main():
    print("开始下载模型文件...")
    print(f"保存目录: {MODELS_DIR.absolute()}")
    print(f"使用代理: {DOWNLOAD_PROXY or '未设置（直连）'}")
    
    for model_name, config in MODELS.items():
        await download_model(model_name, config)
    
    print("\n" + "="*60)
    print("所有模型下载完成！")
    print("="*60)
    
    # 显示目录结构
    print("\n目录结构:")
    for model_dir in MODELS_DIR.iterdir():
        if model_dir.is_dir():
            print(f"\n{model_dir.name}/")
            for file in model_dir.rglob("*"):
                if file.is_file():
                    size_mb = file.stat().st_size / 1024 / 1024
                    rel_path = file.relative_to(model_dir)
                    print(f"  {rel_path} ({size_mb:.1f} MB)")

if __name__ == "__main__":
    asyncio.run(main())
