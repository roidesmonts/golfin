import io
import unittest
import wave
from pathlib import Path

import numpy as np
from main import detect, HTTPException


def wav(signal, sr):
    out = io.BytesIO()
    with wave.open(out, "wb") as w:
        w.setparams((1, 2, sr, 0, "NONE", ""))
        w.writeframes(signal.astype("<i2").tobytes())
    return out.getvalue()


class TestContact(unittest.TestCase):
    def test_silence_clipping_and_low_frequency(self):
        for sr in [44100, 48000, 96000]:
            x = np.zeros(sr)
            self.assertEqual(detect(wav(x,sr))['prediction'], 'unknown')
            x[int(.3*sr)]=-32768
            self.assertEqual(detect(wav(x,sr))['rails'],1)
            x = 16000*np.sin(2*np.pi*440*np.arange(sr)/sr)
            self.assertEqual(detect(wav(x,sr))['prediction'],'unknown')

    def test_fast_and_progressive(self):
        for sr in [44100,48000,96000]:
            t = np.arange(sr)/sr-.3
            for duration,expected in [(0,'ball'),(.002,'ground')]:
                x = 15000*np.sin(2*np.pi*9000*t)*np.exp(-np.maximum(t,0)*400)
                x[t<0] = 0
                if duration:
                    ramp=(t<0)&(t>=-duration)
                    x[ramp]=1200*np.sin(2*np.pi*9000*t[ramp])*(1+t[ramp]/duration)
                self.assertEqual(detect(wav(x,sr))['prediction'], expected)

    def test_invalid(self):
        for raw in [b"invalid", wav(np.ones(48000),48000)[:-10]]:
            with self.assertRaises(HTTPException):
                detect(raw)

    def test_pilot(self):
        folder = Path('recordings/validation/04706240c35d4449af860fc92d8d4f1a')
        if not folder.exists():
            self.skipTest("Séance pilote locale absente")
        for key,rise in [('3c005',1.771),('af4de',.688),('080d1',.063),('05516',.208),('06aef',1.083)]:
            with wave.open(str(next(folder.glob(key+'*.wav')))) as f:
                x = np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').astype(float)
            trigger = np.flatnonzero(abs(x)>=3276.8)[0]
            result = detect(wav(x[trigger-14400:trigger+33600],48000))
            self.assertAlmostEqual(result['rise'],rise,delta=.0006)
            self.assertEqual(result['prediction'],'ground' if rise>=.4 else 'ball')
            if key=='06aef':
                self.assertGreater(result['late_peak_ms'],0)

    def test_only_one_late_peak_allowed(self):
        sr=48000
        x=np.zeros(sr)
        x[14400:14500]=14000*np.sin(2*np.pi*9000*np.arange(100)/sr)
        reference=detect(wav(x,sr))
        self.assertEqual(reference['prediction'],'ball')
        early=x.copy()
        early[14401]=32767
        self.assertEqual(detect(wav(early,sr))['prediction'],'unknown')
        x[14550]=-32768
        after=detect(wav(x,sr))
        self.assertEqual(after['rise'],reference['rise'])
        self.assertGreater(after['late_peak_ms'],0)
        x[14551]=32767
        self.assertEqual(detect(wav(x,sr))['prediction'],'unknown')

    def test_post_impact_is_separate_from_rise(self):
        for sr in [44100,48000,96000]:
            t = np.arange(sr)/sr-.3
            strike = 15000*np.sin(2*np.pi*9000*t)*np.exp(-np.maximum(t,0)*850)
            strike[t<0] = 0
            solo = detect(wav(strike,sr))
            self.assertEqual(solo['contact'],'ball_only')
            strike += 8000*np.sin(2*np.pi*1000*t)*((t>.006)&(t<.010))
            self.assertEqual(detect(wav(strike,sr))['contact'],'ball_only')
            strike += 6000*np.sin(2*np.pi*9000*t)*((t>.003)&(t<.014))
            sustained = detect(wav(strike,sr))
            self.assertEqual(sustained['contact'],'uncertain')
            self.assertEqual(solo['rise'],sustained['rise'])
            self.assertEqual(sustained['prediction'],'ball')
            strike[round(.308*sr)] = 32767
            clipped = detect(wav(strike,sr))
            self.assertNotIn('hf_ms',clipped)
            self.assertEqual(clipped['contact'],'uncertain')
