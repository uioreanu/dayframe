"""Build a signed Play bundle from a verified APK using official Android tools."""
import argparse
import os
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from zipfile import ZipFile, ZIP_DEFLATED


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['apk', 'tools', 'bundletool', 'jdk', 'keystore', 'output']:
        parser.add_argument('--' + name, required=True, type=Path)
    parser.add_argument('--alias', default='dayframe-dev')
    args = parser.parse_args()
    if not os.getenv('DAYFRAME_KEY_PASSWORD'):
        parser.error('Set DAYFRAME_KEY_PASSWORD in the environment; never put it in Git.')
    java = args.jdk / 'bin/java.exe'
    signer = args.jdk / 'bin/jarsigner.exe'
    def run(*cmd):
        subprocess.run([str(x) for x in cmd], check=True)
    with TemporaryDirectory(prefix='dayframe-bundle-') as folder:
        work = Path(folder)
        proto = work / 'proto.zip'
        run(args.tools / 'aapt2.exe', 'convert', '--output-format', 'proto', '-o', proto, args.apk)
        module = work / 'base.zip'
        with ZipFile(proto) as source, ZipFile(module, 'w', ZIP_DEFLATED) as target:
            for name in source.namelist():
                if name == 'AndroidManifest.xml':
                    target.writestr('manifest/AndroidManifest.xml', source.read(name))
                elif name.endswith('.dex') and '/' not in name:
                    target.writestr('dex/' + name, source.read(name))
                elif name == 'resources.pb' or name.startswith(('assets/', 'res/')):
                    target.writestr(name, source.read(name))
        run(java, '-jar', args.bundletool, 'build-bundle', '--modules=' + str(module),
            '--output=' + str(args.output.resolve()), '--overwrite')
        run(java, '-jar', args.bundletool, 'validate', '--bundle=' + str(args.output.resolve()))
        run(signer, '-keystore', args.keystore, '-storepass:env', 'DAYFRAME_KEY_PASSWORD',
            args.output, args.alias)
        run(signer, '-verify', args.output)


if __name__ == '__main__':
    main()
