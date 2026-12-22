import { describe, expect, it } from 'vitest';
import { numeric, selectContracts, optionWalls } from './moomoo';
describe('Moomoo option context', () => {
  const c = (code: string, side: string, strike: number, expiry = '2026-12-24') => ({ code: `US.${code}`, option_type: side, strike_price: strike, strike_time: expiry });
  it('bounds expiry, distance and side instead of inventing targets', () => {
    const selected = selectContracts([c('P13','PUT',13), c('P14','PUT',14), c('C15','CALL',15), c('P5','PUT',5), c('OLD','PUT',13,'2026-12-01'), c('LATER','CALL',15,'2027-01-01')], 13.87, '2026-12-22');
    expect(selected.map(c => c.code)).toEqual(['US.C15','US.P13']);
    const walls = optionWalls(selected, [{ code:'US.P13',option_open_interest:120 }, { code:'US.C15',option_open_interest:240 }]);
    expect(walls.putFloor?.strike).toBe(13); expect(walls.callWall?.strike).toBe(15);
  });
  it('uses highest real OI and never converts missing OI to zero or a fake wall', () => {
    const selected = selectContracts([c('P13','PUT',13),c('P12','PUT',12), c('C15','CALL',15)],13.87,'2026-12-22');
    expect(optionWalls(selected,[{code:'US.P13',option_open_interest:5},{code:'US.P12',option_open_interest:100}]).putFloor?.strike).toBe(12);
    expect(optionWalls(selected,[]).callWall).toBeNull(); expect(numeric(null)).toBeNull();
  });
  it('caps contract reads at 40 total', () => {
    const raw = Array.from({length:50},(_,i)=>[c(`P${i}`,'PUT',100-i*.1),c(`C${i}`,'CALL',100+i*.1)]).flat();
    expect(selectContracts(raw,100,'2026-12-22')).toHaveLength(40);
  });
});