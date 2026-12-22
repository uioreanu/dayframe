"""Build and sign a Dayframe APK using the checked-in Gradle wrapper."""

import argparse
import os
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parent


def run(command, env):
    subprocess.run([str(value) for value in command], cwd=ROOT, env=env, check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--platform", required=True, type=Path, help="Android SDK platform folder, e.g. android-36")
    parser.add_argument("--tools", required=True, type=Path, help="Android SDK Build Tools folder")
    parser.add_argument("--jdk", type=Path, help="JDK folder, if the JDK is not already on PATH")
    parser.add_argument("--keystore", type=Path, help="Existing Dayframe signing key for an in-place update")
    parser.add_argument("--application-id", default="io.github.uioreanu.dayframe")
    parser.add_argument("--version-code", type=int, default=22)
    parser.add_argument("--version-name", default="3.10.5")
    parser.add_argument("--output", type=Path, default=ROOT / "build" / "Dayframe-dev.apk")
    args = parser.parse_args()

    platform = args.platform.resolve()
    tools = args.tools.resolve()
    for path in (platform / "android.jar", tools / "aapt2.exe", tools / "zipalign.exe", tools / "lib" / "apksigner.jar"):
        if not path.is_file():
            parser.error(f"Required Android SDK file is missing: {path}")
    if not (ROOT / "gradlew.bat").is_file():
        parser.error("The Gradle wrapper is missing from this source checkout.")

    suffix = ".exe" if os.name == "nt" else ""
    java = args.jdk.resolve() / "bin" / ("java" + suffix) if args.jdk else None
    env = dict(os.environ)
    sdk_root = platform.parent.parent
    env["ANDROID_HOME"] = str(sdk_root)
    env["ANDROID_SDK_ROOT"] = str(sdk_root)
    env.setdefault("ANDROID_USER_HOME", str(ROOT.parent / ".android-user"))
    env.setdefault("GRADLE_USER_HOME", str(ROOT.parent / ".gradle-user"))
    env["ORG_GRADLE_PROJECT_dayframeApplicationId"] = args.application_id
    env["ORG_GRADLE_PROJECT_dayframeVersionCode"] = str(args.version_code)
    env["ORG_GRADLE_PROJECT_dayframeVersionName"] = args.version_name
    if args.jdk:
        if not java.is_file():
            parser.error(f"JDK java executable is missing: {java}")
        env["JAVA_HOME"] = str(args.jdk.resolve())
        env["PATH"] = str(java.parent) + os.pathsep + env.get("PATH", "")

    gradle = [ROOT / "gradlew.bat" if os.name == "nt" else ROOT / "gradlew",
              "--no-daemon", "--console=plain", "--no-problems-report", "assembleRelease"]
    run(gradle, env)

    unsigned = ROOT / "app" / "build" / "outputs" / "apk" / "release" / "app-release-unsigned.apk"
    if not unsigned.is_file():
        parser.error(f"Gradle did not produce the expected APK: {unsigned}")
    output = args.output.resolve()
    output.parent.mkdir(parents=True, exist_ok=True)
    key = args.keystore.resolve() if args.keystore else ROOT / ".dayframe-debug.p12"
    if args.keystore and not key.is_file():
        parser.error("The existing signing key is required to build an in-place update.")

    keytool = args.jdk.resolve() / "bin" / ("keytool" + suffix) if args.jdk else Path("keytool" + suffix)
    java_command = args.jdk.resolve() / "bin" / ("java" + suffix) if args.jdk else Path("java" + suffix)
    align = tools / ("zipalign" + suffix)
    signer = tools / "lib" / "apksigner.jar"
    key_password = "env:DAYFRAME_KEY_PASSWORD" if os.getenv("DAYFRAME_KEY_PASSWORD") else "pass:android"
    if not key.exists():
        run([keytool, "-genkeypair", "-noprompt", "-keystore", key, "-storetype", "PKCS12",
             "-storepass", "android", "-keypass", "android", "-alias", "dayframe-dev",
             "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000", "-dname", "CN=Dayframe development"], env)

    aligned = output.with_name(output.stem + "-aligned.apk")
    run([align, "-f", "4", unsigned, aligned], env)
    run([java_command, "-jar", signer, "sign", "--ks", key, "--ks-pass", key_password,
         "--ks-key-alias", "dayframe-dev", "--out", output, aligned], env)
    run([java_command, "-jar", signer, "verify", "--verbose", output], env)
    run([align, "-c", "4", output], env)
    run([tools / ("aapt2" + suffix), "dump", "badging", output], env)
    aligned.unlink(missing_ok=True)


if __name__ == "__main__":
    main()
