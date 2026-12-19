// Read-only origin health check for a known R0 static package.
// Usage: node check-r0-host.mjs https://host/path/ dist-r0-prod
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const run=promisify(execFile);
const base=new URL(process.argv[2]||'https://tyashentin.github.io/coinflip/');
if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash)throw Error('Use an HTTPS base URL without credentials/query/hash.');
if(!base.pathname.endsWith('/'))base.pathname+='/';
const local=resolve(process.argv[3]||'dist-r0-prod');
const files=['index.html','app.js','eagle.webp','tails.webp','coin.mp3'];
const html=await readFile(join(local,'index.html'),'utf8');
const cacheTag=html.match(/<script src="app\.js\?v=(r0-[0-9a-f]{12})"/)?.[1];
if(!cacheTag)throw Error('Expected the generated R0 production package.');
const tmp=await mkdtemp(join(tmpdir(),'coinflip-host-'));
const digest=b=>createHash('sha256').update(b).digest('hex');
try{
  const checks=await Promise.all(files.map(async file=>{
    const url=new URL(file==='index.html'?'':file==='app.js'?file+'?v='+cacheTag:file,base);
    const expected=await readFile(join(local,file));
    const dst=join(tmp,file), headers=dst+'.headers';
    try{
      const {stdout}=await run('curl',['--silent','--show-error','--max-time','15','--proto','=https','--output',dst,'--dump-header',headers,'--write-out','%{http_code}',url.href]);
      const received=await readFile(dst);
      const responseHeaders=await readFile(headers,'utf8');
      const frameHeaders=responseHeaders.split(/\r?\n/).filter(x=>/^(x-frame-options|content-security-policy):/i.test(x));
      return {file,http:Number(stdout),bytes:received.length,same:received.equals(expected),sha256:digest(received),frameHeaders};
    }catch(error){return {file,http:null,same:false,error:String(error.stderr||error.message).trim().slice(0,300)};}
  }));
  const pass=checks.every(c=>c.http===200&&c.same);
  console.log(JSON.stringify({origin:base.href,cacheTag,pass,checks},null,2));
  if(!pass)process.exitCode=1;
}finally{await rm(tmp,{recursive:true,force:true});}
