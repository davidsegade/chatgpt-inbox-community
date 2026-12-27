import {inConfigDir,isRecord,safePath} from './core';
import {sourcePath} from './source';

export const IGNORE_FILE='.copiaignore';
export interface MirrorFile {path:string;read:()=>Promise<string>;stamp:string}
export interface MirrorSource {repository:string;branch:string;folder:string;exclude:string[];configDir:string}
export interface MirrorState {base:Record<string,string>;hashes:Map<string,{stamp:string;sha:string;secret:boolean}>;head:string}
export interface MirrorResponse {status:number;json:unknown}
export type MirrorApi=(method:'GET'|'POST'|'PATCH',path:string,body?:unknown)=>Promise<MirrorResponse>;
export interface MirrorResult {uploaded:number;removed:number;skippedSecrets:string[];stale:number;exclude:string[];total:number}
export class MirrorError extends Error {}

const SECRET=/(?:^|[^A-Za-z0-9])(?:sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[A-Za-z0-9_-]{30,})|-----BEGIN [A-Z ]*PRIVATE KEY/;
export function hasSecret(text:string):boolean{return SECRET.test(text);}

// Git names blobs with SHA-1. This is an identifier, not a security control, and
// WebCrypto is unavailable outside a secure context, so it is computed here.
export function blobSha(text:string):string{
  const content=new TextEncoder().encode(text),header=new TextEncoder().encode(`blob ${content.length}\0`);
  const length=header.length+content.length,padded=new Uint8Array((length+9+63)&~63);
  padded.set(header);padded.set(content,header.length);padded[length]=0x80;
  const view=new DataView(padded.buffer);
  view.setUint32(padded.length-8,Math.floor(length/0x20000000));view.setUint32(padded.length-4,(length*8)>>>0);
  const H=[0x67452301,0xefcdab89,0x98badcfe,0x10325476,0xc3d2e1f0],w=new Uint32Array(80);
  const rotl=(x:number,n:number)=>((x<<n)|(x>>>(32-n)))>>>0;
  for(let offset=0;offset<padded.length;offset+=64){
    for(let i=0;i<16;i++)w[i]=view.getUint32(offset+i*4);
    for(let i=16;i<80;i++)w[i]=rotl(w[i-3]^w[i-8]^w[i-14]^w[i-16],1);
    let [a,b,c,d,e]=H;
    for(let i=0;i<80;i++){
      const f=i<20?(b&c)|(~b&d):i<40?b^c^d:i<60?(b&c)|(b&d)|(c&d):b^c^d;
      const k=i<20?0x5a827999:i<40?0x6ed9eba1:i<60?0x8f1bbcdc:0xca62c1d6;
      const t=(rotl(a,5)+(f>>>0)+e+k+w[i])>>>0;
      e=d;d=c;c=rotl(b,30);b=a;a=t;
    }
    [a,b,c,d,e].forEach((value,i)=>{H[i]=(H[i]+value)>>>0;});
  }
  return H.map(value=>value.toString(16).padStart(8,'0')).join('');
}

export function parseIgnore(text:string):string[]{
  return text.split('\n').map(line=>line.trim().normalize('NFC').replace(/\/+$/,'')).filter(line=>line&&!line.startsWith('#'));
}
export function excluded(path:string,exclude:string[]):boolean{
  const p=path.toLowerCase();
  return exclude.some(rule=>{const r=rule.toLowerCase();return p===r||p.startsWith(r+'/');});
}
export function mirrorFolder(value:string,configDir:string):string{
  const folder=safePath(value,false);
  if(inConfigDir(folder,configDir))throw new MirrorError('Carpeta de la copia no válida.');
  return folder;
}
function record(value:unknown):Record<string,unknown>{if(!isRecord(value))throw new MirrorError('Respuesta de GitHub no válida.');return value;}
function shaOf(value:unknown):string{if(typeof value!=='string'||!/^[a-f0-9]{40}$/.test(value))throw new MirrorError('Respuesta de GitHub no válida.');return value;}
function check(response:MirrorResponse,expected:number,what:string):Record<string,unknown>{
  if(response.status===expected)return record(response.json);
  if(response.status===401)throw new MirrorError('El token de GitHub ha caducado o no es válido.');
  if(response.status===403||response.status===404)throw new MirrorError(`GitHub no permite ${what}. Comprueba el repositorio, la rama y que el token tenga Contents: Read and write.`);
  if(response.status===409||response.status===422)throw new MirrorError('La copia cambió a la vez en otro dispositivo. Se reintentará.');
  throw new MirrorError(`GitHub no pudo ${what} (HTTP ${response.status}).`);
}

/**
 * Publish one folder to a branch of a private repository. The copy is one way:
 * nothing read from GitHub is ever written to the vault. `state.base` is what this
 * device last saw in agreement with the copy, so a device whose vault has not
 * finished synchronizing cannot replace newer notes or delete missing ones.
 */
export async function syncMirror(source:MirrorSource,files:MirrorFile[],state:MirrorState,api:MirrorApi,manual=false):Promise<MirrorResult>{
  const repo=sourcePath(source.repository,source.branch),folder=mirrorFolder(source.folder,source.configDir);
  const inside=files.filter(file=>file.path.startsWith(folder+'/')&&!inConfigDir(file.path,source.configDir));
  if(!inside.length)throw new MirrorError('La carpeta de la copia está vacía o no existe. No se cambia nada.');
  const head=shaOf(record(check(await api('GET',`${repo}/git/ref/heads/${source.branch}`),200,'leer la rama de la copia').object).sha);
  const treeSha=shaOf(record(check(await api('GET',`${repo}/git/commits/${head}`),200,'leer la copia').tree).sha);
  const listing=check(await api('GET',`${repo}/git/trees/${treeSha}?recursive=1`),200,'leer la copia');
  if(listing.truncated===true||!Array.isArray(listing.tree))throw new MirrorError('La copia es demasiado grande para comprobarla.');
  const remote=new Map<string,string>();let ignoreSha='';
  for(const raw of listing.tree as unknown[]){
    const entry=record(raw);if(entry.type!=='blob'||typeof entry.path!=='string')continue;
    if(entry.path===IGNORE_FILE)ignoreSha=shaOf(entry.sha);
    else if(entry.path.startsWith(folder+'/'))remote.set(entry.path,shaOf(entry.sha));
  }
  // Fail closed: without the exclusion list nothing may leave the vault.
  if(!ignoreSha)throw new MirrorError(`Falta ${IGNORE_FILE} en la rama de la copia. No se envía nada.`);
  const blob=check(await api('GET',`${repo}/git/blobs/${ignoreSha}`),200,'leer las exclusiones');
  if(blob.encoding!=='base64'||typeof blob.content!=='string')throw new MirrorError('Lista de exclusiones no válida.');
  const rules=parseIgnore(new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(atob(blob.content.replace(/\s/g,'')),c=>c.charCodeAt(0))));
  // Exclusions only accumulate: editing the repository cannot expose a folder.
  const exclude=[...new Set([...source.exclude,...rules])];

  const local=new Map<string,string>(),texts=new Map<string,string>(),skippedSecrets:string[]=[];
  for(const file of inside){
    if(excluded(file.path,exclude))continue;
    let known=state.hashes.get(file.path);
    if(!known||known.stamp!==file.stamp){
      const text=await file.read();
      known={stamp:file.stamp,sha:blobSha(text),secret:hasSecret(text)};state.hashes.set(file.path,known);
    }
    if(known.secret)skippedSecrets.push(file.path);
    local.set(file.path,known.sha);
  }
  const blocked=new Set(skippedSecrets),base:Record<string,string>={...state.base};
  const upload:string[]=[],remove:string[]=[];let stale=0;
  for(const [path,sha] of local){
    if(blocked.has(path))continue;
    if(remote.get(path)===sha)base[path]=sha;
    else if(state.base[path]===sha)stale++;
    else upload.push(path);
  }
  for(const [path,sha] of remote){
    if(excluded(path,exclude))remove.push(path);
    else if(!local.has(path)&&state.base[path]===sha)remove.push(path);
  }
  const missing=remove.filter(path=>!excluded(path,exclude)).length;
  if(!manual&&missing>5&&missing>remote.size/2)throw new MirrorError(`Faltan ${missing} notas en este dispositivo. Si las has borrado o movido tú, pulsa copiar ahora.`);
  if(upload.length||remove.length){
    if(check(await api('GET',repo),200,'leer el repositorio').private!==true)throw new MirrorError('El repositorio de la copia no es privado. No se envía nada.');
    const tree:Record<string,unknown>[]=remove.map(path=>({path,mode:'100644',type:'blob',sha:null}));
    for(const path of upload){
      const file=inside.find(item=>item.path===path);if(!file)continue;
      const text=await file.read();
      // The note may have changed since it was hashed; judge what is really sent.
      if(hasSecret(text)){skippedSecrets.push(path);state.hashes.delete(path);continue;}
      texts.set(path,blobSha(text));tree.push({path,mode:'100644',type:'blob',content:text});
    }
    if(tree.length){
      const created=shaOf(check(await api('POST',`${repo}/git/trees`,{base_tree:treeSha,tree}),201,'guardar la copia').sha);
      const commit=shaOf(check(await api('POST',`${repo}/git/commits`,{message:`Copia desde Obsidian: ${texts.size} nota(s), ${remove.length} retirada(s)`,tree:created,parents:[head]}),201,'guardar la copia').sha);
      check(await api('PATCH',`${repo}/git/refs/heads/${source.branch}`,{sha:commit,force:false}),200,'guardar la copia');
      state.head=commit;
    }
    for(const [path,sha] of texts)base[path]=sha;
    for(const path of remove)delete base[path];
  }else state.head=head;
  state.base=base;
  return {uploaded:texts.size,removed:remove.length,skippedSecrets,stale,exclude,total:local.size-blocked.size};
}
