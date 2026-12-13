"""Build and verify a local Android test APK using the Android SDK and a JDK."""

import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import xml.etree.ElementTree as ET
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parent
MAIN = ROOT / "app" / "src" / "main"
ANDROID_NS = "http://schemas.android.com/apk/res/android"


def run(*arguments):
    subprocess.run([str(argument) for argument in arguments], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--platform", required=True, type=Path, help="Android API 36 folder containing android.jar")
    parser.add_argument("--tools", required=True, type=Path, help="Android SDK Build Tools 36.0.0 folder")
    parser.add_argument("--jdk", type=Path, help="JDK folder, if the JDK is not already on PATH")
    parser.add_argument("--keystore", type=Path, help="Existing Dayframe signing key for an in-place update")
    parser.add_argument("--output", type=Path, default=ROOT / "build" / "Dayframe-dev.apk")
    args = parser.parse_args()
    platform = args.platform.resolve() / "android.jar"
    tools = args.tools.resolve()
    suffix = ".exe" if os.name == "nt" else ""
    aapt = tools / ("aapt2" + suffix)
    align = tools / ("zipalign" + suffix)
    dex_tool = tools / "lib" / "d8.jar"
    signer = tools / "lib" / "apksigner.jar"
    for path in (platform, aapt, align, dex_tool, signer):
        if not path.is_file():
            parser.error(f"Required Android SDK file is missing: {path}")
    java = args.jdk / "bin" / ("java" + suffix) if args.jdk else "java"
    javac = args.jdk / "bin" / ("javac" + suffix) if args.jdk else "javac"
    keytool = args.jdk / "bin" / ("keytool" + suffix) if args.jdk else "keytool"
    out = args.output.resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    key = args.keystore.resolve() if args.keystore else ROOT / ".dayframe-debug.p12"
    if args.keystore and not key.is_file():
        parser.error("The existing signing key is required to build an in-place update.")

    if args.keystore and not os.getenv("DAYFRAME_KEY_PASSWORD"):
        parser.error("Set DAYFRAME_KEY_PASSWORD for your signing keystore.")
    key_password = "env:DAYFRAME_KEY_PASSWORD" if args.keystore else "pass:android"
    with TemporaryDirectory(prefix="dayframe-") as directory:
        work = Path(directory)
        assets = MAIN / "assets"
        manifest = work / "AndroidManifest.xml"
        ET.register_namespace("android", ANDROID_NS)
        tree = ET.parse(MAIN / "AndroidManifest.xml")
        tree.getroot().set("package", "io.github.uioreanu.dayframe")
        tree.write(manifest, encoding="utf-8", xml_declaration=True)
        resources = work / "compiled.zip"
        unsigned = work / "unsigned.apk"
        aligned = work / "aligned.apk"
        classes = work / "classes"
        classes.mkdir()
        run(aapt, "compile", "--dir", MAIN / "res", "-o", resources)
        run(aapt, "link", "-o", unsigned, "-I", platform, "--manifest", manifest,
            "--min-sdk-version", 23, "--target-sdk-version", 36, "--version-code", 11,
            "--version-name", "3.6", "-A", assets, resources)
        java_files = sorted((MAIN / "java").rglob("*.java"))
        run(javac, "--release", 8, "-encoding", "UTF-8", "-classpath", platform, "-d", classes, *java_files)
        bytecode = work / "compiled-java.jar"
        with ZipFile(bytecode, "w", ZIP_DEFLATED) as archive:
            for path in sorted(classes.rglob("*.class")):
                archive.write(path, path.relative_to(classes).as_posix())
        run(java, "-cp", dex_tool, "com.android.tools.r8.D8", "--release", "--lib", platform,
            "--min-api", 23, "--output", work, bytecode)
        with ZipFile(unsigned, "a", ZIP_DEFLATED) as archive:
            archive.write(work / "classes.dex", "classes.dex")
        run(align, "-f", 4, unsigned, aligned)
        if not key.exists():
            run(keytool, "-genkeypair", "-noprompt", "-keystore", key, "-storetype", "PKCS12",
                "-storepass", "android", "-keypass", "android", "-alias", "dayframe-dev",
                "-keyalg", "RSA", "-keysize", 2048, "-validity", 10000, "-dname", "CN=Dayframe development")
        run(java, "-jar", signer, "sign", "--ks", key, "--ks-pass", key_password,
            "--ks-key-alias", "dayframe-dev", "--out", out, aligned)
        run(java, "-jar", signer, "verify", "--verbose", out)
        run(align, "-c", 4, out)
        run(aapt, "dump", "badging", out)


if __name__ == "__main__":
    main()
