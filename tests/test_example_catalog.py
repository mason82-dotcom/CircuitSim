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
    def test_preview_geometry(self):
        p=m.preview_geometry(b"$ 1\nw 0 0 10 0 0\nr 10 0 10 20 0 1000\no 1 32 0 0 1 1")
        self.assertEqual(p["count"],2)
        self.assertTrue(p["wires"].startswith("M"))
        self.assertEqual(p["symbols"],1)
        self.assertIn("z",p["parts"])
        x=m.preview_geometry(b'<cir><w x="0 0 20 20"/><model><w x="0 0 4 4"/></model></cir>')
        self.assertEqual(x["count"],1)
        self.assertEqual(m.preview_geometry(b"$ 1")["count"],0)
        route=m.preview_geometry(b'<cir><rw x="0 0 40 40">0,0;40,0;40,40</rw><x x="0 0 1000 1000"/></cir>')
        self.assertEqual(route["count"],1)
        self.assertEqual(route["wires"].count("L"),2)
        basic=m.preview_geometry(b"$ 1\nr 0 0 40 0 0 1000\nc 40 0 40 40 0 1e-6\nl 40 40 0 40 0 0.1\nd 0 40 0 0 0 default")
        self.assertEqual(basic["symbols"],4)
    def test_german_catalog_notes_and_inventory(self):
        item={"id":"voltdivide.txt","title":"Voltage Divider","category":["Basics"],"format":"legacy-text","recordCounts":{"r":6,"w":4}}
        d=m.describe(item)
        self.assertEqual(d["categoryDE"],["Grundschaltungen"])
        self.assertEqual(d["noteKind"],"specific")
        self.assertIn("2,5 V",d["expectedDE"])
        self.assertIn({"label":"Widerstand","count":6},d["recordInventory"])
        item["id"]="unknown.txt"
        self.assertEqual(m.describe(item)["noteKind"],"category")
        self.assertEqual(m.describe(item)["expectedDE"],"")
    def test_german_catalog_translates_title_without_changing_original(self):
        item={"id":"custom.txt","title":"CCS Current Adder","category":["Basics"],"format":"legacy-text","recordCounts":{}}
        with tempfile.TemporaryDirectory() as t:
            loc=m.load_german_catalog(pathlib.Path(t))
            d=m.describe(item,loc)
        self.assertEqual(d['titleDE'],'Stromsummierer mit gesteuerter Stromquelle')
        self.assertEqual(item['title'],'CCS Current Adder')
        self.assertNotIn('CCS Current Adder',d['descriptionDE'])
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
