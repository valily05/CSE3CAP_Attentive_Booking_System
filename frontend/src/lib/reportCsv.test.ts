import {describe,it,expect} from 'vitest';
import {makeCsv} from './reportCsv';
describe('report CSV',()=>{it('quotes commas, quotes and line breaks and guards spreadsheet formulas',()=>{expect(makeCsv([['Name','Count'],['Smith, "A"\nB',3],['=SUM(A1)',0]])).toBe('\uFEFF"Name","Count"\r\n"Smith, ""A""\nB","3"\r\n"\'=SUM(A1)","0"')})});
