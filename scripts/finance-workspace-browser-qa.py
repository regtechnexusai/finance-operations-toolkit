#!/usr/bin/env python3
"""Browser smoke tests for Free Demo isolation and authenticated workspace API contract."""
from __future__ import annotations
import json, os, re, sqlite3, subprocess, sys, time
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
API_HOST = "https://api-preview.regtechnexusai.com"
PORT = 8765

def require(condition, message):
    if not condition:
        raise AssertionError(message)

def run_demo(browser, base):
    context = browser.new_context(accept_downloads=True)
    page = context.new_page()
    errors=[]
    page.on("pageerror", lambda error: errors.append(str(error)))
    origin = base
    def api(route):
        req=route.request
        path=urlparse(req.url).path
        headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-CSRF-Token","Access-Control-Allow-Methods":"GET,POST,PUT,DELETE,OPTIONS","Vary":"Origin"}
        if req.method=="OPTIONS":
            route.fulfill(status=204,headers=headers);return
        if path=="/api/me":
            route.fulfill(status=401,headers=headers,body=json.dumps({"error":"Unauthorized"}));return
        route.fulfill(status=404,headers=headers,body=json.dumps({"error":"not found"}))
    page.route(API_HOST+"/**", api)
    page.goto(base+"/finance_candidate_live.html",wait_until="load")
    page.wait_for_function("document.querySelector('#integrityStatus').textContent.includes('PASS')")
    require(page.locator("#invoiceRows tr").count()==7,"Demo should load exactly seven fictional sample invoices")
    require("Free Demo" in page.locator("#workspaceMode").inner_text(),"Demo mode banner is missing")
    require(page.locator("#importBtn").is_disabled(),"CSV import must be disabled in Free Demo")
    require(page.evaluate("localStorage.length") == 0,"Demo must not persist customer records in browser local storage")
    for n in range(8,11):
        page.locator("#addBtn").click()
        page.locator("#invoiceForm input[name=invoice]").fill(f"DEMO-{n:04d}")
        page.locator("#invoiceForm input[name=customer]").fill(f"Fictional Test Customer {n}")
        page.locator("#invoiceForm input[name=invoiceDate]").fill("2026-11-23")
        page.locator("#invoiceForm input[name=dueDate]").fill("2026-12-01")
        page.locator("#invoiceForm input[name=amount]").fill("100")
        page.locator("#invoiceForm input[name=paid]").fill("0")
        page.locator("#invoiceForm button[type=submit]").click()
        require(page.locator("#invoiceRows tr").count()==n,"Demo add invoice/count test failed")
    require(page.locator("#addBtn").is_disabled(),"Demo must stop adding invoices at ten records")
    page.once("dialog",lambda d:d.accept())
    page.locator("#resetBtn").click()
    require(page.locator("#invoiceRows tr").count()==7,"Demo reset should restore the seven sample invoices")
    require(page.locator("#addBtn").is_enabled(),"Demo reset should restore capacity")
    require(not errors,"Browser runtime errors in demo: "+", ".join(errors))
    print("PASS: Free Demo sample-only, CSV import locked, 10-invoice cap, reset, and no localStorage")
    context.close()

def run_workspace(browser, base):
    context=browser.new_context(accept_downloads=True)
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    origin=base
    server=[{"id":"srv-001","invoice":"WORK-001","customer":"Fictional Workspace Customer","invoiceDate":"2026-11-01","dueDate":"2026-11-10","amount":1250.0,"paid":250.0,"status":"Not contacted","followup":"","notes":"","currency":"USD"}]
    events={"post":0,"put":0,"delete":0}
    requests=[]
    routeEvents=[]
    responses=[]
    failures=[]
    page.on("response",lambda response:responses.append(str(response.status)+" "+urlparse(response.url).path))
    page.on("requestfailed",lambda request:failures.append(request.method+" "+urlparse(request.url).path+" "+str(request.failure)))
    def api(route):
        req=route.request;path=urlparse(req.url).path;requests.append(req.method+" "+path)
        headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-CSRF-Token","Access-Control-Allow-Methods":"GET,POST,PUT,DELETE,OPTIONS","Vary":"Origin","Content-Type":"application/json"}
        if req.method=="OPTIONS":
            route.fulfill(status=204,headers=headers);return
        if path=="/api/me" and req.method=="GET":
            route.fulfill(status=200,headers=headers,body=json.dumps({"authenticated":True,"email":"test@example.invalid","name":"Test User","csrfToken":"qa-csrf"}));return
        if path=="/api/invoices" and req.method=="GET":
            routeEvents.append("GET invoices handled ("+str(len(server))+" records)")
            route.fulfill(status=200,headers=headers,body=json.dumps({"invoices":server}));return
        if path=="/api/invoices" and req.method=="POST":
            payload=req.post_data_json;payload["id"]=f"srv-{len(server)+1:03d}";server.append(payload);events["post"]+=1;routeEvents.append("POST invoice handled "+str(payload.get("invoice")))
            route.fulfill(status=201,headers=headers,body=json.dumps({"invoice":payload}));return
        match=re.fullmatch(r"/api/invoices/([A-Za-z0-9_-]+)",path)
        if match and req.method=="PUT":
            target=next((x for x in server if x["id"]==match.group(1)),None)
            if not target:route.fulfill(status=404,headers=headers,body=json.dumps({"error":"Not found"}));return
            target.update(req.post_data_json);events["put"]+=1;route.fulfill(status=200,headers=headers,body=json.dumps({"updated":True}));return
        if match and req.method=="DELETE":
            before=len(server);server[:]=[x for x in server if x["id"]!=match.group(1)]
            if len(server)<before:events["delete"]+=1
            route.fulfill(status=200,headers=headers,body=json.dumps({"deleted":True}));return
        route.fulfill(status=404,headers=headers,body=json.dumps({"error":"not found"}))
    page.route(API_HOST+"/**",api)
    page.goto(base+"/finance_candidate_live.html",wait_until="load")
    page.wait_for_function("document.querySelector('main.wrap').style.display !== 'none' && document.querySelector('#workspaceMode').textContent.includes('Authenticated Workspace')")
    require(page.locator("#invoiceRows tr").count()==1,"Authenticated invoice list should load from API")
    require(page.locator("#importBtn").is_enabled(),"CSV import must be enabled in authenticated mode")
    require(page.locator("#resetBtn").is_hidden(),"Sample reset must be hidden in authenticated mode")
    csv={"name":"workspace-test.csv","mimeType":"text/csv","buffer":b"invoice,customer,invoiceDate,dueDate,amount,paid,status,followup,notes\nWORK-CSV-02,Fictional Import Customer,2026-11-01,2026-11-20,450,0,Not contacted,2026-11-24,QA"}
    page.on("dialog",lambda d:(print("WORKSPACE DIALOG: "+d.message,flush=True),d.accept()))
    page.locator("#csvFile").set_input_files(csv)
    try:
        page.wait_for_function("document.querySelectorAll('#invoiceRows tr').length===2",timeout=5000)
    except Exception:
        print("CSV import debug: rows="+str(page.locator("#invoiceRows tr").count())+"; status="+page.locator("#authStatus").inner_text()+"; errors="+str(errors),flush=True)
        raise
    for _ in range(30):
        if events["post"]>=1:break
        page.wait_for_timeout(100)
    if events["post"]!=1: print("Workspace CSV sync diagnostic: status="+page.locator("#authStatus").inner_text()+"; events="+str(events)+"; requests="+str(requests)+"; pageerrors="+str(errors),flush=True)
    require(events["post"]==1,"CSV import should POST exactly one new invoice to API")
    page.wait_for_function("document.querySelector('#authStatus').textContent.includes('Workspace sync verified')")
    page.locator(".tab[data-tab=collections]").click()
    page.locator("#collectionRows tr").filter(has_text="WORK-001").locator("select[data-status]").select_option(label="Promise to pay")
    for _ in range(30):
        if events["put"]>0:break
        page.wait_for_timeout(100)
    if events["put"]<1: print("Workspace status-update diagnostic: status="+page.locator("#authStatus").inner_text()+"; events="+str(events)+"; requests="+str(requests)+"; routeEvents="+str(routeEvents)+"; responses="+str(responses)+"; failures="+str(failures)+"; pageerrors="+str(errors),flush=True)
    require(events["put"]>=1,"Collection-status change should update the API record")
    page.wait_for_function("document.querySelector('#authStatus').textContent.includes('Workspace sync verified')")
    page.locator("#addBtn").click()
    page.locator("#invoiceForm input[name=invoice]").fill("WORK-ADD-03")
    page.locator("#invoiceForm input[name=customer]").fill("Fictional Workspace Add Customer")
    page.locator("#invoiceForm input[name=invoiceDate]").fill("2026-11-23")
    page.locator("#invoiceForm input[name=dueDate]").fill("2026-12-01")
    page.locator("#invoiceForm input[name=amount]").fill("300")
    page.locator("#invoiceForm input[name=paid]").fill("0")
    page.locator("#invoiceForm button[type=submit]").click()
    for _ in range(30):
        if events["post"]>=2:break
        page.wait_for_timeout(100)
    require(events["post"]>=2,"Add invoice should POST to authenticated API")
    page.wait_for_function("document.querySelector('#authStatus').textContent.includes('Workspace sync verified')")
    page.locator(".tab[data-tab=invoices]").click()
    page.locator("#invoiceRows tr").filter(has_text="WORK-CSV-02").locator("button[data-delete]").click()
    for _ in range(30):
        if events["delete"]>=1:break
        page.wait_for_timeout(100)
    require(events["delete"]>=1,"Delete invoice should DELETE the authenticated API record")
    page.wait_for_function("document.querySelector('#authStatus').textContent.includes('Workspace sync verified')")
    with page.expect_download() as dl:
        page.locator("#exportBtn").click()
    download=dl.value
    require(download.suggested_filename.endswith(".csv"),"CSV export should download a CSV file")
    require(not errors,"Browser runtime errors in authenticated workspace: "+", ".join(errors))
    print("PASS: authenticated API bootstrap, CSV import/export, invoice add/update/delete")
    context.close()

def run_workspace_retry(browser, base):
    context=browser.new_context(accept_downloads=True)
    page=context.new_page()
    errors=[]
    page.on("pageerror",lambda error:errors.append(str(error)))
    origin=base
    server=[{"id":"retry-base","invoice":"RETRY-BASE","customer":"Sample Retry Base","invoiceDate":"2026-11-01","dueDate":"2026-11-10","amount":500,"paid":0,"status":"Not contacted","followup":"","notes":"","currency":"USD"}]
    attempts={"post":0}
    def api(route):
        req=route.request;path=urlparse(req.url).path
        headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Credentials":"true","Access-Control-Allow-Headers":"Content-Type, X-CSRF-Token","Access-Control-Allow-Methods":"GET,POST,PUT,DELETE,OPTIONS","Vary":"Origin","Content-Type":"application/json"}
        if req.method=="OPTIONS":route.fulfill(status=204,headers=headers);return
        if path=="/api/me" and req.method=="GET":route.fulfill(status=200,headers=headers,body=json.dumps({"authenticated":True,"email":"retry@example.invalid","csrfToken":"qa-retry-csrf"}));return
        if path=="/api/invoices" and req.method=="GET":route.fulfill(status=200,headers=headers,body=json.dumps({"invoices":server}));return
        if path=="/api/invoices" and req.method=="POST":
            attempts["post"]+=1
            if attempts["post"]==1:route.fulfill(status=503,headers=headers,body=json.dumps({"error":"temporary outage"}));return
            payload=req.post_data_json;payload["id"]="retry-new";server.append(payload);route.fulfill(status=201,headers=headers,body=json.dumps({"invoice":payload}));return
        match=re.fullmatch(r"/api/invoices/([A-Za-z0-9_-]+)",path)
        if match and req.method=="PUT":route.fulfill(status=200,headers=headers,body=json.dumps({"updated":True}));return
        if match and req.method=="DELETE":route.fulfill(status=200,headers=headers,body=json.dumps({"deleted":True}));return
        route.fulfill(status=404,headers=headers,body=json.dumps({"error":"not found"}))
    page.route(API_HOST+"/**",api)
    page.goto(base+"/finance_candidate_live.html",wait_until="load")
    page.wait_for_function("document.querySelector('main.wrap').style.display !== 'none'")
    page.locator("#addBtn").click()
    page.locator("#invoiceForm input[name=invoice]").fill("RETRY-NEW")
    page.locator("#invoiceForm input[name=customer]").fill("Sample Retry Customer")
    page.locator("#invoiceForm input[name=invoiceDate]").fill("2026-11-23")
    page.locator("#invoiceForm input[name=dueDate]").fill("2026-12-01")
    page.locator("#invoiceForm input[name=amount]").fill("250")
    page.locator("#invoiceForm input[name=paid]").fill("0")
    page.locator("#invoiceForm button[type=submit]").click()
    page.wait_for_function("document.querySelector('#authStatus').textContent.includes('Workspace sync failed')")
    require(page.locator("#retrySyncBtn").is_visible() and page.locator("#retrySyncBtn").is_enabled(),"Retry button must be visible/enabled after API failure")
    require(page.locator("#addBtn").is_disabled() and page.locator("#importBtn").is_disabled(),"Workspace edits must lock after sync failure")
    with page.expect_download() as dl:page.locator("#exportBtn").click()
    require(dl.value.suggested_filename.endswith(".csv"),"Export must remain available after sync failure")
    page.locator("#retrySyncBtn").click()
    page.wait_for_function("document.querySelector('#authStatus').textContent.includes('Workspace sync verified')")
    require(attempts["post"]>=2 and len(server)==2,"Retry must recover and persist the new invoice")
    require(page.locator("#invoiceRows tr").count()==2,"Recovered workspace should show both server records")
    require(page.locator("#retrySyncBtn").is_hidden() and page.locator("#addBtn").is_enabled(),"Controls should unlock after successful retry")
    require(not errors,"Browser runtime errors during retry QA: "+", ".join(errors))
    print("PASS: Workspace sync failure locks edits, export remains available, Retry recovers")
    context.close()

def contract_qa():
    html=(ROOT/"finance_candidate_live.html").read_text(encoding="utf-8")
    worker=(ROOT/"cloudflare/src/worker.js").read_text(encoding="utf-8")
    migration=(ROOT/"cloudflare/migrations/0003_invoice_number_case_insensitive.sql").read_text(encoding="utf-8")
    migrations=[(ROOT/"cloudflare/migrations"/name).read_text(encoding="utf-8") for name in ["0001_initial.sql","0002_invoice_number_unique_per_user.sql","0003_invoice_number_case_insensitive.sql"]]
    checks=[
        ("Demo uses sample data only", "let records=sample.map" in html and "localStorage" not in html),
        ("Demo invoice limit", "DEMO_MAX_INVOICES=10" in html),
        ("Demo import restriction", "CSV import is restricted to the authenticated workspace" in html),
        ("Workspace data bootstrap", "Private invoice load failed" in html and "lastSyncedRecords=new Map" in html),
        ("Targeted server deletes", "pendingDeleteIds.add" in html and "for(const id of pendingDeleteIds)" in html),
        ("No destructive reconciliation", "desiredKeys" not in html and "for(const remoteRecord of remote" not in html),
        ("All table event handlers use querySelectorAll", all("$$('[data-"+x+"]')" in html for x in ["delete","status","follow","notes"])),
        ("OAuth state/PKCE/nonce", all(x in worker for x in ["STATE_COOKIE","PKCE_COOKIE","NONCE_COOKIE","code_challenge_method","verifyID(td.id_token,e,nonce)"])),
        ("CSRF token validation", 'safeEq(req.headers.get("X-CSRF-Token"),await csrf' in worker),
        ("Exact configured origin helper", 'function origin(req,env){return req.headers.get("Origin")===frontOrigin(env)}' in worker),
        ("Reject mismatched request origins", 'if(o&&o!==frontOrigin(e))' in worker),
        ("Require exact origin for state-changing requests", 'if(["POST","PUT","DELETE"].includes(req.method)&&o!==frontOrigin(e))' in worker),
        ("CORS only allows exact configured origin", 'return origin(req,env)?{"Access-Control-Allow-Origin":frontOrigin(env)' in worker),
        ("Tenant scoped invoice queries", "WHERE user_id=?" in worker),
        ("Collection status allowlist", "COLLECTION_STATUSES.has(status)" in worker),
        ("Case-insensitive invoice uniqueness migration", "lower(trim(invoice_number))" in migration),
        ("Secret values not hardcoded", not re.search(r"(AIza[0-9A-Za-z_-]{30,}|GOCSPX-[0-9A-Za-z_-]{20,}|ghp_[A-Za-z0-9]{30,}|sk-proj-[A-Za-z0-9_-]{30,})",html+worker)),
    ]
    failures=[]
    for name,ok in checks:
        print(("PASS" if ok else "FAIL")+": "+name)
        if not ok:failures.append(name)
    if failures:raise AssertionError("Contract QA failures: "+", ".join(failures))
    print("QA revision: retry-lock, case-insensitive D1 migration, and API sync contract")
    db=sqlite3.connect(":memory:")
    db.executescript("".join(migrations))
    db.execute("INSERT INTO users(id,google_sub,email) VALUES(?,?,?)",("user-a","google-a","a@example.invalid"))
    db.execute("INSERT INTO users(id,google_sub,email) VALUES(?,?,?)",("user-b","google-b","b@example.invalid"))
    base=("id","user_id","invoice_number","customer_name","invoice_date","due_date","amount_minor","paid_minor","currency","collection_status","next_follow_up","notes")
    insert_sql="INSERT INTO invoices (" + ", ".join(base) + ") VALUES (" + ", ".join(["?"]*len(base)) + ")"
    values=("one","user-a","INV-1","Sample A","2026-11-01","2026-11-10",10000,0,"USD","Not contacted",None,"")
    db.execute(insert_sql,values)
    try:
        db.execute(insert_sql,("duplicate","user-a"," inv-1 ","Sample A","2026-11-01","2026-11-10",10000,0,"USD","Not contacted",None,""))
        raise AssertionError("Case-insensitive invoice duplicate was accepted")
    except sqlite3.IntegrityError:
        pass
    db.execute(insert_sql,("two","user-b","INV-1","Sample B","2026-11-01","2026-11-10",10000,0,"USD","Not contacted",None,""))
    print("PASS: D1 migrations 0001-0003 execute; duplicate invoice case-folding is tenant-scoped")

def main():
    contract_qa()
    server=subprocess.Popen([sys.executable,"-m","http.server",str(PORT),"--bind","127.0.0.1"],cwd=ROOT,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        time.sleep(0.5)
        base=f"http://127.0.0.1:{PORT}"
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True)
            run_demo(browser,base)
            run_workspace(browser,base)
            run_workspace_retry(browser,base)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)

if __name__=="__main__":
    main()
