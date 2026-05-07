"""
构建脚本：构建前端并准备生产环境
"""
import subprocess
import sys
from pathlib import Path
import shutil

def run_command(cmd: str, cwd: Path = None):
    """运行命令并显示输出"""
    print(f"\n{'='*60}")
    print(f"执行: {cmd}")
    print(f"{'='*60}")
    
    result = subprocess.run(
        cmd,
        shell=True,
        cwd=cwd,
        capture_output=False,
        text=True
    )
    
    if result.returncode != 0:
        print(f"✗ 命令执行失败: {cmd}")
        sys.exit(1)
    
    print(f"✓ 完成: {cmd}")

def main():
    print("="*60)
    print("开始构建语音聊天助手")
    print("="*60)
    
    root_dir = Path(__file__).parent
    frontend_dir = root_dir / "frontend"
    dist_dir = frontend_dir / "dist"
    models_dir = root_dir / "models"
    
    # 1. 检查模型文件
    print("\n[1/3] 检查模型文件...")
    if not models_dir.exists() or not list(models_dir.rglob("*.onnx")):
        print("⚠ 模型文件不存在")
        print("  请先运行: uv run python download_models.py")
        sys.exit(1)
    else:
        print("✓ 模型文件已就绪")
        for model_dir in models_dir.iterdir():
            if model_dir.is_dir():
                files = list(model_dir.rglob("*.onnx"))
                size_mb = sum(f.stat().st_size for f in files) / 1024 / 1024
                print(f"  - {model_dir.name}: {len(files)} 文件, {size_mb:.1f} MB")
    
    # 2. 安装前端依赖
    print("\n[2/3] 安装前端依赖...")
    if not (frontend_dir / "node_modules").exists():
        run_command("npm install", cwd=frontend_dir)
    else:
        print("✓ 依赖已安装（跳过）")
    
    # 3. 构建前端
    print("\n[3/3] 构建前端...")
    if dist_dir.exists():
        print(f"  清理旧构建: {dist_dir}")
        shutil.rmtree(dist_dir)
    
    run_command("npm run build", cwd=frontend_dir)
    
    if not dist_dir.exists():
        print("✗ 构建失败：dist 目录不存在")
        sys.exit(1)
    
    # 统计构建结果
    dist_files = list(dist_dir.rglob("*"))
    dist_size = sum(f.stat().st_size for f in dist_files if f.is_file()) / 1024 / 1024
    
    print("\n" + "="*60)
    print("构建完成！")
    print("="*60)
    print(f"构建目录: {dist_dir.absolute()}")
    print(f"文件数量: {len([f for f in dist_files if f.is_file()])}")
    print(f"总大小: {dist_size:.1f} MB")
    print("\n启动服务:")
    print("  uv run python -m voice_chat.server")
    print("\n访问地址:")
    print("  http://localhost:8000")
    print("="*60)

if __name__ == "__main__":
    main()
