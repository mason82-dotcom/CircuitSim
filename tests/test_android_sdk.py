import importlib.util
import pathlib
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("verify_android_sdk", pathlib.Path(__file__).resolve().parents[1] / "scripts/verify-android-sdk.py")
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class SdkMetadata(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name)
        self.platform = self.root / "platforms/android-37.0"
        self.platform.mkdir(parents=True)
        (self.platform / "android.jar").write_bytes(b"fixture")
        signer = self.root / "build-tools/37.0.0/apksigner"
        signer.parent.mkdir(parents=True)
        signer.write_text("#!/bin/sh\n")
        signer.chmod(0o755)
    def write(self, version, extra=""):
        (self.platform / "source.properties").write_text(f"AndroidVersion.ApiLevel={version}\nAndroidVersion.CodeName=\nAndroidVersion.PreviewSdkInt=0\nAndroidVersion.IsBaseSdk=true\nPkg.Revision=2\n"+extra)
    def test_actual_sdk_metadata(self):
        self.write("37.0")
        module.verify(self.root)
    def test_integer_metadata(self):
        self.write("37")
        module.verify(self.root)
    def test_other_versions_rejected(self):
        for version in ("36","37.1","38"):
            with self.subTest(version=version):
                self.write(version)
                with self.assertRaises(ValueError): module.verify(self.root)
    def test_preview_rejected(self):
        self.write("37.0", "AndroidVersion.PreviewSdkInt=1\n")
        with self.assertRaises(ValueError): module.verify(self.root)
    def test_missing_jar_rejected(self):
        self.write("37.0")
        (self.platform/"android.jar").unlink()
        with self.assertRaises(ValueError): module.verify(self.root)

if __name__ == "__main__":
    unittest.main()
