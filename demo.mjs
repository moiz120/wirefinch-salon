import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import {salon} from './salon.mjs';
const now=Date.parse('2026-12-19T10:00:00+05:00');
function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const db={prepare(q){const st=sql.prepare(q);return {bind(...args){return {
   run:()=>st.run(...args),all:()=>({results:st.all(...args)}),first:()=>st.get(...args)
 }}}}};
 return (op,input={},user='owner',clock=now)=>salon(db,user,"salon-"+op,input,clock);
}
// Fixed Saturday so this example is repeatable in any time zone.
const api=setup();
const request={client:'Sample Guest',contact:'guest@example.com',service:'cut',stylist:'maya',day:'2026-12-19',start:720};
const first=await api('reserve',request);
console.log('12:00 PKT • Maya booked for a haircut at PKR',first.price);
const {days}=await api('slots',{service:'cut',stylist:'any',day:request.day});
console.log('Another stylist free at noon:',days[0].slots.find(s=>s.start===720)?.stylist);
const changed=await api('move',{...first,start:840});
console.log('Moved to 14:00 PKT • revision',changed.revision);
const final=await api('status',{...changed,state:'Cancelled'});
console.log('Final state:',final.state);
