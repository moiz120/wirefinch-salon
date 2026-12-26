import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openStudio, report } from './report.mjs';

const day = '2026-12-19';
const now = Date.parse(day+'T09:00:00+05:00');
const visit = {client:'Fictional Guest', contact:'sample@example.com', day, start:720, stylist:'maya', service:'cut'};

test('Reopening the file preserves the booking and prevents a second sale of that slot', async t => {
  const folder = mkdtempSync(join(tmpdir(),'salon-test-'));
  const file = join(folder,'test.sqlite');
  let studio = openStudio(file);
  t.after(() => { studio.close(); rmSync(folder,{recursive:true}); });
  await studio.call('a','reserve',visit,now);
  studio.close();
  studio = openStudio(file);
  assert.equal(studio.daily('a',day).length,1);
  await assert.rejects(studio.call('a','reserve',visit,now), {http:409});
});

test('Only show the selected studio and date, without customer fields or booking references', async t => {
  const studio = openStudio(':memory:');
  t.after(() => studio.close());
  const first = await studio.call('a','reserve',visit,now);
  await studio.call('b','reserve',visit,now);
  await studio.call('a','reserve',{...visit,day:'2026-12-20'},now);
  const {csv,html} = await report(studio,'a',day);
  assert.equal(csv.trim().split('\r\n').length,2);
  assert.match(csv,/"12:00","13:00","Maya Khan","Signature haircut"/);
  for (const value of [first.client,first.contact,first.reference]) assert.ok(!(html+csv).includes(value));
  assert.throws(()=>studio.daily('','2026-12-19'));
  assert.throws(()=>studio.daily('a','2026-02-30'));
  assert.match((await report(studio,'a','2026-12-22')).html,/No visits/);
});

test('Separate completed and outstanding values, excluding no-shows and cancellations',async t => {
  const studio = openStudio(':memory:');
  t.after(() => studio.close());
  for (const [start,state] of [[600,'Completed'],[660,'No-show'],[720,'Cancelled'],[840,'Booked']]) {
    const v = await studio.call('a','reserve',{...visit,start},now);
    if(state !== 'Booked') await studio.call('a','status',{...v,state},state === 'Cancelled'?now:now+8*3600000);
  }
  const {html,csv} = await report(studio,'a',day);
  assert.equal(html.match(/PKR 3,500/g).length,2);
  assert.match(html,/Missed visits<strong>1<\/strong><small>1 cancelled/);
  assert.equal(csv.trim().split('\r\n').length,5);
});
