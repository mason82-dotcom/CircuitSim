import importlib.util
import pathlib
import tempfile
import unittest
spec=importlib.util.spec_from_file_location("catalog",pathlib.Path(__file__).resolve().parents[1]/"scripts/example-catalog.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class Catalog(unittest.TestCase):
    def test_nested_alias_and_default(self):
        x=m.parse_menu("# comment\n+A\n+B\n>x.txt X\n-\nx.txt Alias\n-\n")
        self.assertEqual(len(x["x.txt"]),2)
        self.assertEqual(x["x.txt"][0]["category"],["A","B"])
        self.assertTrue(x["x.txt"][0]["default"])
    def test_reject_bad_menu(self):
        for txt in ("-","+A\nx.txt Title","../x.txt Bad","bad"):
            with self.subTest(txt=txt),self.assertRaises(ValueError):m.parse_menu(txt)
    def test_record_inventory(self):
        self.assertEqual(m.inspect(b"$ 1 0.001\nr 0 0 1 1 0 10\nr 1 1 2 2 0 10")["recordCounts"]["r"],2)
        self.assertEqual(m.inspect(b"<cir><r/></cir>")["format"],"xml")
        with self.assertRaises(ValueError):m.inspect(b" ")
    def test_full_inventory_and_build_integrity(self):
        with tempfile.TemporaryDirectory() as t:
            root=pathlib.Path(t);src=root/"src";dist=root/"dist"
            for p in (src/"circuits",dist/"circuitjs"/"circuits",dist/"examples"):p.mkdir(parents=True)
            names=list(m.REFERENCE)+["extra.txt"]
            (src/"setuplist.txt").write_text("+A\n"+"\n".join(n+" title" for n in names[:-1])+"\n-\n")
            for n in names:
                (src/"circuits"/n).write_text("$ 1\n")
                (dist/"circuitjs"/"circuits"/n).write_text("$ 1\n")
            result=m.generate(src,dist,"abc")
            self.assertEqual(result["upstreamFiles"],6)
            self.assertEqual(result["unlistedFiles"],["extra.txt"])
            (dist/"circuitjs"/"circuits"/names[0]).write_text("changed")
            with self.assertRaises(ValueError):m.generate(src,dist,"abc")
