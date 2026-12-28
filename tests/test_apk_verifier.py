import importlib.util
import pathlib
import tempfile
import unittest
import zipfile

spec=importlib.util.spec_from_file_location("verify_apk",pathlib.Path(__file__).resolve().parents[1]/"scripts/verify-apk.py")
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class ApkVerifier(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=pathlib.Path(temp.name)
        self.dist=self.root/"dist"
        self.dist.mkdir()
        for name in ("index.html","circuitjs.html","examples/dc-divider.txt","instruments.mjs","projects.mjs","tools.mjs","COPYING.txt"):
            p=self.dist/name
            p.parent.mkdir(parents=True,exist_ok=True)
            p.write_text(name)
        self.apk=self.root/"app.apk"
        self.badging="package: name='io.github.mason82dotcom.circuitsim' versionCode='5'\nsdkVersion:'26'\ntargetSdkVersion:'37'\n"
    def pack(self,omit=None,modify=None):
        with zipfile.ZipFile(self.apk,"w") as z:
            z.writestr("AndroidManifest.xml",b"fixture")
            z.writestr("classes.dex",b"fixture")
            for p in self.dist.rglob("*"):
                if not p.is_file():continue
                name=p.relative_to(self.dist).as_posix()
                if name==omit:continue
                z.writestr("assets/site/"+name,b"altered" if name==modify else p.read_bytes())
    def test_exact_assets(self):
        self.pack()
        self.assertEqual(module.verify(self.apk,self.dist,self.badging)["assetCount"],7)
    def test_modern_aapt2_min_sdk(self):
        self.pack()
        self.assertEqual(module.verify(self.apk,self.dist,self.badging.replace("sdkVersion:", "minSdkVersion:"))["minSdk"],26)
    def test_wrong_min_sdk(self):
        self.pack()
        with self.assertRaises(ValueError):module.verify(self.apk,self.dist,self.badging.replace("sdkVersion:'26'","minSdkVersion:'27'"))
    def test_missing_asset(self):
        self.pack(omit="tools.mjs")
        with self.assertRaises(ValueError):module.verify(self.apk,self.dist,self.badging)
    def test_modified_asset(self):
        self.pack(modify="index.html")
        with self.assertRaises(ValueError):module.verify(self.apk,self.dist,self.badging)
    def test_wrong_target(self):
        self.pack()
        with self.assertRaises(ValueError):module.verify(self.apk,self.dist,self.badging.replace("'37'","'36'"))
    def test_internet_permission(self):
        self.pack()
        with self.assertRaises(ValueError):module.verify(self.apk,self.dist,self.badging+"uses-permission: name='android.permission.INTERNET'\n")

if __name__=="__main__":unittest.main()
