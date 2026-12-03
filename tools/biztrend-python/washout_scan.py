
import sys, os, json, subprocess, pandas as pd
sys.path.insert(0,'.')
from fetch_yahoo import fetch
NY='America/New_York'
syms=['QQQ','AXTI','AMAT','SOXX','COHR','WDC','META','SOFI','SPCX']
today=pd.Timestamp.now(tz=NY).normalize()
now=pd.Timestamp.now(tz=NY)
out={}
def load(p):
    d=pd.read_csv(p); d['time']=pd.to_datetime(d['time'],utc=True).dt.tz_convert(NY); return d
for s in syms+['ETH-USD']:
    try:
        y=fetch(s,'15m','5d',True)
        y=y[y['time']+pd.Timedelta(minutes=15)<=now]  # closed bars only
        name='US.'+s
        p=f'data/{name}_15m_ext.csv'
        if s!='ETH-USD' and os.path.exists(p):
            old=load(p)[['time','open','high','low','close','volume']]
            old=old[~old['time'].isin(y['time'])]
            full=pd.concat([old,y]).sort_values('time').reset_index(drop=True)
            full.to_csv(p,index=False)
        else:
            full=y
        t=y[y['time']>=today]
        prev=y[y['time']<today]
        prevclose=prev[(prev['time'].dt.hour<16)]['close'].iloc[-1] if s!='ETH-USD' else prev['close'].iloc[-1]
        rth=t[(t['time'].dt.hour*60+t['time'].dt.minute>=570)]
        v=rth if rth['volume'].sum()>0 else t
        tp=(v.high+v.low+v.close)/3
        vwap=(tp*v.volume).sum()/max(v.volume.sum(),1)
        lowi=t['low'].idxmin()
        last=t.iloc[-1]
        r={'last_bar':str(last.time)[11:16],'close':round(last.close,3),'vwap':round(vwap,3),'prevclose':round(prevclose,3),
           'low':round(t.low.min(),3),'low_t':str(t.loc[lowi,'time'])[11:16],'lowpct':round((t.low.min()/prevclose-1)*100,2),
           'chg':round((last.close/prevclose-1)*100,2),'hi':round(t.high.max(),3)}
        if s not in ('QQQ','ETH-USD'):
            h=f'data/{name}_1h_ext.csv'
            subprocess.run(['python3','resample.py',p,'/tmp/w1h.csv','1h','--extended'],capture_output=True)
            n=load('/tmp/w1h.csv')
            if os.path.exists(h):
                o=load(h)[['time','open','high','low','close','volume']]
                o=o[~o['time'].isin(n['time'])]
                n=pd.concat([o,n]).sort_values('time')
            # drop forming 1h bar
            n=n[n['time']+pd.Timedelta(hours=1)<=now]
            n.to_csv(h,index=False)
            subprocess.run(['python3','biztrend.py',name,'1h_ext','--keep-live'],capture_output=True)
            sg=pd.read_csv(f'signals/{name}_1h_ext_signals.csv')
            tc=[c for c in sg.columns if c in ('time','datetime','timestamp')][0]
            sg[tc]=pd.to_datetime(sg[tc],utc=True).dt.tz_convert(NY)
            recent=sg[sg[tc]>=today-pd.Timedelta(days=1)]
            labs=[]
            for c in ['smart_money_in','base_building_confirmed','base_building_drawn','TREND_buy_arrow','smart_money_out']:
                if c in sg.columns:
                    for tt in recent[recent[c].astype(bool)][tc]: labs.append(f"{c.split('_')[-1] if 'zhudi' not in c else c}@{str(tt)[5:16]}")
            r['1h_last']=str(sg[tc].iloc[-1])[5:16]; r['1h_labels']=labs
        out[s]=r
    except Exception as e:
        out[s]={'err':repr(e)[:200]}
print(json.dumps(out,ensure_ascii=False,indent=0))
