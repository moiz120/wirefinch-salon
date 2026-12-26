import { DatabaseSync } from 'node:sqlite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { salon } from './salon.mjs';

// Local adapter for the scheduling engine. Keep the database outside any public web root.
export function openStudio(file) {
  const sql = new DatabaseSync(file);
  try {
    sql.exec('PRAGMA busy_timeout=3000; BEGIN IMMEDIATE');
    if (!sql.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='salon_visits'").get()) {
      sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
    }
    sql.exec('COMMIT');
  } catch (error) {
    sql.close();
    throw error;
  }
  const db = {
    prepare(query) {
      const stmt = sql.prepare(query);
      return {
        bind(...args) {
          return {
            all: () => ({results: stmt.all(...args)}),
            first: () => stmt.get(...args),
            run: () => stmt.run(...args)
          };
        }
      };
    }
  };
  return {
    close: () => sql.close(),
    call: (workspace, op, data, now) => salon(db, workspace, 'salon-' + op, data, now),
    daily(workspace, day) {
      if (typeof workspace !== 'string' || !workspace.trim()) throw Error('Workspace required');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) ||
          new Date(day).toISOString().slice(0,10) !== day) throw Error('Invalid day');
      // Exclude names, references and contact details from both exports.
      return sql.prepare(`
        SELECT stylist, service, start, duration, state, price
        FROM salon_visits WHERE workspace = ? AND day = ?
        ORDER BY start, stylist, id`).all(workspace, day);
    }
  };
}

const two = n => String(n).padStart(2,'0');
const clock = m => two(Math.floor(m / 60)) + ':' + two(m % 60);
const money = n => n.toLocaleString('en-US');
const escape = v => String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
function cell(value) {
  const s = String(value);
  return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" : '') + s.replaceAll('"','""') + '"';
}

export async function report(studio, workspace, day) {
  const {team, menu} = await studio.call(workspace, 'menu', {});
  const rows = studio.daily(workspace, day);
  const name = (list,id) => list.find(x => x.id === id)?.name ?? 'Unknown';
  const count = state => rows.filter(v => v.state === state).length;
  const total = state => rows.filter(v => v.state === state).reduce((sum,v) => sum + v.price, 0);
  const table = rows.map(v => [clock(v.start), clock(v.start + v.duration),
    name(team,v.stylist), name(menu,v.service), v.state, v.price]);
  const headings = ['Start PKT','End PKT','Stylist','Service','Status','List price (PKR)'];
  const csv = [['Date',...headings], ...table.map(r => [day,...r])]
    .map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
  const cards = [
    ['Completed services', 'PKR ' + money(total('Completed')), count('Completed') + ' completed'],
    ['Still booked', 'PKR ' + money(total('Booked')), count('Booked') + ' booked'],
    ['Missed visits', count('No-show'), count('Cancelled') + ' cancelled separately']
  ];
  const html = `<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Studio day report · ${day}</title>
<style>
*{box-sizing:border-box}body{margin:0 auto;padding:4vw;max-width:1110px;background:#f6f5ef;color:#183e38;font:16px/1.55 system-ui}
header,section{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap}
header{padding-bottom:18px;border-bottom:1px solid #aac3b5;letter-spacing:.08em;font-size:13px}
h1{font:normal clamp(36px,5vw,58px) Georgia;margin:32px 0 24px}
article{background:white;border:1px solid #e1e5df;padding:22px;flex:1 1 215px;border-radius:14px}
article:first-child{background:#164c41;color:white}strong{font-size:29px;display:block;margin:6px 0}
small{opacity:.84}div{overflow-x:auto;margin:26px 0 14px;background:white;border-radius:14px}
table{width:100%;border-collapse:collapse;text-align:left;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:14px}
th,td{padding:16px;border-bottom:1px solid #eef0ed}th{background:#dfeadf;font-size:13px}tr>*:last-child{text-align:right}
[data-state="No-show"]{color:#9c472d;font-weight:600}p{font-size:14px;color:#47635b}
</style><header><b>WIREFINCH / STUDIO</b><span>${day} · Pakistan time</span></header>
<h1>Daily appointments</h1>
<section>${cards.map(([label,value,detail]) => `<article>${label}<strong>${value}</strong><small>${detail}</small></article>`).join('')}</section>
<div><table><thead><tr>${headings.map(h=>'<th>'+h+'</th>').join('')}</tr></thead>
<tbody>${table.map(r=>'<tr>'+r.map((v,i)=>i===4 ? '<td data-state="'+escape(v).replaceAll('"','&quot;')+'">'+escape(v)+'</td>' : '<td>'+escape(i===5?money(v):v)+'</td>').join('')+'</tr>').join('') || '<tr><td colspan="6">No visits for this day.</td></tr>'}</tbody></table></div>
<p>Values use list prices. This report does not track payments. Cancelled and missed visits are excluded from both PKR totals.</p></html>`;
  return {html,csv};
}

if (import.meta.main) {
  const dir = 'studio-output';
  mkdirSync(dir, {recursive:true});
  const studio = openStudio(join(dir, 'example.sqlite'));
  const day = '2026-12-19';
  const workspace = 'fictional-example';
  try {
    if (!studio.daily(workspace,day).length) {
      const data = [
        ['maya','cut',660,'Completed'], ['zoha','blow',720,'No-show'],
        ['ina','care',810,'Completed'], ['maya','gloss',855,'Booked'],
        ['zoha','style',960,'Booked'], ['ina','care',1035,'Cancelled']
      ];
      for (const [stylist,service,start,state] of data) {
        const before = Date.parse(day+'T09:00:00+05:00');
        const v = await studio.call(workspace,'reserve',{
          client:'Sample Guest', contact:'guest@example.com', day, stylist, service, start
        },before);
        if (state !== 'Booked') {
          await studio.call(workspace,'status',{...v,state},
            state === 'Cancelled' ? before : Date.parse(day+'T19:00:00+05:00'));
        }
      }
    }
    const {html,csv} = await report(studio,workspace,day);
    writeFileSync(join(dir,'day.html'),html.replace('WIREFINCH / STUDIO','WIREFINCH / STUDIO · SAMPLE DATA'));
    writeFileSync(join(dir,'day.csv'),csv);
    console.log('Open studio-output/day.html or import studio-output/day.csv into your spreadsheet.');
  } finally {
    studio.close();
  }
}
