import importlib.util
import pathlib
import unittest
import xml.etree.ElementTree as ET

spec=importlib.util.spec_from_file_location("annotations",pathlib.Path(__file__).resolve().parents[1]/"scripts/localize-examples.py")
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)

class GermanExamples(unittest.TestCase):
    def test_legacy_records_preserve_parameters(self):
        raw=b"$ 1 0.00001\nr 0 0 10 0 0 1000\nx 0 0 50 10 4 18 row\\sselect\nx 0 0 50 10 0 18 input\n174 1 2 3 4 0 1000 0.5 Load Current\n172 1 2 3 4 0 6 5 5 0 0 0.5 Base Voltage\n38 3 0 0 1 Duty\\sCycle\no 9 8 0 34 6.0 0.01 0 -1 output\n"
        out,report=m.localize(raw)
        self.assertEqual(out.decode(),"$ 1 0.00001\nr 0 0 10 0 0 1000\nx 0 0 50 10 4 18 Zeilenauswahl\nx 0 0 50 10 0 18 Eingang\n174 1 2 3 4 0 1000 0.5 Laststrom\n172 1 2 3 4 0 6 5 5 0 0 0.5 Basisspannung\n38 3 0 0 1 Tastgrad\no 9 8 0 34 6.0 0.01 0 -1 Ausgang\n")
        self.assertEqual(report["changed"],6)
    def test_xml_electrical_keys_and_data_preserved(self):
        raw=b'<cir><x x="0 0 20 20" f="0" te="input"/><ln te="input"/><ext nm="input"/><adj en="Duty Cycle" st="Duty Cycle" mn="0" mx="100"/><o x="output" en="2"/><cc mo="input"/><ROM>0: 60 52</ROM><ins>1=F = A or B\n0x30=MOV A,{a &amp; 15}</ins></cir>'
        out,report=m.localize(raw)
        x=ET.fromstring(out)
        self.assertEqual(x.find("x").get("te"),"Eingang")
        self.assertEqual(x.find("ln").get("te"),"input")
        self.assertEqual(x.find("ext").get("nm"),"input")
        self.assertEqual(x.find("adj").attrib,{"en":"Duty Cycle","st":"Tastgrad","mn":"0","mx":"100"})
        self.assertEqual(x.find("o").attrib,{"x":"Ausgang","en":"2"})
        self.assertEqual(x.find("cc").get("mo"),"input")
        self.assertEqual(x.find("ROM").text,"0: 60 52")
        self.assertEqual(x.find("ins").text,"1=F = A ODER B\n0x30=MOV A,{a & 15}")
        self.assertEqual(report["changed"],4)
    def test_custom_logic_preserves_truth_table(self):
        raw=br"! smiley 0 S2,S1,S0 A,B,C,D,E,F,G,H smiley\sgenerator 000\q00111100\n"
        out,report=m.localize(raw)
        self.assertEqual(out,raw.replace(br"smiley\sgenerator",b"Smiley-Generator"))
        self.assertEqual(report["changed"],1)
    def test_technical_unchanged(self):
        raw=b"x 0 0 10 0 0 20 R1\nx 0 0 10 0 0 20 %2b\n"
        self.assertEqual(m.localize(raw)[0],raw)
    def test_unknown_display_text_fails_closed(self):
        with self.assertRaises(ValueError):
            m.localize(b"x 0 0 10 0 0 20 Unknown label\n")
    def test_escape_roundtrip(self):
        self.assertEqual(m.decode(m.encode("A + B = 2 & 3 #\nTest")),"A + B = 2 & 3 #\nTest")
