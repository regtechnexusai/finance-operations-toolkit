(() => {
  "use strict";
  const api = document.querySelector('meta[name="fot-api-base"]')?.content?.replace(/\/$/, "");
  const $ = id => document.getElementById(id);
  const state = { profile: null, csrf: "", invoices: [], workspaces: [] };
  const money = n => new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"}).format(Number(n)||0);
  const request = async (path, options = {}) => {
    if (!api) throw new Error("The API endpoint has not been configured.");
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (options.csrf) headers.set("X-CSRF-Token", options.csrf);
    const response = await fetch(api + path, {...options, headers, credentials:"include", cache:"no-store"});
    const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Request failed (" + response.status + ")");
    return data;
  };
  const status = (message, bad = false) => {
    const el = $("workspaceStatus"); if (!el) return;
    el.textContent = message; el.dataset.error = bad ? "true" : "false";
  };
  const show = (id, visible) => { const el=$(id); if(el) el.hidden=!visible; };
  const clearRows = () => { const body=$("workspaceInvoiceRows"); if(body) body.replaceChildren(); };
  const cell = value => { const td=document.createElement("td"); td.textContent=String(value ?? ""); return td; };
  const button = (label, action, cls="secondary") => { const b=document.createElement("button"); b.type="button"; b.className=cls; b.textContent=label; b.addEventListener("click",action); return b; };

  async function loadProfile() {
    try {
      const me=await request("/api/me");
      state.profile=me; state.csrf=me.csrfToken || "";
      $("workspaceIdentity").textContent=me.email+" · "+me.tenantName+" · "+me.role;
      show("workspaceSignedOut",false); show("workspaceSignedIn",true); show("workspaceChoiceForm",false);
      await loadInvoices();
    } catch {
      state.profile=null; state.csrf="";
      show("workspaceSignedIn",false); show("workspaceSignedOut",true);
    }
  }
  async function loadInvoices() {
    const data=await request("/api/invoices");
    state.invoices=data.invoices || [];
    renderInvoices();
  }
  function renderInvoices() {
    clearRows();
    for (const inv of state.invoices) {
      const tr=document.createElement("tr");
      tr.append(cell(inv.invoice),cell(inv.customer),cell(inv.invoiceDate),cell(inv.dueDate),cell(money(inv.amount)),cell(money(Math.max(0,inv.amount-inv.paid))),cell(inv.status));
      const actions=document.createElement("td");
      actions.append(
        button("Edit",()=>editInvoice(inv),"secondary"),
        button("Delete",()=>deleteInvoice(inv),"quiet")
      );
      tr.append(actions); $("workspaceInvoiceRows").append(tr);
    }
    show("workspaceNoInvoices",state.invoices.length===0);
  }
  async function showWorkspaceChoices() {
    try {
      const data=await request("/auth/tenant/options");
      state.csrf=data.csrfToken || ""; state.workspaces=data.workspaces || [];
      const select=$("workspaceChoice"); select.replaceChildren();
      for(const item of state.workspaces) {
        const option=document.createElement("option"); option.value=item.tenantId;
        option.textContent=item.name+" ("+item.role+")"; select.append(option);
      }
      show("workspaceSignedOut",false); show("workspaceSignedIn",false); show("workspaceChoiceForm",true);
      status("Select the workspace you intend to access.");
    } catch(err) { status(err.message,true); show("workspaceChoiceForm",false); show("workspaceSignedOut",true); }
  }
  async function chooseWorkspace(event) {
    event.preventDefault();
    try {
      const result=await request("/auth/tenant/select",{method:"POST",csrf:state.csrf,body:JSON.stringify({tenantId:$("workspaceChoice").value,csrfToken:state.csrf})});
      state.profile=result; await loadProfile(); history.replaceState({}, "", location.pathname);
      status("Workspace selected. Your session is bound to this workspace.");
    } catch(err) { status(err.message,true); }
  }
  function resetInvoiceForm() {
    $("workspaceInvoiceForm").reset(); $("workspaceInvoiceId").value=""; show("workspaceInvoiceForm",false);
    $("workspaceInvoiceFormTitle").textContent="Add invoice";
    $("workspaceInvoiceCancel").hidden=true;
  }
  function editInvoice(inv) {
    $("workspaceInvoiceId").value=inv.id;
    $("workspaceInvoiceNumber").value=inv.invoice;
    $("workspaceCustomer").value=inv.customer;
    $("workspaceIssueDate").value=inv.invoiceDate;
    $("workspaceDueDate").value=inv.dueDate;
    $("workspaceAmount").value=inv.amount;
    $("workspacePaid").value=inv.paid;
    $("workspaceCollectionStatus").value=inv.status;
    $("workspaceFollowup").value=inv.followup || "";
    $("workspaceNotes").value=inv.notes || "";
    $("workspaceInvoiceFormTitle").textContent="Edit invoice"; show("workspaceInvoiceForm",true);
    $("workspaceInvoiceCancel").hidden=false;
    $("workspaceInvoiceNumber").focus();
  }
  async function saveInvoice(event) {
    event.preventDefault();
    const id=$("workspaceInvoiceId").value;
    const payload={
      invoice:$("workspaceInvoiceNumber").value.trim(),
      customer:$("workspaceCustomer").value.trim(),
      invoiceDate:$("workspaceIssueDate").value,
      dueDate:$("workspaceDueDate").value,
      amount:$("workspaceAmount").value,
      paid:$("workspacePaid").value || 0,
      status:$("workspaceCollectionStatus").value,
      followup:$("workspaceFollowup").value || null,
      notes:$("workspaceNotes").value
    };
    try {
      await request(id?"/api/invoices/"+encodeURIComponent(id):"/api/invoices",{
        method:id?"PUT":"POST",csrf:state.csrf,body:JSON.stringify(payload)
      });
      resetInvoiceForm(); await loadInvoices(); status(id?"Invoice updated.":"Invoice created.");
    } catch(err) { status(err.message,true); }
  }
  async function deleteInvoice(inv) {
    if(!confirm("Delete invoice "+inv.invoice+"? This action is recorded in the audit log.")) return;
    try { await request("/api/invoices/"+encodeURIComponent(inv.id),{method:"DELETE",csrf:state.csrf}); await loadInvoices(); status("Invoice deleted."); }
    catch(err) { status(err.message,true); }
  }
  async function logout() {
    try { await request("/auth/logout",{method:"POST",csrf:state.csrf}); state.profile=null; await loadProfile(); status("You have signed out."); }
    catch(err) { status(err.message,true); }
  }
  function init() {
    $("workspaceSignIn")?.addEventListener("click",()=>{ if(api) location.href=api+"/auth/google/start"; else status("API endpoint is not configured.",true); });
    $("workspaceChoiceForm")?.addEventListener("submit",chooseWorkspace);
    $("workspaceInvoiceForm")?.addEventListener("submit",saveInvoice);
    $("workspaceInvoiceCancel")?.addEventListener("click",resetInvoiceForm);
    $("workspaceAddInvoice")?.addEventListener("click",()=>{resetInvoiceForm();show("workspaceInvoiceForm",true);$("workspaceInvoiceNumber").focus();});
    $("workspaceLogout")?.addEventListener("click",logout);
    const oauth=new URLSearchParams(location.search).get("oauth");
    if(oauth==="choose_workspace") showWorkspaceChoices();
    else {
      loadProfile().then(()=> {
        if(oauth==="success") status("Google sign-in successful.");
        else if(oauth==="denied") status("This Google account has no active workspace membership.",true);
        else if(oauth==="failed") status("Google sign-in could not be completed. Please try again.",true);
      });
      if(oauth) history.replaceState({}, "", location.pathname);
    }
  }
  document.addEventListener("DOMContentLoaded",init);
})();
