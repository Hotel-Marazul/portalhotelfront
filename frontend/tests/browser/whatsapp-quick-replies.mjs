const { chromium } = await import(process.env.PORTALHOTEL_PLAYWRIGHT_MODULE ?? 'playwright');
import assert from 'node:assert/strict';
const browser = await chromium.launch({headless:true, executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args:['--no-sandbox']});
const base = process.env.PORTALHOTEL_QA_URL ?? 'http://127.0.0.1:3313';
// Somente fixtures: todas as chamadas /api são interceptadas, incluindo envio.
const replies = [{id:'11111111-1111-4111-8111-111111111111',shortcut:'pix',title:'Pedir Pix',body:'Oi {nome}: {chave_pix}',active:true,version:1,updatedAt:new Date().toISOString()}];
const facts = [];
let sends=0;
const results=[];
try {
for (const role of ['admin','receptionist']) {
 let delayExpansion = 0;
 let failSearch = false;
 const context = await browser.newContext({viewport:{width:1440,height:900}});
 await context.addCookies([{name:'auth_token',value:'synthetic-browser-cookie',url:base}]);
 await context.route('**/api/**', async route => {
  const req=route.request(); const url=new URL(req.url()); const path=url.pathname;
  let body={}; let status=200;
  if(path==='/api/User/me') body={id:'fixture-user',email:`${role}@example.test`,role};
  else if(path.endsWith('/status')) body={enabled:true,connectionState:'open',ai:{available:false,reason:'disabled'}};
  else if(path.endsWith('/queue/count')) body={count:1};
  else if(path.endsWith('/quick-replies')) {
   if (failSearch) { await route.fulfill({ status:503, headers:{'access-control-allow-origin':base,'access-control-allow-credentials':'true'},body:'temporarily unavailable' }); return; }
   if(req.method()==='POST'){const input=req.postDataJSON();replies.push({...input,shortcut:input.shortcut.replace(/^\//,'').toLowerCase(),id:'22222222-2222-4222-8222-222222222222',active:true,version:1,updatedAt:new Date().toISOString()});body=replies.at(-1);status=201;}
   else body={items:replies.filter(r=>r.title.toLowerCase().includes((url.searchParams.get('search')??'').toLowerCase())||r.shortcut.includes(url.searchParams.get('search')??'')),hasMore:false,page:1};
  }
  else if(path.endsWith('/hotel-knowledge')) {
   if(req.method()==='POST'){facts.push({...req.postDataJSON(),id:'44444444-4444-4444-8444-444444444444',active:true,version:1,updatedAt:new Date().toISOString()});body=facts.at(-1);status=201;}
   else body={items:facts.filter(f=>role==='admin'||f.visibility==='public'),hasMore:false,page:1};
  }
  else if(path.endsWith('/queue')) body={waiting:[{conversationId:'fixture-conversation',contactId:'fixture-contact',displayName:'Ana Fixture',initials:'AF',isKnownClient:false,level:'hoje',score:45,headline:'Atendimento',preview:'Oi',lastMessageAt:new Date().toISOString(),awaitingSince:new Date().toISOString(),unreadCount:1,group:'lead'}],answered:[],counts:{todas:1,lead:1,reserva:0,outros:0}};
  else if(path.endsWith('/expand')) body={expansionId:'33333333-3333-4333-8333-333333333333',text:'Oi Ana: [completar chave_pix]',parts:[{text:'Oi Ana: ',gap:false},{text:'[completar chave_pix]',gap:true,key:'chave_pix'}],gaps:['chave_pix'],version:1,reservationId:null};
  else if(path.endsWith('/messages')) { if(req.method()==='POST'){sends++;body={};}else body={items:[],hasMore:false}; }
  else if(path.endsWith('/suggestion')||path.endsWith('/read')) status=204;
  else if(path.includes('/conversations/')) body={id:'fixture-conversation',contact:{id:'fixture-contact',displayName:'Ana Fixture',phone:'+550000000000',pushName:'Ana Fixture',kind:'guest',clientId:null},level:'hoje',score:45,position:1,reasons:[],reading:null,guest:null,episode:null,myFeedback:null,isFirstOutbound:false,privacyNotice:''};
  else body={};
  if(path.endsWith('/queue')) body.waiting.push({...body.waiting[0],conversationId:'fixture-other',displayName:'Bia Fixture'});
  if(path.includes('/conversations/fixture-other') && !path.endsWith('/messages') && !path.endsWith('/read') && !path.endsWith('/suggestion') && !path.endsWith('/expand')) { body.id='fixture-other';body.contact.displayName='Bia Fixture'; }
  if(path.endsWith('/expand') && delayExpansion) await new Promise(resolve=>setTimeout(resolve,delayExpansion));
  await route.fulfill({status,headers:{'content-type':'application/json','access-control-allow-origin':base,'access-control-allow-credentials':'true'},...(status===204?{}:{body:JSON.stringify(body)})});
 });
 const page=await context.newPage();
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/whatsapp/base');
 await page.getByRole('heading',{name:'Base do hotel',exact:true}).waitFor();
 await page.getByText('Pedir Pix',{exact:true}).waitFor();
 if(role==='admin') {
  await page.getByRole('button',{name:'Nova resposta pronta'}).click();
  await page.getByLabel('Título',{exact:true}).fill('Saudação de teste');
  await page.getByLabel('Atalho',{exact:true}).fill('/ola');
  await page.getByLabel('Texto da resposta').fill('Olá {nome}!');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await page.getByText('Saudação de teste',{exact:true}).waitFor();
  await page.reload();await page.getByText('Saudação de teste',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Informações do hotel',exact:true}).click();
  await page.getByRole('button',{name:'Nova informação',exact:true}).click();
  await page.getByLabel('Título',{exact:true}).fill('Horário do café');
  await page.getByLabel('Chave',{exact:true}).fill('cafe');
  await page.getByLabel('Informação',{exact:true}).fill('Das 7h às 10h');
  await page.getByRole('button',{name:'Salvar',exact:true}).click();
  await page.getByText('Horário do café',{exact:true}).waitFor();
  await page.reload();await page.getByText('Saudação de teste',{exact:true}).waitFor();
 } else {
  assert.equal(await page.getByRole('button',{name:'Nova resposta pronta'}).count(),0);
  assert.equal(await page.getByRole('button',{name:'Editar',exact:true}).count(),0);
 }
 await page.screenshot({path:`/tmp/portalhotel-base-${role}-desktop.png`,fullPage:true});
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
 await page.setViewportSize({width:1440,height:900});
 await page.goto(base+'/whatsapp?c=fixture-conversation');
 const textarea=page.getByRole('textbox',{name:'Resposta para Ana Fixture'});
 await textarea.fill('Oi /pix');
 await page.getByRole('listbox',{name:'Modelos de resposta'}).getByRole('option').filter({hasText:'/pix'}).waitFor();
 await textarea.press('Enter');
 await page.getByRole('region',{name:'Prévia da resposta rápida'}).waitFor();
 assert.equal(sends,0);
 assert.equal(await page.getByRole('button',{name:'Inserir no rascunho'}).isDisabled(),true);
 await page.getByLabel('Completar chave_pix').fill('chave-sintetica');
 await page.getByRole('button',{name:'Inserir no rascunho'}).click();
 assert.equal(await textarea.inputValue(),'Oi Oi Ana: chave-sintetica');
 assert.equal(sends,0);
 await textarea.fill('https://hotel.example/pix');
 assert.equal(await page.getByRole('listbox',{name:'Modelos de resposta'}).getByRole('option').count(),0);
 await textarea.fill('/');
 await page.getByRole('listbox',{name:'Modelos de resposta'}).getByRole('option').first().waitFor();
 await textarea.press('Escape');
 assert.equal(await textarea.inputValue(),'/');
 assert.equal(await page.getByRole('listbox',{name:'Modelos de resposta'}).getByRole('option').count(),0);
 await textarea.fill('');
 await textarea.fill('/');
 await page.getByRole('listbox',{name:'Modelos de resposta'}).getByRole('option').first().waitFor();
 await textarea.press('Escape');
 await textarea.fill('rascunho Ana');
 await page.getByRole('button').filter({hasText:'Bia Fixture'}).click();
 const other=page.getByRole('textbox',{name:'Resposta para Bia Fixture'});
 await other.waitFor();assert.equal(await other.inputValue(),'');
 await other.fill('rascunho Bia');
 await page.getByRole('button').filter({hasText:'Ana Fixture'}).click();
 await textarea.waitFor();assert.equal(await textarea.inputValue(),'rascunho Ana');
 failSearch=true;
 await textarea.fill('/falha');
 await page.getByText('Não foi possível buscar.',{exact:false}).waitFor();
 failSearch=false;
 await page.getByRole('button',{name:'Tentar novamente',exact:true}).click();
 await page.getByText('Nenhuma resposta pronta encontrada.',{exact:false}).waitFor();
 await textarea.fill('/pix');
 await page.getByRole('listbox',{name:'Modelos de resposta'}).getByRole('option').first().waitFor();
 delayExpansion=250;
 await textarea.press('Enter');
 await textarea.fill('Não sobrescrever este rascunho');
 await page.getByText('O rascunho mudou. Escolha a resposta rápida novamente.',{exact:false}).waitFor();
 assert.equal(await textarea.inputValue(),'Não sobrescrever este rascunho');
 assert.equal(await page.getByRole('region',{name:'Prévia da resposta rápida'}).count(),0);
 assert.equal(sends,0);
 await page.setViewportSize({width:390,height:844});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth),true);
 await page.screenshot({path:`/tmp/portalhotel-quick-${role}-mobile.png`,fullPage:true});
 assert.deepEqual(errors,[]);
 results.push(`${role}: CRUD/permissão, /, Enter sem envio, lacuna, URL, Escape, rascunhos, falha/retry, resposta tardia, 390px OK`);
 await context.close();
}
console.log(results.join('\n'));
} finally {await browser.close();}
