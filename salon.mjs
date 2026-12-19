const menu=[
 {id:'cut',name:'Signature haircut',duration:60,price:3500,detail:'Consultation, wash, precision cut and blow-dry.'},
 {id:'blow',name:'Blowout',duration:45,price:2200,detail:'A fresh wash and a smooth or voluminous finish.'},
 {id:'gloss',name:'Colour & gloss',duration:120,price:8500,detail:'Single-tone colour, shine treatment and styling.'},
 {id:'care',name:'Deep conditioning',duration:45,price:3000,detail:'Hydrating mask, scalp massage and soft finish.'},
 {id:'style',name:'Occasion styling',duration:90,price:5500,detail:'Polished waves, a textured updo or a sleek bun.'}
];
const team=[
 {id:'maya',name:'Maya Khan',role:'Cut & colour specialist',skills:['cut','blow','gloss','care'],open:600,close:1080,off:1,pause:810},
 {id:'zoha',name:'Zoha Ali',role:'Styling specialist',skills:['cut','blow','style'],open:660,close:1140,off:2,pause:870},
 {id:'ina',name:'Ina Shah',role:'Colour & hair care specialist',skills:['blow','gloss','care','style'],open:720,close:1200,off:0,pause:930}
];
const dayMs=86400000;
const dateOf=ms=>new Date(ms).toISOString().slice(0,10);
const stamp=(day,m)=>Date.parse(day+'T00:00:00+05:00')+m*60000;
const overlap=(a,b,c,d)=>a<d&&b>c;
function requireThat(ok,message,http=400){
 if(!ok)throw Object.assign(new Error(message),{http});
}
function string(value,max){
 requireThat(typeof value==='string'&&value.trim()&&value.length<=max&&!/[\x00-\x1f\x7f]/.test(value),'Check the name and contact details.');
 return value.trim().replace(/\s+/g,' ');
}
function available(person,service,day,m,now){
 const end=m+service.duration;
 return person.skills.includes(service.id)&&new Date(day).getUTCDay()!==person.off&&Number.isInteger(m)&&m%15===0&&
 m>=person.open&&end<=person.close&&stamp(day,m)>now&&!overlap(m,end,person.pause,person.pause+30);
}
const columns='reference,service,stylist,day,start,duration,price,state,revision,client,contact';
const clash="SELECT 1 FROM salon_visits WHERE workspace=? AND day=? AND stylist=? AND state IN ('Booked','Completed') AND id<>? AND start<? AND start+duration>?";
const stale='Your appointment has changed. Open My bookings to see the latest details.';
export async function salon(db,workspace,op,data,now=Date.now()){
 requireThat(workspace,'Sign in to use the private studio.',401);
 requireThat(data&&typeof data==='object'&&!Array.isArray(data),'Invalid request.');
 const query=(sql,...args)=>db.prepare(sql).bind(...args);
 const today=dateOf(now+18000000),last=dateOf(Date.parse(today)+60*dayMs);
 const valid=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&dateOf(Date.parse(s))===s;
 if(op==='salon-menu')return {menu,team,today,last,now};
 if(op==='salon-list'){
  return {today,now,visits:(await query('SELECT '+columns+' FROM salon_visits WHERE workspace=? ORDER BY day,start',workspace).all()).results};
 }
 const {reference,revision,start,day,stylist}=data;
 let old;
 if(reference!==undefined||op==='salon-status'||op==='salon-move'){
  requireThat(typeof reference==='string'&&/^RU-[A-F0-9]{12}$/.test(reference),'Invalid reference.');
  old=await query('SELECT * FROM salon_visits WHERE workspace=? AND reference=?',workspace,reference).first();
  requireThat(old,'This booking is unavailable.',404);
  requireThat(old.state==='Booked'&&(op==='salon-slots'||old.revision===revision),stale,409);
  if(op==='salon-status'){
   const future=stamp(old.day,old.start)>now;
   requireThat((future?['Cancelled']:['Completed','No-show']).includes(data.state),'This status is unavailable for the selected time.');
   const result=await query("UPDATE salon_visits SET state=?,revision=revision+1 WHERE workspace=? AND id=? AND revision=? AND state='Booked' RETURNING "+columns,data.state,workspace,old.id,revision).first();
   requireThat(result,stale,409);
   return result;
  }
  requireThat(stamp(old.day,old.start)>now,'This appointment has already started.',409);
 }
 const service=menu.find(s=>s.id===(old?old.service:data.service));
 requireThat(service,'Select a service.');
 const eligible=team.filter(p=>p.skills.includes(service.id)&&(p.id===stylist||stylist==='any'));
 requireThat(eligible.length,'Select a stylist who offers this service.');
 requireThat(valid(day)&&day>=today&&day<=last,'Select a date in the next 60 days.');
 if(op==='salon-slots'){
  const end=dateOf(Math.min(Date.parse(last),Date.parse(day)+6*dayMs));
  const taken=(await query("SELECT day,start,duration,stylist FROM salon_visits WHERE workspace=? AND day BETWEEN ? AND ? AND state IN ('Booked','Completed') AND id<>?",workspace,day,end,old?.id??-1).all()).results;
  const days=[];
  for(let d=day;d<=end;d=dateOf(Date.parse(d)+dayMs)){
   const slots=[];
   for(let m=600;m<1200;m+=15){
    const person=eligible.find(p=>available(p,service,d,m,now)&&!(old?.day===d&&old.start===m&&old.stylist===p.id)&&
      !taken.some(v=>v.day===d&&p.id===v.stylist&&overlap(m,m+service.duration,v.start,v.start+v.duration)));
    if(person)slots.push({start:m,stylist:person.id});
   }
   days.push({day:d,slots});
  }
  return {days};
 }
 requireThat(op==='salon-move'&&old||op==='salon-reserve'&&!old,'Invalid operation.');
 const person=eligible.find(p=>p.id===stylist);
 requireThat(person&&available(person,service,day,start,now),'Choose an available time within this stylist’s shift.');
 const check=[workspace,day,stylist,old?.id??-1,start+service.duration,start];
 let visit;
 // One statement for the availability check and write, scoped to one stylist.
 if(old){
  requireThat(old.day!==day||old.start!==start||old.stylist!==stylist,'Choose another time or stylist.');
  visit=await query(`UPDATE salon_visits SET day=?,start=?,stylist=?,revision=revision+1
   WHERE workspace=? AND id=? AND revision=? AND state='Booked' AND NOT EXISTS (${clash}) RETURNING ${columns}`,
   day,start,stylist,workspace,old.id,revision,...check).first();
 }else{
  const client=string(data.client,60),contact=string(data.contact,100);
  requireThat(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)||(/^\+?[\d ()-]+$/.test(contact)&&/^\d{7,15}$/.test(contact.replace(/\D/g,''))),'Enter a valid email or phone number.');
  const ref='RU-'+crypto.randomUUID().replaceAll('-','').slice(0,12).toUpperCase();
  visit=await query(`INSERT INTO salon_visits(workspace,reference,client,contact,service,price,stylist,day,start,duration)
   SELECT ?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (${clash}) RETURNING ${columns}`,
   workspace,ref,client,contact,service.id,service.price,stylist,day,start,service.duration,...check).first();
 }
 requireThat(visit,'That slot is no longer available or the booking changed. Choose another time.',409);
 return visit;
}
