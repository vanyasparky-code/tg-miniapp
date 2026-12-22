import {createServer} from 'node:http';
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import registry from './model.cjs';
import pricing from './pricing.cjs';
const models=readFileSync('models.html','utf8').replace('/* IMPORTER */',()=>readFileSync('import.cjs','utf8')).replace('/* PRICING */',()=>pricing.retailQuote.toString());
const db = new pg.Pool({host:'supabase-db',user:'redaktop_panel',database:'postgres',max:3,connectionTimeoutMillis:4000});
const digest = Buffer.from(process.env.ADMIN_HASH,'hex');
if(digest.length!==32)throw Error('Missing credentials');
const page=readFileSync('index.html');
const fields=['title','description','cover_url','preview_video_url','source_video_url','video_prompt','photo_prompt','price_rub','is_active'];
const columns=fields.join(',');
const version='xmin::text as version';
const inherited='aspect_ratio,duration,resolution,mode,genre,seedance_image_mode,price_stars,photo_model,video_model,video_params,generation_mode,required_photo_count,photo_rules,available_resolutions';
const slug=/^[a-z0-9_-]{1,80}$/;
function valid(d){
  if(!d || typeof d.slug!=='string'|| !slug.test(d.slug)||typeof d.version!=='string'||!/^\d+$/.test(d.version))return false;
  if(!fields.slice(0,7).every(k=>typeof d[k]==='string'&&d[k].length<=30000))return false;
  if(!d.title.trim()||d.title.length>140||/[<>]/.test(d.title+d.description))return false;
  if(!Number.isSafeInteger(d.price_rub)||d.price_rub<1||d.price_rub>1000000||typeof d.is_active!=='boolean')return false;
  return fields.slice(2,5).every(k=>!d[k]||(/^https:\/\/(redaktop\.pro|tg-miniapp-liart\.vercel\.app|supabase-ru\.redaktop\.pro)\//.test(d[k])&&!/[\s"'<>\\]/.test(d[k])));
}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src https://redaktop.pro https://tg-miniapp-liart.vercel.app https://supabase-ru.redaktop.pro; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  const send=(status,obj)=>res.writeHead(status,{'Content-Type':'application/json'}).end(JSON.stringify(obj));
  const hash=createHash('sha256').update(req.headers.authorization||'').digest();
  if(!timingSafeEqual(hash,digest)){
    res.setHeader('WWW-Authenticate','Basic realm="REDAKTOP Admin"');
    return send(401,{});
  }
  if(req.method==='GET'&&req.url==='/')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(page);
  if(req.method==='GET'&&req.url==='/models')return res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(models);
  if(req.url!=='/templates'&&req.url!=='/models/api')return send(404,{});
  try{
    if(req.url==='/models/api'&&req.method==='GET')return send(200,(await db.query("select * from public.generation_models order by config->>'label',config->>'mode'")).rows);
    if(req.method==='GET')return send(200,(await db.query('select slug,'+columns+',video_model,required_photo_count,'+version+' from public.templates order by title')).rows);
    const origin=req.headers.host==='127.0.0.1:18444'?'http://127.0.0.1:18444':'https://admin.redaktop.pro';
    if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,{});
    let raw='';
    req.setEncoding('utf8');
    for await(const part of req){raw+=part;if(raw.length>150000)return send(413,{})}
    const d=JSON.parse(raw);
    if(req.url==='/models/api'){
      const error=registry.validate(d.config);
      if(error||typeof d.published!=='boolean')return send(400,{error});
      const result=d.id
        ?await db.query('update public.generation_models set config=$1,published=$2,revision=revision+1 where id=$3 and revision=$4 returning *',[d.config,d.published,d.id,d.revision])
        :await db.query('insert into public.generation_models(config,published) values($1,$2) returning *',[d.config,d.published]);
      return result.rowCount?send(200,result.rows[0]):send(409,{});
    }
    if(!valid(d))return send(400,{});
    const args=fields.map(k=>d[k]);
    const params=fields.map((_,i)=>'$'+(i+1));
    let result;
    if(d.action==='create'&&typeof d.source==='string'&&slug.test(d.source)&&!d.is_active){
      result=await db.query('insert into public.templates ('+columns+',slug,'+inherited+') select '+params.join(',')+',$10,'+inherited+' from public.templates where slug=$11 and xmin::text=$12',[...args,d.slug,d.source,d.version]);
    }else if(d.action==='update'){
      result=await db.query('update public.templates set ('+columns+')=('+params.join(',')+') where slug=$10 and xmin::text=$11',[...args,d.slug,d.version]);
    }else return send(400,{});
    if(result.rowCount!==1)return send(409,{});
    console.log(new Date().toISOString(),d.action,d.slug);
    send(200,{ok:true});
  }catch(e){console.error(e.code||'request');send(e.code==='23505'?409:e instanceof SyntaxError?400:500,{})}
}).listen(8080);
