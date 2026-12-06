import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
const source=await readFile(new URL("../src/worker.js",import.meta.url),"utf8");
const worker=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const front="https://finance-preview.regtechnexusai.com",api="https://api-preview.regtechnexusai.com",token="qa-session-token",csrf="qa-csrf-token",challengeToken="qa-workspace-choice",challengeCSRF="qa-workspace-csrf",hash=s=>createHash("sha256").update(s).digest("base64url");
function seed(){
  const tenants=[{id:"regtechnexusai",name:"RegTech Nexus AI",status:"active"},{id:"other-tenant",name:"Other Workspace",status:"active"},{id:"suspended-tenant",name:"Suspended Workspace",status:"suspended"}];
  const roles=[
    {email:"regtechnexusai@gmail.com",tenant_id:"regtechnexusai",role:"admin",active:1,created_at:"2026-01-01"},
    {email:"other@example.invalid",tenant_id:"other-tenant",role:"admin",active:1,created_at:"2026-01-02"}
  ];
  const sessions=[{id_hash:hash(token),email:"regtechnexusai@gmail.com",tenant_id:"regtechnexusai",csrf_token:csrf,expires_at:new Date(Date.now()+3600000).toISOString()}],challenges=[],invoices=[],audit=[];
  class St{
    constructor(sql){this.sql=sql;this.v=[]}
    bind(...v){this.v=v;return this}
    async first(){
      if(this.sql.includes("FROM finance_sessions s JOIN user_roles")){
        const s=sessions.find(x=>x.id_hash===this.v[0]);if(!s)return null;
        const r=roles.find(x=>x.email.toLowerCase()===s.email.toLowerCase()&&x.tenant_id===s.tenant_id&&x.active===1);
        const t=tenants.find(x=>x.id===s.tenant_id&&x.status==="active");
        return r&&t?{...s,role:r.role,tenant_name:t.name}:null;
      }
      if(this.sql.includes("FROM finance_tenant_challenges")){
        const x=challenges.find(y=>y.id_hash===this.v[0]);return x?{...x}:null;
      }
      return null;
    }
    async all(){
      if(this.sql.includes("FROM user_roles ur JOIN tenants")){
        return{results:roles.filter(x=>x.email.toLowerCase()===String(this.v[0]).toLowerCase()&&x.active===1).flatMap(x=>{const t=tenants.find(y=>y.id===x.tenant_id&&y.status==="active");return t?[{tenant_id:x.tenant_id,role:x.role,tenant_name:t.name}]:[]})};
      }
      if(this.sql.includes("FROM invoices WHERE tenant_id=?"))return{results:invoices.filter(x=>x.tenant_id===this.v[0])};
      return{results:[]};
    }
    async run(){
      if(this.sql.startsWith("INSERT INTO invoices")){
        const [id,tenant_id,invoice_number,customer,invoice_date,due_date,amount_minor,paid_minor,collection_status,follow_up_date,notes,created_by]=this.v;
        if(invoices.some(x=>x.tenant_id===tenant_id&&x.invoice_number.trim().toLowerCase()===invoice_number.trim().toLowerCase()))throw Error("unique");
        invoices.push({id,tenant_id,invoice_number,customer,invoice_date,due_date,amount_minor,paid_minor,collection_status,follow_up_date,notes,created_by,created_at:"2026-11-25",updated_at:"2026-11-25"});return{meta:{changes:1}};
      }
      if(this.sql.startsWith("UPDATE invoices")){
        const [invoice_number,customer,invoice_date,due_date,amount_minor,paid_minor,collection_status,follow_up_date,notes,id,tenant_id]=this.v;
        const row=invoices.find(x=>x.id===id&&x.tenant_id===tenant_id);if(!row)return{meta:{changes:0}};
        Object.assign(row,{invoice_number,customer,invoice_date,due_date,amount_minor,paid_minor,collection_status,follow_up_date,notes});return{meta:{changes:1}};
      }
      if(this.sql.startsWith("DELETE FROM invoices")){
        const [id,tenant_id]=this.v,i=invoices.findIndex(x=>x.id===id&&x.tenant_id===tenant_id);if(i<0)return{meta:{changes:0}};invoices.splice(i,1);return{meta:{changes:1}};
      }
      if(this.sql.startsWith("INSERT INTO audit_events")){audit.push(this.v);return{meta:{changes:1}}}
      if(this.sql.startsWith("DELETE FROM finance_sessions")){const i=sessions.findIndex(x=>x.id_hash===this.v[0]);if(i>=0)sessions.splice(i,1);return{meta:{changes:1}}}
      if(this.sql.startsWith("UPDATE finance_tenant_challenges SET consumed_at")){const x=challenges.find(y=>y.id_hash===this.v[0]&&!y.consumed_at&&y.expires_at>this.v[1]);if(!x)return{meta:{changes:0}};x.consumed_at=new Date().toISOString();return{meta:{changes:1}}}
      if(this.sql.startsWith("INSERT INTO finance_sessions")){const [id_hash,email,csrf_token,expires_at,tenant_id]=this.v;sessions.push({id_hash,email,csrf_token,expires_at,tenant_id});return{meta:{changes:1}}}
      if(this.sql.startsWith("INSERT INTO finance_tenant_challenges")){const [id_hash,google_sub,email,csrf_token,expires_at]=this.v;challenges.push({id_hash,google_sub,email,csrf_token,expires_at,consumed_at:null});return{meta:{changes:1}}}
      if(this.sql.startsWith("DELETE FROM finance_tenant_challenges")){const i=challenges.findIndex(x=>x.email===this.v[0]&&x.id_hash!==this.v[1]);if(i>=0)challenges.splice(i,1);return{meta:{changes:1}}}
      throw Error("Unhandled SQL: "+this.sql);
    }
  }
  return{DB:{prepare:s=>new St(s)},tenants,roles,sessions,challenges,invoices,audit}
}
let state;const env={APP_ENV:"preview",FRONTEND_ORIGIN:front,GOOGLE_REDIRECT_URI:api+"/auth/google/callback",GOOGLE_CLIENT_ID:"qa-client",GOOGLE_CLIENT_SECRET:"qa-secret",SESSION_SIGNING_SECRET:"qa-signing-secret"};
function req(path,{method="GET",body,withToken=true,withChallenge=false,origin=front,csrfHeader=true}={}){const h=new Headers();if(origin)h.set("Origin",origin);const cookies=[];if(withToken)cookies.push("__Host-finance_session="+token);if(withChallenge)cookies.push("__Host-finance_tenant_choice="+challengeToken);if(cookies.length)h.set("Cookie",cookies.join("; "));if(body!==undefined)h.set("Content-Type","application/json");if(withToken&&csrfHeader&&["POST","PUT","DELETE"].includes(method))h.set("X-CSRF-Token",csrf);return new Request(api+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body)})}
async function call(path,o={}){env.DB=state.DB;return worker.default.fetch(req(path,o),env)}const data=r=>r.json();
const payload={invoice:"INV-001",customer:"QA Customer",invoiceDate:"2026-11-01",dueDate:"2026-11-30",amount:125.5,paid:25,status:"Contacted",followup:"2026-11-27",notes:"QA record"};
test("health reports preview configuration without revealing secrets",async()=>{state=seed();env.DB=state.DB;const r=await worker.default.fetch(new Request(api+"/health"),env);assert.equal(r.status,200);const j=await data(r);assert.equal(j.release,"tenant-rbac-schema-v2");assert.equal(j.configured,true);assert.equal(JSON.stringify(j).includes("qa-secret"),false)});
test("profile resolves active tenant and role",async()=>{state=seed();const j=await data(await call("/api/me"));assert.equal(j.tenantId,"regtechnexusai");assert.equal(j.role,"admin");assert.equal(j.email,"regtechnexusai@gmail.com");assert.equal(j.csrfToken,csrf)});
test("session is bound to its explicit tenant and reports tenant name",async()=>{state=seed();const j=await data(await call("/api/me"));assert.equal(j.tenantId,"regtechnexusai");assert.equal(j.tenantName,"RegTech Nexus AI")});
test("ambiguous legacy session without tenant is rejected",async()=>{state=seed();state.sessions[0].tenant_id=null;assert.equal((await call("/api/me")).status,401)});
test("inactive or suspended tenant membership cannot authenticate",async()=>{state=seed();state.tenants[0].status="suspended";assert.equal((await call("/api/me")).status,401)});
test("workspace options are restricted to active memberships",async()=>{state=seed();state.roles.push({email:"regtechnexusai@gmail.com",tenant_id:"other-tenant",role:"finance",active:1});state.roles.push({email:"regtechnexusai@gmail.com",tenant_id:"suspended-tenant",role:"admin",active:1});state.challenges.push({id_hash:hash(challengeToken),google_sub:"google-sub-1",email:"regtechnexusai@gmail.com",csrf_token:challengeCSRF,expires_at:new Date(Date.now()+300000).toISOString(),consumed_at:null});const r=await worker.default.fetch(req("/auth/tenant/options",{withToken:false,withChallenge:true}),{...env,DB:state.DB});assert.equal(r.status,200);const j=await data(r);assert.equal(j.workspaces.length,2);assert.ok(j.workspaces.every(x=>x.tenantId!=="suspended-tenant"));assert.equal(j.csrfToken,challengeCSRF)});
test("workspace selection creates a tenant-bound session and consumes challenge",async()=>{state=seed();state.roles.push({email:"regtechnexusai@gmail.com",tenant_id:"other-tenant",role:"finance",active:1});state.challenges.push({id_hash:hash(challengeToken),google_sub:"google-sub-1",email:"regtechnexusai@gmail.com",csrf_token:challengeCSRF,expires_at:new Date(Date.now()+300000).toISOString(),consumed_at:null});const h=new Headers({Origin:front,Cookie:"__Host-finance_tenant_choice="+challengeToken,"Content-Type":"application/json","X-CSRF-Token":challengeCSRF});const r=await worker.default.fetch(new Request(api+"/auth/tenant/select",{method:"POST",headers:h,body:JSON.stringify({tenantId:"other-tenant",csrfToken:challengeCSRF})}),{...env,DB:state.DB});assert.equal(r.status,200);assert.equal((await data(r)).tenantId,"other-tenant");assert.equal(state.sessions.length,2);assert.equal(state.sessions[1].tenant_id,"other-tenant");assert.ok(state.challenges[0].consumed_at);assert.match(r.headers.get("set-cookie"),/__Host-finance_session=/)});
test("selected tenant session cannot read another workspace invoices",async()=>{state=seed();state.roles.push({email:"regtechnexusai@gmail.com",tenant_id:"other-tenant",role:"finance",active:1});state.invoices.push({id:"a",tenant_id:"regtechnexusai",invoice_number:"A-1",customer:"Tenant A",invoice_date:"2026-11-01",due_date:"2026-11-10",amount_minor:1000,paid_minor:0,collection_status:"Not contacted"},{id:"b",tenant_id:"other-tenant",invoice_number:"B-1",customer:"Tenant B",invoice_date:"2026-11-01",due_date:"2026-11-10",amount_minor:2000,paid_minor:0,collection_status:"Not contacted"});state.challenges.push({id_hash:hash(challengeToken),google_sub:"google-sub-1",email:"regtechnexusai@gmail.com",csrf_token:challengeCSRF,expires_at:new Date(Date.now()+300000).toISOString(),consumed_at:null});const h=new Headers({Origin:front,Cookie:"__Host-finance_tenant_choice="+challengeToken,"Content-Type":"application/json","X-CSRF-Token":challengeCSRF});const selected=await worker.default.fetch(new Request(api+"/auth/tenant/select",{method:"POST",headers:h,body:JSON.stringify({tenantId:"other-tenant",csrfToken:challengeCSRF})}),{...env,DB:state.DB});assert.equal(selected.status,200);const cookie=selected.headers.get("set-cookie");const sessionCookie=/__Host-finance_session=([^;,]+)/.exec(cookie)?.[1];assert.ok(sessionCookie);const profileReq=new Request(api+"/api/me",{headers:{Origin:front,Cookie:"__Host-finance_session="+sessionCookie}});const profile=await worker.default.fetch(profileReq,{...env,DB:state.DB});assert.equal((await data(profile)).tenantId,"other-tenant");const invoicesReq=new Request(api+"/api/invoices",{headers:{Origin:front,Cookie:"__Host-finance_session="+sessionCookie}});const invoices=await worker.default.fetch(invoicesReq,{...env,DB:state.DB});assert.deepEqual((await data(invoices)).invoices.map(x=>x.invoice),["B-1"])});
test("workspace selection rejects a tenant without an active membership",async()=>{state=seed();state.roles.push({email:"regtechnexusai@gmail.com",tenant_id:"other-tenant",role:"finance",active:1});state.challenges.push({id_hash:hash(challengeToken),google_sub:"google-sub-1",email:"regtechnexusai@gmail.com",csrf_token:challengeCSRF,expires_at:new Date(Date.now()+300000).toISOString(),consumed_at:null});const h=new Headers({Origin:front,Cookie:"__Host-finance_tenant_choice="+challengeToken,"Content-Type":"application/json","X-CSRF-Token":challengeCSRF});const r=await worker.default.fetch(new Request(api+"/auth/tenant/select",{method:"POST",headers:h,body:JSON.stringify({tenantId:"suspended-tenant",csrfToken:challengeCSRF})}),{...env,DB:state.DB});assert.equal(r.status,403);assert.equal(state.sessions.length,1)});
test("workspace selection challenge is single-use",async()=>{state=seed();state.roles.push({email:"regtechnexusai@gmail.com",tenant_id:"other-tenant",role:"finance",active:1});state.challenges.push({id_hash:hash(challengeToken),google_sub:"google-sub-1",email:"regtechnexusai@gmail.com",csrf_token:challengeCSRF,expires_at:new Date(Date.now()+300000).toISOString(),consumed_at:null});const make=()=>new Request(api+"/auth/tenant/select",{method:"POST",headers:new Headers({Origin:front,Cookie:"__Host-finance_tenant_choice="+challengeToken,"Content-Type":"application/json","X-CSRF-Token":challengeCSRF}),body:JSON.stringify({tenantId:"other-tenant",csrfToken:challengeCSRF})});assert.equal((await worker.default.fetch(make(),{...env,DB:state.DB})).status,200);assert.equal((await worker.default.fetch(make(),{...env,DB:state.DB})).status,401)});
test("disabled role cannot authenticate",async()=>{state=seed();state.roles[0].active=0;assert.equal((await call("/api/me")).status,401)});
test("reviewer role cannot mutate invoices",async()=>{state=seed();state.roles[0].role="reviewer";assert.equal((await call("/api/invoices",{method:"POST",body:payload})).status,403)});
test("owner role can mutate invoices",async()=>{state=seed();state.roles[0].role="owner";assert.equal((await call("/api/invoices",{method:"POST",body:payload})).status,201)});
test("invoice list is tenant scoped",async()=>{state=seed();state.invoices.push({id:"foreign",tenant_id:"other-tenant",invoice_number:"OTHER",customer:"Other",invoice_date:"2026-11-01",due_date:"2026-11-10",amount_minor:1000,paid_minor:0,collection_status:"Not contacted"});assert.deepEqual((await data(await call("/api/invoices"))).invoices,[])});
test("missing CSRF blocks mutations",async()=>{state=seed();assert.equal((await call("/api/invoices",{method:"POST",csrfHeader:false,body:payload})).status,403)});
test("create invoice writes tenant ownership and audit event",async()=>{state=seed();const r=await call("/api/invoices",{method:"POST",body:payload});assert.equal(r.status,201);assert.equal((await data(r)).invoice.amount,125.5);assert.equal(state.invoices[0].tenant_id,"regtechnexusai");assert.equal(state.invoices[0].created_by,"regtechnexusai@gmail.com");assert.equal(state.audit[0][0],"regtechnexusai");assert.equal(state.audit[0][2],"invoice.created")});
test("case-insensitive duplicate invoice rejected",async()=>{state=seed();await call("/api/invoices",{method:"POST",body:payload});assert.equal((await call("/api/invoices",{method:"POST",body:{...payload,invoice:" inv-001 "}})).status,409)});
test("invalid dates and statuses are rejected",async()=>{state=seed();assert.equal((await call("/api/invoices",{method:"POST",body:{...payload,dueDate:"2026-10-01"}})).status,422);assert.equal((await call("/api/invoices",{method:"POST",body:{...payload,status:"unknown"}})).status,422)});
test("cross-tenant update and delete are blocked",async()=>{state=seed();state.invoices.push({id:"foreign",tenant_id:"other-tenant",invoice_number:"FOREIGN",customer:"Other",invoice_date:"2026-11-01",due_date:"2026-11-30",amount_minor:1000,paid_minor:0,collection_status:"Not contacted"});assert.equal((await call("/api/invoices/foreign",{method:"PUT",body:payload})).status,404);await call("/api/invoices/foreign",{method:"DELETE"});assert.equal(state.invoices.length,1)});
test("update and delete generate audit events",async()=>{state=seed();const c=await data(await call("/api/invoices",{method:"POST",body:payload}));const id=c.invoice.id;assert.equal((await call("/api/invoices/"+id,{method:"PUT",body:{...payload,customer:"Updated"}})).status,200);assert.equal((await call("/api/invoices/"+id,{method:"DELETE"})).status,200);assert.deepEqual(state.audit.map(x=>x[2]),["invoice.created","invoice.updated","invoice.deleted"])});
test("logout requires CSRF and revokes session",async()=>{state=seed();assert.equal((await call("/auth/logout",{method:"POST",csrfHeader:false})).status,403);assert.equal((await call("/auth/logout",{method:"POST"})).status,200);assert.equal((await call("/api/me")).status,401)});
test("untrusted origin is rejected",async()=>{state=seed();assert.equal((await call("/api/me",{origin:"https://attacker.invalid"})).status,403)});
test("OAuth start uses configured redirect URI and PKCE",async()=>{state=seed();const r=await call("/auth/google/start",{withToken:false,origin:null});assert.equal(r.status,302);const u=new URL(r.headers.get("Location"));assert.equal(u.searchParams.get("redirect_uri"),env.GOOGLE_REDIRECT_URI);assert.equal(u.searchParams.get("code_challenge_method"),"S256");assert.ok(u.searchParams.get("state"));assert.ok(u.searchParams.get("nonce"));assert.match(r.headers.get("set-cookie"),/__Host-finance_state=.*Secure; SameSite=Lax/)});
