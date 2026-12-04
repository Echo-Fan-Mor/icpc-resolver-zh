#!/usr/bin/env python3
"""Build the shared Resolver engine, desktop launcher and browser console."""

import argparse
import hashlib
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from urllib.request import Request, urlopen
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parent
RUNTIME_README = ROOT / "README.runtime.md"
RELEASE_SOURCE = ".release-source"
VERSION = "2.7.1470"
COMMIT = "202a278e61b850e0a9305c578e169efd62baf55b"
MODULES = {
    "ContestModel": "contestModel",
    "PresCore": "presentCore",
    "PresContest": "presentations",
    "Resolver": "resolver",
    "SWTLauncher": "swtLauncher",
}
NOTO_RELEASE = "https://raw.githubusercontent.com/notofonts/noto-cjk/Sans2.004"
WINDOWS_ASSETS = {
    "temurin-windows-x64.zip": (
        "https://github.com/adoptium/temurin25-binaries/releases/download/jdk-25.0.5.1%2B2/"
        "OpenJDK25U-jre_x64_windows_hotspot_25.0.5.1_2.zip",
        "3260a1b9899f30ac80d737daafc053042c525249f52d066101fbf81d78d73f25",
    ),
    "NotoSansCJKsc-Regular.otf": (
        f"{NOTO_RELEASE}/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf",
        "2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b",
    ),
    "OFL.txt": (
        f"{NOTO_RELEASE}/LICENSE",
        "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2",
    ),
}


def run(*args, cwd=ROOT, env=None):
    subprocess.run(args, cwd=cwd, env=env, check=True)


def jdk(name):
    home = os.environ.get("JAVA_HOME")
    if home:
        return str(Path(home) / "bin" / (name + (".exe" if os.name == "nt" else "")))
    return name


def compile_jar(folder, sources, jar, main_class=None, libraries=()):
    folder.mkdir()
    inputs = [file for file in sorted(sources.rglob("*.java")) if not file.name.endswith("Test.java")]
    args_file = folder.parent / (jar.stem + "-javac.txt")
    args_file.write_text("".join(f'"{file.as_posix()}"\n' for file in inputs), encoding="utf-8")
    args = ["-J-Dfile.encoding=UTF-8", "--release", "17", "-encoding", "UTF-8", "-d", str(folder)]
    if libraries:
        args.extend(("-classpath", os.pathsep.join(map(str, libraries))))
    run(jdk("javac"), *args, "@" + str(args_file))

    for resource in sources.rglob("*"):
        if resource.is_file() and resource.suffix != ".java" and resource.name != "BUILD":
            target = folder / resource.relative_to(sources)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(resource, target)

    manifest = folder.parent / (jar.stem + "-manifest.txt")
    manifest.write_text(
        "Manifest-Version: 1.0\nSpecification-Version: 2.7\nImplementation-Version: 1470\n"
        + (f"Main-Class: {main_class}\n" if main_class else "") + "\n",
        encoding="ascii",
    )
    run(jdk("jar"), "--create", "--file", jar, "--manifest", manifest, "-C", folder, ".")


def prepare_sources(upstream, workspace):
    actual = subprocess.check_output(
        ["git", "-C", upstream, "rev-parse", f"refs/tags/v{VERSION}^{{commit}}"], text=True
    ).strip()
    if actual != COMMIT:
        raise SystemExit(f"上游标签 v{VERSION} 应对应 {COMMIT}，实际为 {actual}")
    archive = workspace / "upstream.tar"
    run("git", "-C", upstream, "archive", "-o", archive, COMMIT, "LICENSE", *MODULES)
    engine = workspace / "engine"
    engine.mkdir()
    run("tar", "-xf", archive, "-C", engine)
    git_environment = {**os.environ, "GIT_CEILING_DIRECTORIES": str(workspace)}
    for patch in ("zh-CN.patch", "dual-board.patch", "score-only.patch", "scoreboard-bands.patch",
                  "projection-styles.patch", "local-feed-media.patch", "package-awards.patch"):
        run("git", "apply", ROOT / "patches" / patch, cwd=engine, env=git_environment)
    for resource in sorted((ROOT / "translations").rglob("*.properties")):
        target = engine / resource.relative_to(ROOT / "translations")
        if resource.name == "Messages_zh_CN.properties":
            # The presentation module's NLS helper uses Properties.load(InputStream).
            translation = resource.read_text(encoding="utf-8")
            escaped = "".join(char if char.isascii() else f"\\u{ord(char):04x}" for char in translation)
            target.write_text(escaped, encoding="ascii")
        else:
            shutil.copy2(resource, target)
    return engine


def build(upstream, workspace, app):
    engine = prepare_sources(upstream, workspace)
    lib = app / "lib"
    lib.mkdir(parents=True)
    for module in MODULES:
        for jar in sorted((engine / module / "lib").glob("*.jar")):
            shutil.copy2(jar, lib / jar.name)

    dependencies = [jar for jar in sorted(lib.glob("*.jar")) if not jar.name.startswith("swt-")]
    # SWT's Java API is shared. At runtime the launcher selects the native JAR for the platform.
    dependencies.append(lib / "swt-cocoa-macosx-aarch64.jar")
    for module, name in MODULES.items():
        jar = lib / f"{name}.jar"
        compile_jar(workspace / name, engine / module / "src", jar, libraries=dependencies)
        dependencies.append(jar)

    compile_jar(workspace / "launcher", ROOT / "src", app / "launcher.jar",
                "org.icpc.tools.resolver.zh.Launcher", dependencies)
    shutil.copy2(engine / "LICENSE", app / "LICENSE")
    shutil.copy2(RUNTIME_README, app / "README.md")
    ignored = shutil.ignore_patterns(".DS_Store", "__pycache__", "*.pyc")
    shutil.copytree(ROOT / "samples", app / "samples", ignore=ignored)
    shutil.copytree(ROOT / "live-board", app / "live-board",
                    ignore=shutil.ignore_patterns("test", ".DS_Store", "__pycache__", "*.pyc"))
    (app / "docs").mkdir()
    for guide in ("live-board.md", "resolver-integration.md", "desktop.md"):
        shutil.copy2(ROOT / "docs" / guide, app / "docs" / guide)
    for script_name in ("Start-Live-Board.bat", "Start-Live-Board.command", "Start-Resolver.bat", "启动滚榜.command"):
        script = ROOT / "scripts" / script_name
        destination = app / script.name
        if script.suffix == ".bat":
            destination.write_bytes(script.read_text(encoding="ascii").replace("\n", "\r\n").encode("ascii"))
        else:
            shutil.copy2(script, destination)
            if script.suffix == ".command":
                destination.chmod(destination.stat().st_mode | 0o111)


def sha256(file):
    digest = hashlib.sha256()
    with file.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def windows_asset(cache, name):
    url, checksum = WINDOWS_ASSETS[name]
    asset = cache / name
    if asset.is_file() and sha256(asset) == checksum:
        return asset
    with tempfile.TemporaryDirectory(dir=cache) as temp:
        download = Path(temp) / name
        request = Request(url, headers={"User-Agent": "ICPC-Resolver-ZH build"})
        with urlopen(request, timeout=60) as response, download.open("wb") as output:
            shutil.copyfileobj(response, output, length=1024 * 1024)
        if sha256(download) != checksum:
            raise SystemExit(f"Windows 依赖 SHA-256 校验失败：{name}")
        download.replace(asset)
    return asset


def windows_archive(workspace, portable):
    cache = ROOT / "build" / "windows-deps"
    cache.mkdir(parents=True, exist_ok=True)
    package = workspace / "ICPC-Resolver-Windows-x64"
    shutil.copytree(portable, package)
    (package / "启动滚榜.command").unlink()
    (package / "Start-Live-Board.command").unlink()
    for jar in (package / "lib").glob("swt-*"):
        if jar.name != "swt-win32-win32-x86_64.jar":
            jar.unlink()

    with ZipFile(windows_asset(cache, "temurin-windows-x64.zip")) as runtime:
        runtime.extractall(workspace)
    (workspace / "jdk-25.0.5.1+2-jre").rename(package / "runtime")
    fonts = package / "fonts"
    fonts.mkdir()
    for name in ("NotoSansCJKsc-Regular.otf", "OFL.txt"):
        shutil.copy2(windows_asset(cache, name), fonts / name)

    zip_name = f"ICPC-Resolver-ZH-{VERSION}-windows-x64"
    return Path(shutil.make_archive(str(workspace / zip_name), "zip", workspace, package.name))


def source_archive(workspace, tag, revision):
    name = f"ICPC-Resolver-ZH-{tag}"
    staging = workspace / "source"
    staging.mkdir()
    archive = workspace / "source.tar"
    run("git", "archive", "--format=tar", f"--prefix={name}/", "-o", archive, revision)
    run("tar", "-xf", archive, "-C", staging)
    # Repack with Python ZIP metadata to keep Chinese filenames readable in macOS unzip.
    return Path(shutil.make_archive(str(workspace / f"{name}-source"), "zip", staging, name))


def clean_revision():
    if not (ROOT / ".git").exists():
        raise SystemExit("成套打包需要 Git 工作树。")
    status = subprocess.check_output(["git", "status", "--porcelain", "--untracked-files=normal"], cwd=ROOT)
    if status:
        raise SystemExit("成套打包需要干净的 Git 工作树。请先提交变更。")
    return subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()


def install_directory(staged, target):
    backup = staged.with_name("previous-" + staged.name)
    if target.exists():
        target.rename(backup)
    try:
        staged.rename(target)
    except OSError:
        if backup.exists():
            backup.rename(target)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--upstream", type=Path, default=ROOT / "icpctools-upstream")
    parser.add_argument("--output-dir", type=Path, default=ROOT / "dist", help="指定产物目录，默认使用 dist/")
    parser.add_argument("--mac-app", action="store_true", help="在 macOS 上打包自带 Java 的 .app")
    parser.add_argument("--windows", action="store_true", help="打包 Windows x64 离线 ZIP，可在 macOS 上构建")
    parser.add_argument("--unpacked", action="store_true", help="生成可直接运行的 ICPC-Resolver-ZH 目录代替通用 ZIP")
    parser.add_argument("--source-archive", metavar="TAG", help="同时打包 Git 标签对应的完整源码 ZIP")
    parser.add_argument("--for-release", action="store_true", help="在新输出目录记录成套运行包的 Git 来源")
    options = parser.parse_args()
    revision = None
    if options.source_archive:
        if not re.fullmatch(r"v2\.[0-9]+\.[0-9]+", options.source_archive):
            parser.error("--source-archive 需要形如 v2.0.2 的 Git 标签")
        revision = clean_revision()
        tag_revision = subprocess.check_output(
            ["git", "rev-parse", "--verify", f"refs/tags/{options.source_archive}^{{commit}}"], cwd=ROOT, text=True
        ).strip()
        if revision != tag_revision:
            parser.error("请先检出 --source-archive 指定的标签，再构建运行包和源码包。")
    if options.for_release:
        if not (options.windows and options.mac_app) or options.unpacked:
            parser.error("--for-release 需要 --windows 和 --mac-app，并生成便携 ZIP。")
        revision = revision or clean_revision()
    dist = options.output_dir.resolve()
    dist.mkdir(parents=True, exist_ok=True)
    if options.for_release and any(dist.iterdir()):
        parser.error("--for-release 需要一个空的输出目录。")
    release_source = dist / RELEASE_SOURCE
    release_source.unlink(missing_ok=True)
    with tempfile.TemporaryDirectory(prefix=".build-", dir=dist) as temp:
        workspace = Path(temp).resolve()
        source = source_archive(workspace, options.source_archive, revision) if options.source_archive else None
        portable = workspace / "ICPC-Resolver-ZH"
        build(options.upstream.resolve(), workspace, portable)
        if options.mac_app:
            run(jdk("jpackage"), "--type", "app-image", "--input", portable, "--dest", workspace,
                "--name", "ICPC 滚榜", "--app-version", VERSION, "--main-jar", "launcher.jar",
                "--mac-package-identifier", "org.icpc.tools.resolver.zh",
                "--jlink-options", "--strip-debug --no-header-files --no-man-pages",
                "--add-modules", "java.se,jdk.crypto.ec,jdk.localedata,jdk.unsupported")
        if options.windows:
            windows = windows_archive(workspace, portable)
            windows.replace(dist / windows.name)
        if options.mac_app:
            app = dist / "ICPC 滚榜.app"
            install_directory(workspace / app.name, app)
            shutil.copy2(portable / "Start-Live-Board.command", dist / "Start-Live-Board.command")
        if options.unpacked:
            install_directory(portable, dist / portable.name)
        else:
            archive = Path(shutil.make_archive(str(workspace / f"ICPC-Resolver-ZH-{VERSION}"), "zip", workspace,
                                               portable.name))
            archive.replace(dist / archive.name)
        if source is not None:
            source.replace(dist / source.name)
    if options.for_release:
        release_source.write_text(revision + "\n", encoding="ascii")


if __name__ == "__main__":
    main()
