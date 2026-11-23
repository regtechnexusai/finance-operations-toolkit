// Finance Operations API — OAuth 2.0 + PKCE, signed Google ID tokens, sessions, tenant-scoped invoices.
const SESSION_COOKIE="__Host-finance_session",STATE_COOKIE="__Host-finance_state",PKCE_COOKIE="__Host-finance_pkce",NONCE_COOKIE="__Host-finance_nonce";
const TTL=604800, OAUTH_TTL=600, ISS=new Set(["https://accounts.google.com","accounts.google.com"]);
const H={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Strict-Transport-Security":"max-age=31536000"};
const COLLECTION_STATUSES=new Set(["Not contacted","Contacted","Promise to pay","Disputed","Escalated","Paid"]);
const json=(d,s=200,h={})=>new Response(JSON.stringify(d),{status:s,headers:{...H,...h}});
const rand=n=>{const b=new Uint8Array(n);crypto.getRandomValues(b);return btoa(String.fromCharCode(...b)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")};
const b64=s=>Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
const sha=async s=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
async function mac(secret,s){const k=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC",k,new TextEncoder().encode(s))))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"")}
function ck(req,name){const p=(req.headers.get("Cookie")||"").split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return p?decodeURIComponent(p.slice(name.length+1)):null}
const cookie=(n,v,age)=>`${n}=${encodeURIComponent(v)}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Lax`;
const expired=n=>`${n}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
function redir(url,cookies=[]){const h=new Headers({Location:url});cookies.forEach(c=>h.append("Set-Cookie",c));return new Response(null,{status:302,headers:h})}
function frontOrigin(env){return typeof env.FRONTEND_ORIGIN==="string"?env.FRONTEND_ORIGIN.trim().replace(/\\/$/,""):""}
function origin(req,env){return req.headers.get("Origin")===frontOrigin(env)}
function cors(env,req){return origin(req,env)?{"Access-Control-Allow-Origin":frontOrigin(env),"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-CSRF-Token","Access-Control-Allow-Methods":"GET,POST,PUT,DELETE,OPTIONS","Vary":"Origin"}:{}}
function front(env,suffix=""){return frontOrigin(env)+suffix}
function ready(e){return typeof e.DB?.prepare==="function"&&[e.GOOGLE_CLIENT_ID,e.GOOGLE_CLIENT_SECRET,e.SESSION_SIGNING_SECRET,e.GOOGLE_REDIRECT_URI,frontOrigin(e)].every(v=>typeof v==="string"&&v.trim().length>0)}
async function sess(req,e){const token=ck(req,SESSION_COOKIE);if(!token)return null;const hash=await sha(token),r=await e.DB.prepare("SELECT s.user_id,s.expires_at,u.email,u.display_name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id_hash=?").bind(hash).first();if(!r||Date.parse(r.expires_at)<=Date.now()){if(r)await e.DB.prepare("DELETE FROM sessions WHERE id_hash=?").bind(hash).run();return null}return{token,hash,userId:r.user_id,email:r.email,name:r.display_name}}
async function csrf(token,e){return mac(e.SESSION_SIGNING_SECRET,"csrf:"+token)}
function safeEq(a,b){if(typeof a!=="string"||typeof b!=="string"||a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0}
async function verifyID(jwt,e,expectedNonce){
 const p=jwt.split(".");
 if(p.length!==3)throw Error("bad jwt");
 const head=JSON.parse(new TextDecoder().decode(b64(p[0])));
 const c=JSON.parse(new TextDecoder().decode(b64(p[1])));
 if(head.alg!=="RS256"||!head.kid)throw Error("bad jwt header");
 const keys=await fetch("https://www.googleapis.com/oauth2/v3/certs",{cf:{cacheTtl:300}});
 if(!keys.ok)throw Error("jwks fetch failed");
 const keydata=(await keys.json()).keys.find(k=>k.kid===head.kid&&k.kty==="RSA");
 if(!keydata)throw Error("key missing");
 const key=await crypto.subtle.importKey("jwk",keydata,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
 const valid=await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,b64(p[2]),new TextEncoder().encode(p[0]+"."+p[1]));
 if(!valid)throw Error("bad signature");
 const aud=Array.isArray(c.aud)?c.aud:[c.aud],now=Math.floor(Date.now()/1000);
 if(!ISS.has(c.iss)||!aud.includes(e.GOOGLE_CLIENT_ID)||(aud.length>1&&c.azp!==e.GOOGLE_CLIENT_ID)||!c.sub||!c.email||c.email_verified!==true||!Number.isFinite(c.exp)||c.exp<=now||!Number.isFinite(c.iat)||c.iat>now+60||(c.nbf&&c.nbf>now)||c.nonce!==expectedNonce)throw Error("bad claims");
 return c
}
async function start(req,e){
 const state=rand(24),ver=rand(48),nonce=rand(24),challenge=await sha(ver),u=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 Object.entries({client_id:e.GOOGLE_CLIENT_ID,redirect_uri:e.GOOGLE_REDIRECT_URI,response_type:"code",scope:"openid email profile",state,nonce,code_challenge:challenge,code_challenge_method:"S256",prompt:"select_account"}).forEach(([k,v])=>u.searchParams.set(k,v));
 return redir(u.toString(),[cookie(STATE_COOKIE,state,OAUTH_TTL),cookie(PKCE_COOKIE,ver,OAUTH_TTL),cookie(NONCE_COOKIE,nonce,OAUTH_TTL)])
}
async function callback(req,e){
 const u=new URL(req.url),code=u.searchParams.get("code"),state=u.searchParams.get("state"),saved=ck(req,STATE_COOKIE),ver=ck(req,PKCE_COOKIE),nonce=ck(req,NONCE_COOKIE),clears=[expired(STATE_COOKIE),expired(PKCE_COOKIE),expired(NONCE_COOKIE)];
 if(u.searchParams.get("error")||!code||!state||state!==saved||!ver||!nonce)return redir(front(e,"/?oauth=failed"),clears);
 const form=new URLSearchParams({code,client_id:e.GOOGLE_CLIENT_ID,client_secret:e.GOOGLE_CLIENT_SECRET,redirect_uri:e.GOOGLE_REDIRECT_URI,grant_type:"authorization_code",code_verifier:ver});
 const tr=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form});
 if(!tr.ok)return redir(front(e,"/?oauth=failed"),clears);
 const td=await tr.json();if(!td.id_token)return redir(front(e,"/?oauth=failed"),clears);
 const c=await verifyID(td.id_token,e,nonce),uid="usr_"+await sha(c.sub),existing=await e.DB.prepare("SELECT id FROM users WHERE google_sub=?").bind(c.sub).first(),id=existing?.id||uid;
 await e.DB.prepare("INSERT INTO users(id,google_sub,email,display_name) VALUES(?,?,?,?) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email,display_name=excluded.display_name").bind(id,c.sub,c.email,c.name||null).run();
 const oldSession=ck(req,SESSION_COOKIE);if(oldSession)await e.DB.prepare("DELETE FROM sessions WHERE id_hash=?").bind(await sha(oldSession)).run();
 const st=rand(32),hash=await sha(st),expires=new Date(Date.now()+TTL*1000).toISOString();
 await e.DB.prepare("INSERT INTO sessions(id_hash,user_id,expires_at) VALUES(?,?,?)").bind(hash,id,expires).run();
 return redir(front(e,"/?oauth=success"),[cookie(SESSION_COOKIE,st,TTL),...clears])
}
async function body(req){try{const len=Number(req.headers.get("Content-Length")||0);if(len>200000)return null;const t=await req.text();if(t.length>200000)return null;return JSON.parse(t)}catch{return null}}
function date(s){return typeof s==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+"T00:00:00Z"))&&new Date(s+"T00:00:00Z").toISOString().slice(0,10)===s}
function minor(v){if(v===""||v===null||v===undefined)return null;const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=999999999999?Math.round(n*100):null}
function textv(v,n){return typeof v==="string"?v.trim().slice(0,n):""}
function out(r){return{id:r.id,invoice:r.invoice_number,customer:r.customer_name,invoiceDate:r.invoice_date,dueDate:r.due_date,amount:r.amount_minor/100,paid:r.paid_minor/100,status:r.collection_status||"Not contacted",followup:r.next_follow_up||"",notes:r.notes||"",currency:r.currency||"USD"}}
async function route(req,e){const u=new URL(req.url),p=u.pathname,m=req.method,h={...H,...cors(e,req)};
if(m==="OPTIONS")return new Response(null,{status:204,headers:h});
if(p==="/health"&&m==="GET")return json({status:"ok",environment:e.APP_ENV||"unknown"},200,h);
if(p==="/auth/google/start"&&m==="GET")return start(req,e);
if(p==="/auth/google/callback"&&m==="GET"){try{return await callback(req,e)}catch{return redir(front(e,"/?oauth=failed"),[expired(STATE_COOKIE),expired(PKCE_COOKIE),expired(NONCE_COOKIE)])}}
if(p==="/api/me"&&m==="GET"){const s=await sess(req,e);return s?json({authenticated:true,email:s.email,name:s.name,csrfToken:await csrf(s.token,e)},200,h):json({error:"Unauthorized"},401,h)}
if(p==="/auth/logout"&&m==="POST"){const s=await sess(req,e);if(s){if(!safeEq(req.headers.get("X-CSRF-Token"),await csrf(s.token,e)))return json({error:"CSRF validation failed"},403,h);await e.DB.prepare("DELETE FROM sessions WHERE id_hash=?").bind(s.hash).run()}return json({signedOut:true},200,{...h,"Set-Cookie":expired(SESSION_COOKIE)})}
if(p.startsWith("/api/invoices")){const s=await sess(req,e);if(!s)return json({error:"Unauthorized"},401,h);if(m!=="GET"&&!safeEq(req.headers.get("X-CSRF-Token"),await csrf(s.token,e)))return json({error:"CSRF validation failed"},403,h);
if(p==="/api/invoices"&&m==="GET"){const rows=await e.DB.prepare("SELECT * FROM invoices WHERE user_id=? ORDER BY due_date DESC,created_at DESC").bind(s.userId).all();return json({invoices:(rows.results||[]).map(out)},200,h)}
if(p==="/api/invoices"&&m==="POST"){const b=await body(req);if(!b)return json({error:"Invalid JSON"},400,h);const inv=textv(b.invoice,100),cust=textv(b.customer,200),d1=b.invoiceDate,d2=b.dueDate,amt=minor(b.amount),paid=minor(b.paid??0),status=textv(b.status,60)||"Not contacted",follow=b.followup||null,notes=textv(b.notes,2000),curr=(textv(b.currency,3)||"USD").toUpperCase();if(!inv||!cust||!date(d1)||!date(d2)||d2<d1||amt===null||amt<=0||paid===null||paid>amt||!COLLECTION_STATUSES.has(status)||(follow&&!date(follow))||!/^[A-Z]{3}$/.test(curr))return json({error:"Invalid invoice fields"},422,h);const id="inv_"+rand(16);try{await e.DB.prepare("INSERT INTO invoices(id,user_id,invoice_number,customer_name,invoice_date,due_date,amount_minor,paid_minor,currency,collection_status,next_follow_up,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").bind(id,s.userId,inv,cust,d1,d2,amt,paid,curr,status,follow,notes).run();return json({invoice:out({id,invoice_number:inv,customer_name:cust,invoice_date:d1,due_date:d2,amount_minor:amt,paid_minor:paid,currency:curr,collection_status:status,next_follow_up:follow,notes})},201,h)}catch{return json({error:"Duplicate invoice or database error"},409,h)}}
const id=p.match(/^\/api\/invoices\/([A-Za-z0-9_-]+)$/)?.[1];
if(id&&m==="PUT"){const b=await body(req);if(!b)return json({error:"Invalid JSON"},400,h);const inv=textv(b.invoice,100),cust=textv(b.customer,200),d1=b.invoiceDate,d2=b.dueDate,amt=minor(b.amount),paid=minor(b.paid??0),status=textv(b.status,60)||"Not contacted",follow=b.followup||null,notes=textv(b.notes,2000),curr=(textv(b.currency,3)||"USD").toUpperCase();if(!inv||!cust||!date(d1)||!date(d2)||d2<d1||amt===null||amt<=0||paid===null||paid>amt||!COLLECTION_STATUSES.has(status)||(follow&&!date(follow))||!/^[A-Z]{3}$/.test(curr))return json({error:"Invalid invoice fields"},422,h);let res;try{res=await e.DB.prepare("UPDATE invoices SET invoice_number=?,customer_name=?,invoice_date=?,due_date=?,amount_minor=?,paid_minor=?,currency=?,collection_status=?,next_follow_up=?,notes=?,updated_at=datetime('now') WHERE id=? AND user_id=?").bind(inv,cust,d1,d2,amt,paid,curr,status,follow,notes,id,s.userId).run()}catch{return json({error:"Duplicate invoice or database error"},409,h)}return res.meta?.changes?json({updated:true},200,h):json({error:"Not found"},404,h)}
if(id&&m==="DELETE"){await e.DB.prepare("DELETE FROM invoices WHERE id=? AND user_id=?").bind(id,s.userId).run();return json({deleted:true},200,h)}
}
return json({error:"Not found"},404,h)}
export default{async fetch(req,e){try{if(new URL(req.url).pathname==="/health"&&req.method==="GET"){const checks={database:typeof e.DB?.prepare==="function",googleClientId:typeof e.GOOGLE_CLIENT_ID==="string"&&e.GOOGLE_CLIENT_ID.trim().length>0,googleClientSecret:typeof e.GOOGLE_CLIENT_SECRET==="string"&&e.GOOGLE_CLIENT_SECRET.trim().length>0,sessionSigningSecret:typeof e.SESSION_SIGNING_SECRET==="string"&&e.SESSION_SIGNING_SECRET.trim().length>0,redirectUri:typeof e.GOOGLE_REDIRECT_URI==="string"&&e.GOOGLE_REDIRECT_URI.trim().length>0,frontendOrigin:frontOrigin(e).length>0};const configured=Object.values(checks).every(Boolean);return json({status:configured?"ok":"not_configured",environment:e.APP_ENV||"unknown",configured,checks,release:"oauth-config-diagnostics-v2"},configured?200:503,cors(e,req));}if(!ready(e))return json({error:"API not configured. Required OAuth secrets, D1, redirect URI and frontend origin are missing."},503);const o=req.headers.get("Origin");if(o&&o!==frontOrigin(e))return json({error:"Origin not allowed"},403);if(["POST","PUT","DELETE"].includes(req.method)&&o!==e.FRONTEND_ORIGIN)return json({error:"Origin required"},403);return await route(req,e)}catch{return json({error:"Request failed"},500)}}};
