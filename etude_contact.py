"""Analyse exploratoire hors ligne. Exécuter avec venv/bin/python etude_contact.py [dossier_de_seance]."""
import json
import sys
from itertools import product
from pathlib import Path

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
from scipy.io.wavfile import read
from scipy.signal import butter, sosfilt

folder = Path(sys.argv[1]) if len(sys.argv)>1 else Path('recordings/validation/04706240c35d4449af860fc92d8d4f1a')
labels = {'ground':'Gratte','ball':'Balle d’abord','tee':'Tee','air':'Air','mat':'Tapis','unknown':'Incertain'}
colors = {'ground':'#b94722','ball':'#00796a','tee':'#45648d'}
data = []
for p in folder.glob('*.json'):
    row = json.loads(p.read_text())
    sr, pcm = read(p.with_suffix('.wav'))
    assert sr == 48000
    c = row['center']
    row['x'] = pcm[c-4800:c+1440]/32768.
    data.append(row)
data.sort(key=lambda r:r['time'])


def envelope(x, cutoff=6000, width=12):
    filtered = sosfilt(butter(4, cutoff, btype='high', fs=48000, output='sos'), x)
    power = np.convolve(filtered**2, np.ones(width)/width, 'valid')
    return 10*np.log10(np.maximum(power[3360:],1e-14))


def measure(y):
    # Temps du début des fenêtres RMS. Pas d'usage des étiquettes.
    high = np.flatnonzero(y >= -35)
    if not len(high):
        return np.nan, np.nan
    i = high[0]
    a = max(0,i-288)
    j = a + np.flatnonzero(y[a:i+1] >= -50)[0]
    return (i-j)/48, i


for row in data:
    y = envelope(row['x'])
    rise, i = measure(y)
    row.update(y=y,rise=rise,i=i)
    print(row['id'][:5],row['label'], 'max HF %.1f dBFS, montée %.3f ms' % (max(y),rise))
shots = [r for r in data if r['label'] in colors]
clean = [r for r in shots if not r['rails'] and r['label']!='tee']
if not clean or {r['label'] for r in clean} != {'ground','ball'}:
    sys.exit('Il faut les deux types de coups sur tapis.')
tests = []
for freq,width,gain in product([3000,4500,6000,8000,10000],[6,12,24],[-6,-3,0,3,6]):
    times = np.array([measure(envelope(r['x'],freq,width)+gain)[0] for r in clean])
    mask = np.array([r['label']=='ground' for r in clean])
    g,b = times[mask].min(),times[~mask].max()
    tests.append((freq,width,gain,g,b,g>b,g>=.4>b))
for subset in [tests,[t for t in tests if t[2]==0],[t for t in tests if t[0]==6000 and t[1]==12]]:
    print('Configurations, séparation stricte, seuil 0,40 ms :',len(subset),sum(t[5] for t in subset),sum(t[6] for t in subset))
print('Exemples de limites :',[t[:5] for t in tests if not t[5]][:3])
fig, axes = plt.subplots(len(shots),1,figsize=(9,1.04*len(shots)+2.9),sharex=True)
fig.subplots_adjust(top=.865,bottom=.18,left=.23,right=.96,hspace=.22)
fig.text(.045,.941,'La montée des aigus avant le son fort',weight='bold',size=19,color='#142e38')
fig.text(.045,.902,'Niveau au-dessus de 6 kHz en dBFS   /   Repère 0 = premier passage à −35 dBFS',size=11)
for ax,r in zip(axes,shots):
    y,i,rise = r['y'],r['i'],r['rise']
    col=colors[r['label']]
    if np.isnan(i):
        ax.text(.05,.4,'Seuil non atteint',transform=ax.transAxes)
        continue
    ax.plot((np.arange(len(y))-i)/48,y,color=col,lw=1.5)
    ax.axvspan(-rise,0,color=col,alpha=.16)
    ax.axvline(0,color='#263f47',lw=.8)
    for k in [-50,-35]:
        ax.axhline(k,ls=':',lw=.8,color='#56747b')
    ax.set(xlim=(-3,1),ylim=(-90,-12),yticks=[-50,-35])
    ax.tick_params(length=0,labelsize=9)
    ax.spines[:].set_visible(False)
    ax.text(-.245,.65,labels[r['label']]+(' *' if r['rails'] else ''),color=col,weight='bold',transform=ax.transAxes)
    ax.text(-.245,.22,r['id'][:5]+'   %.2f ms'%rise,transform=ax.transAxes,fontsize=9)
axes[-1].set_xlabel('Temps relatif en millisecondes')
fig.text(.045,.088,'Zone teintée = temps entre −50 et −35 dBFS. Fenêtre RMS de 0,25 ms, décalée de 1 échantillon.\n* Limite numérique atteinte. Prise exclue du test de stabilité. Le repère 0 ne date pas le contact balle.\nLes catégories proviennent des annotations du joueur.',size=10,va='center',linespacing=1.6)
fig.savefig(folder/'montee.pdf')
fig.savefig(folder/'montee.png',dpi=145)
