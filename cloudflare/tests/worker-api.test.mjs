import test from "node:test";
import assert from "node:assert/strict";
import {createHash,createHmac} from "node:crypto";
import {readFile} from "node:fs/promises";

const source=await readFile(new URL("../src/worker.js",import.meta.url),"utf8");
const worker=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const front="https://finance-preview.regtechnexusai.com",api="https://api-preview.regtechnexusai.com";
const signingSecret="unit-test-signing-secret-not-production";
const tokenA="mock-session-A",tokenB="mock-session-B";
const sha=s=>createHash("sha256").update(s).digest("base64url");
const csrf=t=>createHmac("sha256",signingSecret).update("csrf:"+t).digest("base64url");

function seed(){
 const users=new Map([
  ["user-a",{id:"user-a",email:"a@example.invalid",display_name:"User A"}],
  ["user-b",{id:"user-b",email:"b@example.invalid",display_name:"User B"}]
 ]);
 const sessions=new Map([
  [sha(tokenA),{id_hash:sha(tokenA),user_id:"user-a",expires_at:new Date(Date.now()+3600000).toISOString()}],
  [sha(tokenB),{id_hash:sha(tokenB),user_id:"user-b",expires_at:new Date(Date.now()+3600000).toISOString()}]
 ]);
 const invoices=[
  {id:"A-1",user_id:"user-a",invoice_number:"INV-A1",customer_name:"A Sample Customer",invoice_date:"2026-11-01",due_date:"2026-11-10",amount_minor:10000,paid_minor:0,currency:"USD",collection_status:"Not contacted",next_follow_up:null,notes:"",created_at:"2026-11-01"},
  {id:"B-1",user_id:"user-b",invoice_number:"INV-B1",customer_name:"B Sample Customer",invoice_date:"2026-11-02",due_date:"2026-11-11",amount_minor:20000,paid_minor:5000,currency:"USD",collection_status:"Contacted",next_follow_up:null,notes:"",created_at:"2026-11-02"}
 ];
 class Statement{
  constructor(sql){this.sql=sql;this.values=[]}
  bind(...values){this.values=values;return this}
  async first(){
   if(this.sql.includes("SELECT s.user_id")){const s=sessions.get(this.values[0]);if(!s)return null;const u=users.get(s.user_id);return u?{user_id:s.user_id,expires_at:s.expires_at,email:u.email,display_name:u.display_name}:null}
   if(this.sql.includes("SELECT id FROM users WHERE google_sub"))return null;
   throw new Error("Unhandled mock first query: "+this.sql);
  }
  async all(){
   if(this.sql.includes("SELECT * FROM invoices WHERE user_id=?")){const uid=this.values[0];return{results:invoices.filter(x=>x.user_id===uid)}}
   throw new Error("Unhandled mock all query: "+this.sql);
  }
  async run(){
   if(this.sql.includes("INSERT INTO invoices")){
    const [id,user_id,invoice_number,customer_name,invoice_date,due_date,amount_minor,paid_minor,currency,collection_status,next_follow_up,notes]=this.values;
    const key=invoice_number.trim().toLowerCase();
    if(invoices.some(x=>x.user_id===user_id&&x.invoice_number.trim().toLowerCase()===key))throw new Error("duplicate");
    invoices.push({id,user_id,invoice_number,customer_name,invoice_date,due_date,amount_minor,paid_minor,currency,collection_status,next_follow_up,notes,created_at:"2026-11-23",updated_at:"2026-11-23"});
    return{meta:{changes:1}};
   }
   if(this.sql.includes("UPDATE invoices SET")){
    const [invoice_number,customer_name,invoice_date,due_date,amount_minor,paid_minor,currency,collection_status,next_follow_up,notes,id,user_id]=this.values;
    const row=invoices.find(x=>x.id===id&&x.user_id===user_id);if(!row)return{meta:{changes:0}};
    const key=invoice_number.trim().toLowerCase();if(invoices.some(x=>x.id!==id&&x.user_id===user_id&&x.invoice_number.trim().toLowerCase()===key))throw new Error("duplicate");
    Object.assign(row,{invoice_number,customer_name,invoice_date,due_date,amount_minor,paid_minor,currency,collection_status,next_follow_up,notes,updated_at:"2026-11-23"});
    return{meta:{changes:1}};
   }
   if(this.sql.includes("DELETE FROM invoices WHERE id=? AND user_id=?")){const [id,user_id]=this.values;const index=invoices.findIndex(x=>x.id===id&&x.user_id===user_id);if(index<0)return{meta:{changes:0}};invoices.splice(index,1);return{meta:{changes:1}}}
   if(this.sql.includes("DELETE FROM sessions WHERE id_hash=?")){sessions.delete(this.values[0]);return{meta:{changes:1}}}
   throw new Error("Unhandled mock run query: "+this.sql);
  }
 }
 const DB={prepare(sql){return new Statement(sql)}};
 return{DB,users,sessions,invoices};
}
let state;
const env={APP_ENV:"preview",FRONTEND_ORIGIN:front,GOOGLE_REDIRECT_URI:api+"/auth/google/callback",GOOGLE_CLIENT_ID:"qa-client-id",GOOGLE_CLIENT_SECRET:"qa-client-secret",SESSION_SIGNING_SECRET:signingSecret};
function request(path,{method="GET",body,token=tokenA,origin=front,csrfHeader=true}={}){
 const headers=new Headers();if(origin)headers.set("Origin",origin);
 if(token)headers.set("Cookie","__Host-finance_session="+encodeURIComponent(token));
 if(body!==undefined)headers.set("Content-Type","application/json");
 if(csrfHeader&&token&&["POST","PUT","DELETE"].includes(method))headers.set("X-CSRF-Token",csrf(token));
 return new Request(api+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
}
async function invoke(path,opts={}){env.DB=state.DB;return worker.default.fetch(request(path,opts),env)}
async function json(res){return await res.json()}

test("health endpoint exposes configuration-presence diagnostics without values",async()=>{state=seed();env.DB=state.DB;const res=await worker.default.fetch(new Request(api+"/health"),env);assert.equal(res.status,200);const data=await json(res);assert.equal(data.configured,true);assert.equal(data.release,"oauth-config-diagnostics-v2");assert.deepEqual(data.checks,{database:true,googleClientId:true,googleClientSecret:true,sessionSigningSecret:true,redirectUri:true,frontendOrigin:true});});
test("health endpoint pinpoints missing configuration presence",async()=>{state=seed();env.DB=state.DB;const saved=env.GOOGLE_CLIENT_SECRET;delete env.GOOGLE_CLIENT_SECRET;const res=await worker.default.fetch(new Request(api+"/health"),env);assert.equal(res.status,503);const data=await json(res);assert.equal(data.configured,false);assert.equal(data.checks.googleClientSecret,false);assert.equal(data.checks.googleClientId,true);env.GOOGLE_CLIENT_SECRET=saved;});
test("API is configured and authenticated session profile is returned",async()=>{
 state=seed();const res=await invoke("/api/me");assert.equal(res.status,200);const data=await json(res);assert.equal(data.email,"a@example.invalid");assert.ok(data.csrfToken);
});
test("invoice list is tenant-scoped; other user's records are hidden",async()=>{
 state=seed();const res=await invoke("/api/invoices");assert.equal(res.status,200);const data=await json(res);assert.equal(data.invoices.length,1);assert.equal(data.invoices[0].invoice,"INV-A1");
});
test("missing CSRF blocks invoice mutations",async()=>{
 state=seed();const res=await invoke("/api/invoices",{method:"POST",csrfHeader:false,body:{invoice:"NEW",customer:"C",invoiceDate:"2026-11-01",dueDate:"2026-11-02",amount:100,paid:0,status:"Not contacted",currency:"USD"}});assert.equal(res.status,403);
});
test("valid invoice creation and case-insensitive duplicate rejection",async()=>{
 state=seed();const payload={invoice:"INV-C1",customer:"New Sample Customer",invoiceDate:"2026-11-01",dueDate:"2026-11-20",amount:150.25,paid:50,status:"Contacted",followup:"2026-11-24",notes:"Test note",currency:"USD"};
 const created=await invoke("/api/invoices",{method:"POST",body:payload});assert.equal(created.status,201);const data=await json(created);assert.equal(data.invoice.amount,150.25);
 const duplicate=await invoke("/api/invoices",{method:"POST",body:{...payload,invoice:" inv-c1 "}});assert.equal(duplicate.status,409);
});
test("invalid collection status is rejected",async()=>{
 state=seed();const res=await invoke("/api/invoices",{method:"POST",body:{invoice:"INV-X",customer:"X",invoiceDate:"2026-11-01",dueDate:"2026-11-02",amount:100,paid:0,status:"arbitrary",currency:"USD"}});assert.equal(res.status,422);
});
test("cross-tenant update and delete are denied",async()=>{
 state=seed();const update=await invoke("/api/invoices/B-1",{method:"PUT",body:{invoice:"INV-B1",customer:"B Sample Customer",invoiceDate:"2026-11-02",dueDate:"2026-11-11",amount:200,paid:50,status:"Contacted",currency:"USD"}});assert.equal(update.status,404);
 const del=await invoke("/api/invoices/B-1",{method:"DELETE"});assert.equal(del.status,200);assert.ok(state.invoices.some(x=>x.id==="B-1"&&x.user_id==="user-b"));
});
test("authenticated update and explicit deletion succeed",async()=>{
 state=seed();const update=await invoke("/api/invoices/A-1",{method:"PUT",body:{invoice:"INV-A1",customer:"A Sample Customer Updated",invoiceDate:"2026-11-01",dueDate:"2026-11-10",amount:100,paid:20,status:"Promise to pay",followup:"2026-11-25",notes:"updated",currency:"USD"}});assert.equal(update.status,200);assert.equal(state.invoices.find(x=>x.id==="A-1").paid_minor,2000);
 const del=await invoke("/api/invoices/A-1",{method:"DELETE"});assert.equal(del.status,200);assert.ok(!state.invoices.some(x=>x.id==="A-1"));const repeated=await invoke("/api/invoices/A-1",{method:"DELETE"});assert.equal(repeated.status,200,"Repeated delete must be idempotent");
});
test("expired session is rejected and logout revokes session",async()=>{
 state=seed();state.sessions.set(sha("expired"),{id_hash:sha("expired"),user_id:"user-a",expires_at:new Date(Date.now()-1000).toISOString()});
 const expired=await invoke("/api/me",{token:"expired"});assert.equal(expired.status,401);
 const logout=await invoke("/auth/logout",{method:"POST"});assert.equal(logout.status,200);
 const after=await invoke("/api/me");assert.equal(after.status,401);
});
test("unapproved origins are rejected",async()=>{
 state=seed();const res=await invoke("/api/me",{origin:"https://attacker.invalid"});assert.equal(res.status,403);
});
test("health check returns preview environment",async()=>{
 state=seed();const res=await invoke("/health",{token:null,origin:null});assert.equal(res.status,200);assert.equal((await json(res)).environment,"preview");
});

test("health reports not configured without exposing secrets",async()=>{
 state=seed();const incomplete={...env,DB:state.DB,GOOGLE_CLIENT_ID:"",GOOGLE_CLIENT_SECRET:"",SESSION_SIGNING_SECRET:""};
 const res=await worker.default.fetch(new Request(api+"/health"),incomplete);assert.equal(res.status,503);assert.deepEqual((await json(res)).checks,{database:true,googleClientId:false,googleClientSecret:false,sessionSigningSecret:false,redirectUri:true,frontendOrigin:true});
});



test("OAuth start returns Google redirect with PKCE, state, nonce, and secure cookies",async()=>{
 state=seed();
 const res=await invoke("/auth/google/start",{token:null,origin:null});
 assert.equal(res.status,302);
 const u=new URL(res.headers.get("Location"));
 assert.equal(u.origin,"https://accounts.google.com");
 assert.equal(u.pathname,"/o/oauth2/v2/auth");
 assert.equal(u.searchParams.get("client_id"),env.GOOGLE_CLIENT_ID);
 assert.equal(u.searchParams.get("redirect_uri"),env.GOOGLE_REDIRECT_URI);
 assert.equal(u.searchParams.get("code_challenge_method"),"S256");
 assert.ok(u.searchParams.get("code_challenge"));
 assert.ok(u.searchParams.get("state"));
 assert.ok(u.searchParams.get("nonce"));
 const cookies=res.headers.get("set-cookie")||"";
 assert.match(cookies,/__Host-finance_state=.*HttpOnly; Secure; SameSite=Lax/);
 assert.match(cookies,/__Host-finance_pkce=.*HttpOnly; Secure; SameSite=Lax/);
 assert.match(cookies,/__Host-finance_nonce=.*HttpOnly; Secure; SameSite=Lax/);
});
test("health and CORS normalize trailing slash in FRONTEND_ORIGIN",async()=>{
 state=seed();const saved=env.FRONTEND_ORIGIN;env.FRONTEND_ORIGIN=front+"/";
 const res=await invoke("/health",{token:null,origin:front});
 assert.equal(res.status,200);
 assert.equal(res.headers.get("Access-Control-Allow-Origin"),front);
 env.FRONTEND_ORIGIN=saved;
});
\ntest("mutating requests without an Origin header are rejected",async()=>{
 state=seed();const res=await invoke("/api/invoices",{method:"POST",origin:null,body:{invoice:"NO-ORIGIN",customer:"C",invoiceDate:"2026-11-01",dueDate:"2026-11-02",amount:100,paid:0,status:"Not contacted",currency:"USD"}});assert.equal(res.status,403);
});
test("logout requires CSRF token and does not revoke session on failure",async()=>{
 state=seed();const res=await invoke("/auth/logout",{method:"POST",csrfHeader:false});assert.equal(res.status,403);const after=await invoke("/api/me");assert.equal(after.status,200);
});
test("invoice deletion cannot affect another tenant when ID is guessed",async()=>{
 state=seed();const res=await invoke("/api/invoices/B-1",{method:"DELETE"});assert.equal(res.status,200);assert.ok(state.invoices.some(x=>x.id==="B-1"&&x.user_id==="user-b"));
});
