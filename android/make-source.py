import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import tempfile
import zipfile
import xml.etree.ElementTree as ET


ANDROID_FILES = (
    "AGENTS.md",
    "AndroidManifest.xml",
    "README.md",
    "build.ps1",
    "changelog.json",
    "prepare-web.ps1",
    "make-source.py",
    "res/mipmap-anydpi-v26/folio.xml",
    "res/values/styles.xml",
    "res/values-night/styles.xml",
    "src/io/github/proclus381/folio/local/AppUpdates.java",
    "src/io/github/proclus381/folio/local/DocumentBridge.java",
    "src/io/github/proclus381/folio/local/LibraryClient.java",
    "src/io/github/proclus381/folio/local/MainActivity.java",
    "src/io/github/proclus381/folio/local/UpdateInstaller.java",
    "src/io/github/proclus381/folio/local/UpdateSource.java",
    "tests/chrome/bridge-check.mjs",
    "tests/chrome/fixtures.py",
    "tests/chrome/mobile-check.mjs",
    "tests/chrome/preferences-check.mjs",
    "web/android.css",
    "web/android.js",
    "web/display.js",
    "web/locale.js",
    "web/preferences.js",
)
FORBIDDEN_PARTS = {".git", ".gradle", ".idea", ".venv", "__pycache__", "node_modules"}
SECRET_SUFFIXES = {
    ".cer", ".crt", ".der", ".dpapi", ".jks", ".key", ".keystore",
    ".p12", ".pem", ".pfx", ".pkcs12", ".ppk",
}
PRIVATE_KEY = re.compile(rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----")
ANDROID_NS = "{http://schemas.android.com/apk/res/android}"


def git(folio, *args):
    return subprocess.check_output(["git", "--no-optional-locks", "-C", str(folio), *args])


def require_local_path(path, directory=False):
    # 检查祖先和目标本身，防止经符号链接、目录联接或挂载点读取外部文件。
    for ancestor in [*reversed(path.parents), path]:
        info = ancestor.lstat()
        if stat.S_ISLNK(info.st_mode) or (
            getattr(info, "st_file_attributes", 0) & stat.FILE_ATTRIBUTE_REPARSE_POINT
        ):
            raise ValueError(f"路径经过重解析点：{ancestor}")
        expected_type = stat.S_ISDIR if ancestor != path or directory else stat.S_ISREG
        if not expected_type(info.st_mode):
            raise ValueError(f"文件类型不符合预期：{ancestor}")


def parts_for(name):
    parts = name.split("/")
    for part in parts:
        lowered = part.casefold()
        if (
            part in {"", ".", ".."} or part.endswith((".", " "))
            or re.search(r'[\\:*?"<>|\x00-\x1f]', part)
            or re.fullmatch(r"(?:aux|con|nul|prn|com[1-9¹²³]|lpt[1-9¹²³])(?:\..*)?", lowered)
            or lowered in FORBIDDEN_PARTS
            or lowered.startswith(".env")
            or Path(part).suffix.casefold() in SECRET_SUFFIXES
        ):
            raise ValueError(f"拒绝打包路径：{name}")
    return parts


def source_paths(root, folio):
    upstream = [name.decode("utf-8") for name in git(folio, "ls-files", "--cached", "-z").split(b"\0") if name]
    if not {"LICENSE", "COPYRIGHT", "index.html"}.issubset(upstream):
        raise ValueError("上游跟踪清单缺少许可证、版权声明或入口文件。")
    names = sorted([f"folio/{name}" for name in upstream] + [f"android/{name}" for name in ANDROID_FILES])
    if len({name.casefold() for name in names}) != len(names):
        raise ValueError("源码清单含有重复或大小写冲突的路径。")
    files = {}
    for name in names:
        path = root.joinpath(*parts_for(name))
        require_local_path(path)
        files[name] = path
    return files, len(upstream)


def release_version(manifest, changelog):
    package = ET.fromstring(manifest)
    version = package.get(ANDROID_NS + "versionName", "")
    code = package.get(ANDROID_NS + "versionCode", "")
    if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version) or not re.fullmatch(r"[1-9][0-9]*", code):
        raise ValueError("请在安卓清单中设置三段式版本号与正整数版本代码。")
    try:
        releases = json.loads(changelog.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise ValueError(f"无法解析 UTF-8 更新日志 changelog.json：{error}") from error
    if not isinstance(releases, list) or not releases or not isinstance(releases[0], dict):
        raise ValueError("changelog.json 必须是非空的版本记录数组，首条记录必须是对象。")
    latest = releases[0]
    if latest.get("version") != version or type(latest.get("code")) is not int or str(latest["code"]) != code:
        raise ValueError(f"请在 changelog.json 首条记录填写安卓清单的版本 {version}（versionCode {code}）。")
    return version


def write_archive(path, files):
    # 固定 ZIP 元数据，同一份源码可生成相同的归档。
    with zipfile.ZipFile(path, "w") as archive:
        for name, source in files.items():
            data = source.read_bytes()
            if PRIVATE_KEY.search(data):
                raise ValueError(f"源码中发现私钥标记：{name}")
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=1)


def verify_archive(path, files, version):
    with zipfile.ZipFile(path) as archive:
        if archive.namelist() != list(files):
            raise ValueError("ZIP 条目与实际源码清单不一致。")
        if release_version(archive.read("android/AndroidManifest.xml"), archive.read("android/changelog.json")) != version:
            raise ValueError("打包期间安卓版本发生改动。")
        for name, source in files.items():
            require_local_path(source)
            # 完整读到结尾时 ZipFile 自行校验 CRC，并另行对照磁盘源码的 SHA-256。
            with archive.open(name) as archived, source.open("rb") as original:
                if hashlib.file_digest(archived, "sha256").digest() != hashlib.file_digest(original, "sha256").digest():
                    raise ValueError(f"源码 SHA-256 不一致：{name}")


def main():
    parser = argparse.ArgumentParser(description="创建并校验 Folio 安卓版源码 ZIP。")
    parser.add_argument("workspace", type=Path, help="包含 folio、android 和 output 的工作区")
    parser.add_argument("--replace", action="store_true", help="用校验通过的新 ZIP 替换现有交付包")
    options = parser.parse_args()

    root = options.workspace.absolute()
    folio = root / "folio"
    output = root / "output"
    require_local_path(folio, directory=True)
    require_local_path(output, directory=True)
    manifest = root / "android" / "AndroidManifest.xml"
    changelog = root / "android" / "changelog.json"
    require_local_path(manifest)
    require_local_path(changelog)
    version = release_version(manifest.read_bytes(), changelog.read_bytes())
    archive_path = output / f"Folio-{version}-source.zip"
    if os.path.lexists(archive_path):
        require_local_path(archive_path)
        if not options.replace:
            raise FileExistsError(f"{archive_path} 已存在；重建时请加 --replace。")
    if git(folio, "status", "--porcelain", "--untracked-files=all"):
        raise ValueError("上游 Folio 工作区有改动，请先确认本次应交付的版本。")
    files, upstream_count = source_paths(root, folio)

    with tempfile.NamedTemporaryFile(dir=output, prefix=".folio-source-", suffix=".tmp", delete=False) as staging:
        staging_path = Path(staging.name)
    try:
        write_archive(staging_path, files)
        verify_archive(staging_path, files, version)
        if git(folio, "status", "--porcelain", "--untracked-files=all"):
            raise ValueError("打包期间上游 Folio 工作区发生改动。")
        with staging_path.open("rb") as finished:
            digest = hashlib.file_digest(finished, "sha256").hexdigest()
        size = staging_path.stat().st_size
        if options.replace:
            if os.path.lexists(archive_path):
                require_local_path(archive_path)
            staging_path.replace(archive_path)
        else:
            # 本脚本面向 Windows，rename 在目标文件已存在时会失败。
            staging_path.rename(archive_path)
    finally:
        staging_path.unlink(missing_ok=True)

    print(f"ZIP: {archive_path}")
    print(f"Files: {len(files)} ({upstream_count} Folio, {len(ANDROID_FILES)} Android)")
    print(f"Bytes: {size}")
    print(f"SHA-256: {digest}")


if __name__ == "__main__":
    main()
