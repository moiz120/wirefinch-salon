import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {salon} from './salon.mjs';
import test from 'node:test';
const now=Date.parse('2026-12-19T10:00:00+05:00');
function setup(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const db={prepare(q){const st=sql.prepare(q);return {bind(...args){return {
   run:()=>st.run(...args),all:()=>({results:st.all(...args)}),first:()=>st.get(...args)
 }}}}};
 return (op,input={},user='owner',clock=now)=>salon(db,user,"salon-"+op,input,clock);
}
const cut={client:'Sample Guest',contact:'guest@example.com',service:'cut',stylist:'maya',day:'2026-12-19',start:720};
test('The menu sets prices and durations, even when the caller supplies its own',async()=>{
 const api=setup(),{menu,team,today}=await api('menu');
 assert.deepEqual([menu.length,team.length,today],[5,3,cut.day]);
 const v=await api('reserve',{...cut,price:0,duration:1});
 assert.deepEqual([v.price,v.duration,v.state],[3500,60,'Booked']);
 assert.match(v.reference,/^RU-[A-F0-9]{12}$/);
});
test('Enforce shifts, specialities, breaks, days off, contact and time limits',async()=>{
 const api=setup();
 for(const change of [{start:600},{start:780},{start:810},{start:1035},{start:671},{day:'2026-12-21'},{day:'2027-02-28'},{stylist:'ina'},{contact:'?'}])
  await assert.rejects(api('reserve',{...cut,...change}),{http:400});
 assert.equal((await api('list')).visits.length,0);
});
test('Two simultaneous requests for the same chair produce one booking',async()=>{
 const api=setup();
 const attempts=await Promise.allSettled([api('reserve',cut),api('reserve',cut)]);
 assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
 await assert.rejects(api('reserve',{...cut,start:735}),{http:409});
 const {days}=await api('slots',{...cut,stylist:'any'});
 assert.equal(days[0].slots.find(x=>x.start===720).stylist,'zoha');
 await api('reserve',{...cut,stylist:'zoha'});
 assert.equal((await api('list')).visits.length,2);
});
test('A failed move preserves the original visit. Stale changes cannot overwrite a new one',async()=>{
 const api=setup(),v=await api('reserve',cut);
 await api('reserve',{...cut,stylist:'zoha'});
 await assert.rejects(api('move',{...v,stylist:'zoha'}),{http:409});
 const moved=await api('move',{...v,start:840});
 assert.equal(moved.revision,v.revision+1);
 await assert.rejects(api('status',{...v,state:'Cancelled'}),{http:409});
 await api('reserve',cut);
 await api('status',{...moved,state:'Cancelled'});
 await api('reserve',{...cut,start:840});
});
test('Separate workspaces cannot see or alter one another’s appointments',async()=>{
 const api=setup(),v=await api('reserve',cut);
 assert.deepEqual((await api('list',{},'second')).visits,[]);
 await assert.rejects(api('move',{...v,start:840},'second'),{http:404});
 await api('reserve',cut,'second');
 await assert.rejects(api('list',{},''),{http:401});
});
test('Only started visits allow attendance updates, and final states are locked',async()=>{
 for(const state of ['Completed','No-show']){
  const api=setup(),v=await api('reserve',cut),later=now+3*3600000;
  await assert.rejects(api('status',{...v,state}),{http:400});
  await assert.rejects(api('status',{...v,state:'Cancelled'},'owner',later),{http:400});
  const updated=await api('status',{...v,state},'owner',later);
  assert.equal(updated.state,state);
  await assert.rejects(api('status',updated,'owner',later),{http:409});
 }
});
