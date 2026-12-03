
import subprocess,sys,os,datetime,zoneinfo
import pandas as pd
os.chdir('/workspace/trading/biztrend')
ET=zoneinfo.ZoneInfo('America/New_York')
now=datetime.datetime.now(ET)
if now.weekday()>=5: sys.exit()
mins=now.hour*60+now.minute
if not (9*60+30<=mins<=16*60+5): sys.exit()
syms=['AXTI','ETHU','SOFI','SPCX','AMAT','WDC','SOXX']
try:
    for l in open('/workspace/trading/analyst-paper-picks.md'):
        c=[x.strip() for x in l.split('|')]
        if len(c)>7 and c[1]==now.strftime('%Y-%m-%d') and c[-2].lower() in('waiting','open','active') and c[2].isalpha(): syms.append(c[2])
except Exception: pass
openf='/workspace/trading/biztrend-open.txt'
held=[s.strip() for s in open(openf).read().split() ] if os.path.exists(openf) else []
out=[]
for s in syms:
    subprocess.run(['python3','fetch_yahoo.py',s,'15m','--prepost'],capture_output=True)
    src='data/yahoo/US.%s_15m_ext.csv'%s
    if not os.path.exists(src): continue
    subprocess.run(['cp',src,'data/US.%s_15m_ext.csv'%s])
    subprocess.run(['python3','biztrend.py','US.%s'%s,'15m_ext','--json'],capture_output=True)
    try: d=pd.read_csv('signals/US.%s_15m_ext_signals.csv'%s)
    except Exception: continue
    d=d.iloc[:-1] if False else d
    # drop forming bar: bar start + 15m > now
    t=pd.to_datetime(d['time'],utc=True).dt.tz_convert(ET)
    d=d[t+pd.Timedelta(minutes=15)<=now].reset_index(drop=True)
    if len(d)<50: continue
    L=d.iloc[-1]; px=L['close']
    z=d.index[d['base_building_confirmed'].astype(bool)]
    zd=d.index[d['base_building_drawn'].astype(bool)]
    low=d.loc[zd[-1],'low'] if len(zd) else None
    zc_recent=len(z)>0 and len(d)-1-z[-1]<=8
    recent=d.tail(3)
    buy=bool(recent['TREND_buy_arrow'].any()); inst=bool(d.tail(8)['smart_money_in'].any())
    fresh_buy=bool(d.tail(2)['TREND_buy_arrow'].any())
    ok=False;why=''
    if zc_recent and low is not None and px>low and (inst or buy): ok=True;why='Base Building confirmed + Smart Money In/buy'
    if fresh_buy and L['trend_rising'] and low is not None and px<=low*1.06: ok=True;why='fresh buy arrow, rising trend, <=6% above Base Building'
    inwin=10*60<=mins<=14*60+30
    if ok and inwin and s not in held: out.append('ENTRY CANDIDATE %s px=%.4f low=%s %s bar=%s'%(s,px,low,why,L['time']))
    if s in held:
        x=d.tail(2)
        sig=[c for c in ['TREND_sell_arrow','smart_money_out','topping_confirmed'] if x[c].astype(bool).any()]
        if sig: out.append('EXIT SIGNAL held %s px=%.4f %s'%(s,px,sig))
if held and mins>=15*60+30: out.append('FLAT BY 15:50 ET: close held '+str(held))
if mins>=15*60+30: out.append('LAST RUN OF SESSION: send Paper Biz scorecard for the day from /workspace/trading/biztrend-paper-log.md')
if out: print('\n'.join(out)+'\nTime ET '+now.strftime('%H:%M')+'. Follow routine rules (quote/spread check, limit order, log, WakeParent on fills). Open positions file: biztrend-open.txt (symbols, whitespace separated) - update on fill.')
