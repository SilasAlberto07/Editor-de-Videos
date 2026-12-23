import {spawn,spawnSync,execSync} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import http from 'node:http';
const W=ms=>new Promise(r=>setTimeout(r,ms)),dir='C:\\Teste Editor',exe=dir+'\\Editor de Videos.exe';let falhas=0;
const ok=(n,c,x='')=>{console.log((c?'OK   ':'FALHA ')+n,x);if(!c)falhas++};
fs.mkdirSync('ci/out',{recursive:true});
let r=spawnSync(path.resolve('antiga.exe'),['/S','/D='+dir],{windowsVerbatimArguments:true});ok('instalou',fs.existsSync(exe),r.status);
fs.writeFileSync(dir+'\\resources\\app-update.yml','provider: generic\nurl: http://127.0.0.1:9000\nupdaterCacheDirName: editor-teste\n');
http.createServer((q,s)=>{const f='nova/'+path.basename(q.url.split('?')[0]);if(!fs.existsSync(f))return s.writeHead(404).end();const n=fs.statSync(f).size,m=/bytes=(\d+)-(\d+)?$/.exec(q.headers.range||'');if(m){const a=+m[1],b=m[2]?+m[2]:n-1;s.writeHead(206,{'Content-Range':`bytes ${a}-${b}/${n}`,'Content-Length':b-a+1});fs.createReadStream(f,{start:a,end:b}).pipe(s)}else{s.writeHead(200,{'Content-Length':n});fs.createReadStream(f).pipe(s)}}).listen(9000);
const B='http://127.0.0.1:4700/api/',H={'x-tesoura':'1'};process.env.TESOURA_PORTA='4700';
const g=async u=>(await fetch(B+u)).json(),p=async(u,b,m='POST')=>{const r=await fetch(B+u,{method:m,headers:H,body:typeof b==='object'&&!Buffer.isBuffer(b)?JSON.stringify(b):b});return r.json()};
const log=fs.openSync('ci/out/app.log','a');const c=spawn(exe,[],{stdio:['ignore',log,log],env:process.env});
let st;for(let i=0;i<40&&!st;i++){await W(1000);st=await g('state').catch(()=>0)}ok('abriu',!!st,JSON.stringify(st));if(!st)process.exit(1);
const espera=async(id,max=1500)=>{const t=Date.now();let j,s='';for(;;){await W(700);j=(await g('jobs')).find(x=>x.id===id);if(j.stage!==s){s=j.stage;console.log('   ',((Date.now()-t)/1000|0)+'s',s)}if(j.status!=='rodando'||Date.now()-t>max*1000)return{...j,seg:(Date.now()-t)/1000|0}}};
let j=await p('upload?name=fala.mp4&lang=pt&quality=rapida',fs.readFileSync('ci/fala.mp4'),'PUT');j=await espera(j.id);ok('importou',j.status==='pronto',j.warning||'');
let a;for(let i=0;i<120;i++){a=await g('atualizacao');if(['pronta','erro'].includes(a.estado))break;await W(1000)}ok('baixou a 0.3.1',a.estado==='pronta'&&a.nova==='0.3.1',JSON.stringify(a));
const antes=(await g('state')).projects.length;console.log('instalar:',JSON.stringify(await p('atualizacao/x/instalar')));
const sh=c=>{try{return execSync(c,{shell:'powershell.exe',encoding:'utf8'}).trim()}catch(e){return 'ERRO '+String(e.message).slice(0,200)}};
let v,porta,t0=Date.now();for(let i=0;i<60;i++){await W(3000);const pk=(()=>{try{return JSON.parse(fs.readFileSync(dir+'\\resources\\app\\package.json')).version}catch{return '-'}})();
 const portas=sh("$i=(Get-Process 'Editor de Videos' -EA SilentlyContinue).Id; if($i){Get-NetTCPConnection -State Listen -EA SilentlyContinue | ?{$i -contains $_.OwningProcess} | %{$_.LocalPort}}").split(/\s+/).filter(x=>/^\d+$/.test(x));
 if(i%5==0)console.log('   ',((Date.now()-t0)/1000|0)+'s','instalada:',pk,'portas:',portas.join());
 if(pk==='0.3.1')for(const q of portas){v=await fetch(`http://127.0.0.1:${q}/api/atualizacao`).then(r=>r.json()).catch(()=>0);if(v?.versao==='0.3.1'){porta=q;break}} if(porta)break}
ok('reabriu sozinho na 0.3.1',!!porta,((Date.now()-t0)/1000|0)+'s '+JSON.stringify(v));if(!porta)console.log(sh("Get-Process | ?{$_.Path -like '*ditor*'} | select Name,Path | ft -auto | out-string -width 200"));
const d=porta?await fetch(`http://127.0.0.1:${porta}/api/state`).then(r=>r.json()):{projects:[]};ok('projetos continuam',d.projects.length===antes&&antes>0,d.projects.length+' de '+antes);
console.log('atalhos:',sh("Get-ChildItem \"$env:USERPROFILE\\Desktop\",\"$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs\" -Filter *.lnk | %{$_.Name}"));
const bk=process.env.APPDATA+'\\Tesoura\\backups';ok('copia de seguranca',fs.existsSync(bk),fs.existsSync(bk)?fs.readdirSync(bk).join():'');
try{execSync('taskkill /IM "Editor de Videos.exe" /T /F')}catch{}
console.log(falhas?falhas+' FALHAS':'TUDO OK');process.exit(falhas?1:0);
