const {test}=require('node:test');const a=require('node:assert/strict');const {createHash}=require('node:crypto');
const {syncMirror,blobSha,hasSecret,excluded,parseIgnore}=require('./mirror.cjs');
const git=s=>createHash('sha1').update(`blob ${Buffer.byteLength(s)}\0`).update(s).digest('hex');
const id=n=>n.toString(16).padStart(40,'0');
function github(files,{isPrivate=true,ignore='IA/Privado\nIA/clave.md\n'}={}){
 const g={files:new Map(Object.entries(files)),commits:0,calls:[],race:false,readOnly:false};if(ignore!==null)g.files.set('.copiaignore',ignore);
 let pending=null;
 g.api=async(method,path,body)=>{g.calls.push(method+' '+path);const ok=(json,status=200)=>({status,json});
  if(method!=='GET'&&g.readOnly)return {status:403,json:null};
  if(path.endsWith('/git/ref/heads/copia'))return ok({object:{sha:id(1+g.commits)}});
  if(path.includes('/git/commits/'))return ok({tree:{sha:id(500+g.commits)}});
  if(path.includes('/git/trees/'))return ok({truncated:false,tree:[...g.files].map(([p,s])=>({path:p,type:'blob',sha:git(s)}))});
  if(path.includes('/git/blobs/')){const s=[...g.files.values()].find(v=>git(v)===path.split('/').pop());return ok({encoding:'base64',content:Buffer.from(s).toString('base64')});}
  if(method==='POST'&&path.endsWith('/git/trees')){a.equal(body.base_tree,id(500+g.commits));pending=body.tree;return ok({sha:id(900)},201);}
  if(method==='POST'&&path.endsWith('/git/commits'))return ok({sha:id(901)},201);
  if(method==='PATCH'){a.equal(body.force,false);if(g.race)return {status:422,json:null};for(const e of pending)if(e.sha===null)g.files.delete(e.path);else g.files.set(e.path,e.content);g.commits++;return ok({});}
  if(path==='repos/yo/notas')return ok({private:isPrivate});
  throw Error('Ruta inesperada '+path);};
 return g;}
const source={repository:'yo/notas',branch:'copia',folder:'IA',exclude:[],configDir:'.obsidian'};
const local=o=>Object.entries(o).map(([path,text])=>({path,stamp:git(text),read:async()=>text}));
const state=()=>({base:{},hashes:new Map(),head:''});
const writes=g=>g.calls.filter(c=>!c.startsWith('GET')).length;
test('el identificador coincide con Git, también con acentos y varios bloques',()=>{for(const s of ['','a','ñandú — índice\n','x'.repeat(55),'x'.repeat(64),'é'.repeat(5000)])a.equal(blobSha(s),git(s));});
test('copia cambios, ignora lo de fuera y no escribe si nada cambia',async()=>{const g=github({'IA/a.md':'viejo'}),s=state(),f=local({'IA/a.md':'nuevo','IA/b.md':'b','Diario/x.md':'personal','IAx/y.md':'otra'});
 const r=await syncMirror(source,f,s,g.api);a.equal(r.uploaded,2);a.deepEqual([...g.files.keys()].sort(),['.copiaignore','IA/a.md','IA/b.md']);a.equal(g.files.get('IA/a.md'),'nuevo');
 const n=writes(g);a.equal((await syncMirror(source,f,s,g.api)).uploaded,0);a.equal(writes(g),n);});
test('nunca envía exclusiones ni claves, retira lo excluido y conserva las exclusiones',async()=>{const key='sk-'+'a'.repeat(40);const g=github({'IA/Privado/v.md':'v'});
 const r=await syncMirror({...source,exclude:['IA/local']},local({'IA/a.md':'a','IA/clave.md':'k','IA/PRIVADO/v.md':'v','IA/local/z.md':'z','IA/t.md':'token '+key}),state(),g.api);
 a.deepEqual([...g.files.keys()].sort(),['.copiaignore','IA/a.md']);a.deepEqual(r.skippedSecrets,['IA/t.md']);a.deepEqual(r.exclude,['IA/local','IA/Privado','IA/clave.md']);});
test('sin lista de exclusiones o sin repositorio privado no envía nada',async()=>{for(const o of [{ignore:null},{isPrivate:false}]){const g=github({},o);await a.rejects(syncMirror(source,local({'IA/a.md':'a'}),state(),g.api));a.equal(writes(g),0);}});
test('un dispositivo atrasado no pisa ni borra lo que otro ha actualizado',async()=>{const g=github({}),s=state();await syncMirror(source,local({'IA/a.md':'1','IA/b.md':'b'}),s,g.api);
 g.files.set('IA/a.md','2');g.files.set('IA/nueva.md','n');const r=await syncMirror(source,local({'IA/a.md':'1','IA/b.md':'b'}),s,g.api);a.equal(r.stale,1);a.equal(g.files.get('IA/a.md'),'2');a.equal(g.files.has('IA/nueva.md'),true);
 a.equal((await syncMirror(source,local({'IA/a.md':'3','IA/b.md':'b','IA/nueva.md':'n'}),s,g.api)).uploaded,1);a.equal(g.files.get('IA/a.md'),'3');});
test('un borrado conocido se refleja; un borrado masivo exige confirmarlo y una carpeta vacía se rechaza',async()=>{const o={};for(let i=0;i<12;i++)o[`IA/${i}.md`]=String(i);const g=github({}),s=state();await syncMirror(source,local(o),s,g.api);
 delete o['IA/0.md'];a.equal((await syncMirror(source,local(o),s,g.api)).removed,1);a.equal(g.files.has('IA/0.md'),false);
 await a.rejects(syncMirror(source,local({'IA/1.md':'1'}),s,g.api),/Faltan 10 notas/);await a.rejects(syncMirror(source,[],s,g.api,true));a.equal(g.files.size,12);
 a.equal((await syncMirror(source,local({'IA/1.md':'1'}),s,g.api,true)).removed,10);});
test('un conflicto de rama o un token de solo lectura no dan la copia por hecha',async()=>{const g=github({}),s=state(),f=local({'IA/a.md':'a'});g.race=true;await a.rejects(syncMirror(source,f,s,g.api),/Se reintentará/);a.deepEqual(s.base,{});g.race=false;g.readOnly=true;await a.rejects(syncMirror(source,f,s,g.api),/Read and write/);g.readOnly=false;a.equal((await syncMirror(source,f,s,g.api)).uploaded,1);});
test('detecta claves sin confundir nombres de ramas',()=>{a.equal(hasSecret('fix/task-panel-regression-in-long-lists'),false);a.equal(hasSecret('ghp_'+'a'.repeat(36)),true);a.equal(excluded('IA/Privado2/a.md',parseIgnore('# x\nIA/Privado/\n')),false);});
