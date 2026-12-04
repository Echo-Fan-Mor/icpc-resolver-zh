#!/usr/bin/env python3
"""Assemble versioned archives from a complete macOS release build."""

import argparse
from pathlib import Path
import platform
import re
import shutil
import tempfile
from zipfile import ZipFile

from build import RELEASE_SOURCE, ROOT, RUNTIME_README, VERSION, clean_revision, run, sha256, source_archive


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
    revision = clean_revision()
    source_marker = build / RELEASE_SOURCE
    if not source_marker.is_file() or source_marker.read_text(encoding="ascii").strip() != revision:
        parser.error("运行包与当前源码提交不一致。请以 --for-release 重新构建到空目录。")

    portable_zip = build / f"ICPC-Resolver-ZH-{VERSION}.zip"
    windows_zip = build / f"ICPC-Resolver-ZH-{VERSION}-windows-x64.zip"
    app = "ICPC 滚榜.app"
    expected_readme = RUNTIME_README.read_bytes()
    for path, readme in ((portable_zip, "ICPC-Resolver-ZH/README.md"),
                         (windows_zip, "ICPC-Resolver-Windows-x64/README.md")):
        with ZipFile(path) as archive:
            if readme not in archive.namelist() or archive.read(readme) != expected_readme:
                parser.error(f"{path.name} 的 README 与当前运行包说明不一致。")
    app_readme = build / app / "Contents" / "app" / "README.md"
    if not app_readme.is_file() or app_readme.read_bytes() != expected_readme:
        parser.error(f"{app} 的 README 与当前运行包说明不一致。")

    output = options.output_dir.resolve()
    output.mkdir(parents=True, exist_ok=True)
    base = f"ICPC-Resolver-ZH-{options.version}"
    with tempfile.TemporaryDirectory(prefix=".package-", dir=output) as folder:
        temporary = Path(folder)
        assets = temporary / "assets"
        assets.mkdir()
        shutil.copy2(portable_zip, assets / f"{base}-portable.zip")
        shutil.copy2(windows_zip, assets / f"{base}-windows-x64.zip")
        shutil.copy2(ROOT / "samples" / "school-logos-white.zip", assets)

        mac = temporary / "macos"
        mac.mkdir()
        run("ditto", build / app, mac / app)
        shutil.copy2(build / "Start-Live-Board.command", mac)
        (mac / "README.md").write_text(
            "# ICPC 竞赛导播台 · macOS\n\n"
            "安装 Node.js 22+，完整解压后双击 `Start-Live-Board.command` 打开导播台。"
            "将启动入口与 `ICPC 滚榜.app` 放在同一目录。直接打开应用包可使用桌面滚榜。\n\n"
            "[完整使用说明](<ICPC 滚榜.app/Contents/app/README.md>)\n", encoding="utf-8"
        )
        run("ditto", "-c", "-k", "--sequesterRsrc", mac, assets / f"{base}-macos-arm64.zip")

        source = source_archive(temporary, options.version, revision)
        source.replace(assets / source.name)

        (assets / "SHA256SUMS.txt").write_text(
            "".join(f"{sha256(path)}  {path.name}\n" for path in sorted(assets.glob("*.zip"))), encoding="ascii"
        )
        for path in assets.iterdir():
            path.replace(output / path.name)


if __name__ == "__main__":
    main()
