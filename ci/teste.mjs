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
let j=await p('upload?name=fala.mp4&lang=pt&quality=precisa',fs.readFileSync('ci/fala.mp4'),'PUT');j=await espera(j.id);ok('importou e escreveu (Precisa)',j.status==='pronto'&&!j.warning,j.seg+'s '+(j.warning||j.error||''));
let P=await g('projects/'+j.projectId);console.log('TEXTO Precisa:',P.words.map(w=>w.w).join(' '));console.log('tempos:',JSON.stringify(P.words.slice(0,14)));ok('tem palavras',P.words.length>40,P.words.length);
const id=P.id,clip={id:'c1',title:'corte',start:P.words[0].s,end:Math.min(P.duration,40)};await p('projects/'+id,{clips:[clip]},'PUT');
j=await p(`projects/${id}/transcribe`,{lang:'pt',quality:'maxima',ranges:[[clip.start,clip.end]]});j=await espera(j.id);ok('Maxima no corte',j.status==='pronto',j.seg+'s '+(j.error||''));
P=await g('projects/'+id);const ws=P.words.filter(w=>w.s>=clip.start&&w.e<=clip.end);console.log('TEXTO Maxima:',ws.map(w=>w.w).join(' '));
for(const to of['en','es']){let k=await p(`projects/${id}/translate`,{from:'pt',to,itens:[{clipId:'c1',sig:'x',words:ws}]});k=await espera(k.id);const q=await g(`jobs/${k.id}/partes`);ok('traduziu '+to,k.status==='pronto'&&q[0]?.tr.words.length>10,k.seg+'s '+(k.error||''));console.log('TRADUCAO',to,q[0]?.tr.words.map(w=>w.w).join(' '))}
const ass=`[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: D,Montserrat Black,110,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,9,0,5,0,0,0,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\nDialogue: 0,0:00:00.00,0:00:09.00,D,,0,0,0,,LEGENDA ÇÃO\n`;
j=await p(`projects/${id}/export`,{clipId:'c1',title:'Você: "corte" ação?',ranges:[[2,8]],W:1080,H:1920,mode:'crop',x:.7,y:.5,zoom:1,volume:true,ass});j=await espera(j.id);const f=j.dir&&path.join(j.dir,j.file);ok('exportou',j.status==='pronto'&&fs.existsSync(f),j.seg+'s '+(f||j.error));if(f)fs.copyFileSync(f,'ci/out/exportado.mp4');
j=await p('import',{url:'https://www.youtube.com/watch?v=jNQXAC9IVRw',lang:'en',quality:'site'});j=await espera(j.id,300);console.log('YOUTUBE (informativo):',j.status,j.seg+'s',j.error||j.warning||'');if(j.status==='pronto'){const y=await g('projects/'+j.projectId);console.log('  ',y.title,y.captionSource,y.words.map(w=>w.w).join(' ').slice(0,150))}
let a;for(let i=0;i<120;i++){a=await g('atualizacao');if(['pronta','erro'].includes(a.estado))break;await W(1000)}ok('baixou a 0.3.1',a.estado==='pronta'&&a.nova==='0.3.1',JSON.stringify(a));
const antes=(await g('state')).projects.length;console.log('instalar:',JSON.stringify(await p('atualizacao/x/instalar')));
let v;for(let i=0;i<150;i++){await W(1000);v=await g('atualizacao').catch(()=>0);if(v?.versao==='0.3.1')break}
ok('reabriu sozinho na 0.3.1',v?.versao==='0.3.1',JSON.stringify(v));const d=await g('state').catch(()=>({projects:[]}));ok('projetos continuam',d.projects.length===antes&&antes>0,d.projects.length+' de '+antes);
const bk=process.env.APPDATA+'\\Tesoura\\backups';ok('copia de seguranca',fs.existsSync(bk),fs.existsSync(bk)?fs.readdirSync(bk).join():'');
try{execSync('taskkill /IM "Editor de Videos.exe" /T /F')}catch{}
console.log(falhas?falhas+' FALHAS':'TUDO OK');process.exit(falhas?1:0);
