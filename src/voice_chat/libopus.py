import io
import os
import sys
import tarfile
from pathlib import Path
from ctypes.util import find_library
import shutil

import requests
import zstandard as zstd


# MSYS2 mingw64 package contains /mingw64/bin/libopus-0.dll (x64)
_MSYS2_MINGW64_OPUS_PKG = "https://mirror.msys2.org/mingw/mingw64/mingw-w64-x86_64-opus-1.6.1-1-any.pkg.tar.zst"


def _add_dll_search_dir_windows(dir_path: Path) -> None:
    dir_str = str(dir_path)
    os.environ["PATH"] = dir_str + os.pathsep + os.environ.get("PATH", "")
    try:
        os.add_dll_directory(dir_str)
    except Exception:
        pass


def _download_file(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with requests.get(url, stream=True, timeout=60) as r:
        r.raise_for_status()
        with open(dest, "wb") as f:
            for chunk in r.iter_content(chunk_size=1024 * 128):
                if chunk:
                    f.write(chunk)


def _find_opus_dll_dir(extracted_dir: Path) -> Path | None:
    for p in extracted_dir.rglob("*.dll"):
        if p.name.lower() in ("libopus-0.dll", "opus.dll"):
            return p.parent
    return None


def _extract_libopus_from_msys2_pkg(pkg_path: Path, dest_dir: Path) -> Path:
    """
    Extract /mingw64/bin/libopus-0.dll from a MSYS2 .pkg.tar.zst
    into dest_dir. Returns extracted dll path.
    """
    dest_dir.mkdir(parents=True, exist_ok=True)
    dll_path = dest_dir / "libopus-0.dll"

    with open(pkg_path, "rb") as f:
        dctx = zstd.ZstdDecompressor()
        with dctx.stream_reader(f) as reader:
            data = reader.read()

    with tarfile.open(fileobj=io.BytesIO(data), mode="r:*") as tf:
        member = tf.getmember("mingw64/bin/libopus-0.dll")
        with tf.extractfile(member) as src:
            if src is None:
                raise RuntimeError("Failed to extract libopus-0.dll from MSYS2 package")
            with open(dll_path, "wb") as out:
                shutil.copyfileobj(src, out)

    return dll_path


def ensure_libopus() -> None:
    """
    Ensure the Opus runtime library is available for `opuslib`.

    - Windows (x64):
      Downloads MSYS2 mingw64 opus package (.pkg.tar.zst), extracts libopus-0.dll
      into `./.cache/libopus/msys2/`, then prepends that directory to PATH / DLL
      search path so `ctypes.util.find_library('opus')` can find it.

    - Linux/macOS:
      Checks for system `libopus` and raises with an install hint if missing.
    """
    if sys.platform.startswith("win"):
        cache_dir = Path(".cache") / "libopus"
        pkg_path = cache_dir / "msys2-opus.pkg.tar.zst"
        extracted_dir = cache_dir / "msys2"

        dll_dir = _find_opus_dll_dir(extracted_dir) if extracted_dir.exists() else None

        if dll_dir is None:
            _download_file(_MSYS2_MINGW64_OPUS_PKG, pkg_path)
            dll_path = _extract_libopus_from_msys2_pkg(pkg_path, extracted_dir)
            dll_dir = dll_path.parent

        if dll_dir is None:
            raise RuntimeError("Failed to locate Opus DLL after extraction")

        # Help `find_library('opus')` on Windows by providing an `opus.dll` alias.
        src_dll = dll_dir / "libopus-0.dll"
        alias_dll = dll_dir / "opus.dll"
        if src_dll.exists() and not alias_dll.exists():
            try:
                shutil.copyfile(src_dll, alias_dll)
            except Exception:
                pass

        _add_dll_search_dir_windows(dll_dir)
        return

    lib_location = find_library("opus")
    if lib_location is None:
        raise RuntimeError(
            "Could not find system Opus library (libopus).\n"
            "Install it and retry:\n"
            "- Debian/Ubuntu: sudo apt install libopus0\n"
            "- Arch: sudo pacman -S opus\n"
            "- macOS: brew install opus"
        )