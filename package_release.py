#!/usr/bin/env python3
"""Assemble versioned archives from a complete macOS release build."""

import argparse
from pathlib import Path
import platform
import re
import shutil
import tempfile

from build import ROOT, VERSION, run, sha256, source_archive


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("version", help="例如 v2.0.1，常规构建可用 v2-snapshot")
    parser.add_argument("build_dir", type=Path, help="build.py --windows --mac-app 的产物目录")
    parser.add_argument("output_dir", type=Path, help="发行附件输出目录")
    options = parser.parse_args()
    if not re.fullmatch(r"v2(?:\.[0-9]+\.[0-9]+|-snapshot)", options.version):
        parser.error("版本号应类似 v2.0.1 或 v2-snapshot")
    if platform.system() != "Darwin" or platform.machine() != "arm64":
        parser.error("合集包含 macOS arm64 应用包，请在 Apple 芯片 Mac 构建和打包")

    build = options.build_dir.resolve()
    output = options.output_dir.resolve()
    output.mkdir(parents=True, exist_ok=True)
    base = f"ICPC-Resolver-ZH-{options.version}"
    with tempfile.TemporaryDirectory(prefix=".package-", dir=output) as folder:
        temporary = Path(folder)
        assets = temporary / "assets"
        assets.mkdir()
        shutil.copy2(build / f"ICPC-Resolver-ZH-{VERSION}.zip", assets / f"{base}-portable.zip")
        shutil.copy2(build / f"ICPC-Resolver-ZH-{VERSION}-windows-x64.zip", assets / f"{base}-windows-x64.zip")
        shutil.copy2(ROOT / "samples" / "school-logos-white.zip", assets)

        mac = temporary / "macos"
        mac.mkdir()
        app = "ICPC 滚榜.app"
        run("ditto", build / app, mac / app)
        shutil.copy2(build / "Start-Live-Board.command", mac)
        (mac / "README.md").write_text(
            "# ICPC 竞赛导播台 · macOS\n\n"
            "安装 Node.js 22+，完整解压后双击 `Start-Live-Board.command` 打开导播台。"
            "将启动入口与 `ICPC 滚榜.app` 放在同一目录。直接打开应用包可使用桌面滚榜。\n\n"
            "[完整使用说明](<ICPC 滚榜.app/Contents/app/README.md>)\n", encoding="utf-8"
        )
        run("ditto", "-c", "-k", "--sequesterRsrc", mac, assets / f"{base}-macos-arm64.zip")

        source = source_archive(temporary, options.version, "HEAD")
        source.replace(assets / source.name)

        (assets / "SHA256SUMS.txt").write_text(
            "".join(f"{sha256(path)}  {path.name}\n" for path in sorted(assets.glob("*.zip"))), encoding="ascii"
        )
        for path in assets.iterdir():
            path.replace(output / path.name)


if __name__ == "__main__":
    main()
