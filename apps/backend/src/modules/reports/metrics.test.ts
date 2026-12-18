import {it,expect} from 'vitest';
import {net,groupDate} from './metrics.js';
it('descuenta intervalos superpuestos una sola vez y recorta al horario',()=>{
 expect(net(0,480*60000,[[60*60000,120*60000],[90*60000,150*60000],[470*60000,520*60000]])).toBe(380);
 expect(groupDate('2026-01-01','WEEK')).toBe('2025-12-29');
});
