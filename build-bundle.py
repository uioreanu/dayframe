"""Build and sign a Play App Bundle with the checked-in Gradle wrapper."""

import argparse
import os
from pathlib import Path
import shutil
import subprocess


ROOT = Path(__file__).resolve().parent


def run(command, env):
    subprocess.run([str(value) for value in command], cwd=ROOT, env=env, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apk", required=True, type=Path, help="Verified matching public APK")
    parser.add_argument("--tools", required=True, type=Path, help="Android SDK Build Tools folder")
    parser.add_argument("--bundletool", required=True, type=Path, help="Google bundletool JAR")
    parser.add_argument("--jdk", required=True, type=Path, help="JDK folder")
    parser.add_argument("--keystore", required=True, type=Path, help="Existing Dayframe signing key")
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--alias", default="dayframe-dev")
    args = parser.parse_args()

    apk = args.apk.resolve()
    tools = args.tools.resolve()
    bundletool = args.bundletool.resolve()
    jdk = args.jdk.resolve()
    key = args.keystore.resolve()
    if not apk.is_file():
        parser.error(f"Verified APK is missing: {apk}")
    if not key.is_file():
        parser.error("The existing Dayframe signing key is required.")
    if not os.getenv("DAYFRAME_KEY_PASSWORD"):
        parser.error("Set DAYFRAME_KEY_PASSWORD in the environment; never put it in Git.")

    java = jdk / "bin" / "java.exe"
    jarsigner = jdk / "bin" / "jarsigner.exe"
    if not java.is_file() or not jarsigner.is_file():
        parser.error(f"JDK executables are missing from {jdk}")
    for path in (tools / "aapt2.exe", bundletool):
        if not path.is_file():
            parser.error(f"Required Android tool is missing: {path}")

    env = dict(os.environ)
    sdk_root = tools.parent.parent
    env["ANDROID_HOME"] = str(sdk_root)
    env["ANDROID_SDK_ROOT"] = str(sdk_root)
    env.setdefault("ANDROID_USER_HOME", str(ROOT.parent / ".android-user"))
    env.setdefault("GRADLE_USER_HOME", str(ROOT.parent / ".gradle-user"))
    env["JAVA_HOME"] = str(jdk)
    env["PATH"] = str(jdk / "bin") + os.pathsep + env.get("PATH", "")
    gradle = [ROOT / ("gradlew.bat" if os.name == "nt" else "gradlew"),
              "--no-daemon", "--console=plain", "--no-problems-report", "bundleRelease"]
    run(gradle, env)

    unsigned = ROOT / "app" / "build" / "outputs" / "bundle" / "release" / "app-release.aab"
    if not unsigned.is_file():
        parser.error(f"Gradle did not produce the expected bundle: {unsigned}")
    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    run([jarsigner, "-keystore", key, "-storetype", "PKCS12", "-storepass:env",
         "DAYFRAME_KEY_PASSWORD", "-keypass:env", "DAYFRAME_KEY_PASSWORD", "-signedjar",
         output, unsigned, args.alias], env)
    run([jarsigner, "-verify", output], env)
    run([java, "-jar", bundletool, "validate", "--bundle=" + str(output)], env)


if __name__ == "__main__":
    main()
