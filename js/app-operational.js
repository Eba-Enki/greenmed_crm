
// ==========================
// OPERATIONAL MODULE
// ==========================
function AppOperational({session,onPortalSwitch,onLogout,onSessionUpdate,onOpenProfile}){
  const ns='ops_';
  const[view,setView]=useState('home');
  const[prev,setPrev]=useState('home');
  const[cur,setCur]=useState(null);
  const[toast,showToast]=useToast();
  const[co,setCo]=useState(DEF_CO);
  const[customers,setCustomers]=useState([]);
  const[projects,setProjects]=useState([]);
  const[salesQuotes,setSalesQuotes]=useState([]);
  const[salesInvoices,setSalesInvoices]=useState([]);
  const[purchaseQuotes,setPurchaseQuotes]=useState([]);
  const[purchaseOrders,setPurchaseOrders]=useState([]);
  const[receivedInvoices,setReceivedInvoices]=useState([]);
  // Quotes and invoices the group company (e.g. Egefe) collects from its own suppliers in Turkey
  const[srcQuotes,setSrcQuotes]=useState([]);
  const[srcInvoices,setSrcInvoices]=useState([]);
  const[projExpenses,setProjExpenses]=useState([]); // paid by the group company, see PROJECT EXPENSES
  // Approximate costs: purchase prices collected per item, then freight / customs / margin rates on top (see CE logic)
  const[costEsts,setCostEsts]=useState([]);
  const[purchasePrices,setPurchasePrices]=useState({});
  // Product Pool lines removed by hand: {lineId: 'YYYY-MM-DD'} while in Deleted items, {purged: date} once deleted from there
  const[poolHidden,setPoolHidden]=useState({});
  const[expenses,setExpenses]=useState([]);
  const[expCats,setExpCats]=useState([]);
  const[documents,setDocuments]=useState([]);
  // Bank accounts (co.banks, also printed on the PDFs) with their transactions (see BANK at the end of this file)
  const[bankTx,setBankTx]=useState([]);
  const[incomeCats,setIncomeCats]=useState([]);
  const[selectedBankId,setSelectedBankId]=useState(null);
  const[selectedContactId,setSelectedContactId]=useState(null); // contact whose statement is open
  const[virmans,setVirmans]=useState([]); // contact transfers (see OpsVirmanForm)
  const[editingBank,setEditingBank]=useState(null);
  const[cnt,setCnt]=useState({sq:0,si:0,po:0,prj:0});
  const[confirmDlg,setConfirmDlg]=useState(null);
  useEscape(()=>setConfirmDlg(null),!!confirmDlg);
  const askConfirm=(msg,onYes)=>setConfirmDlg({msg,onYes});
  const[showDocForm,setShowDocForm]=useState(false);const[docToEdit,setDocToEdit]=useState(null);
  // Set by whichever form is currently mounted (see each form's "dirtyCheckRef.current=..." line);
  // reset to null right before render so a non-form view never carries a stale checker over.
  // Uses the global (portal-mounted) confirm dialog, not the local askConfirm modal: askConfirm's
  // state lives in this component, so opening/closing it would re-render AppOperational — and
  // since these forms are nested function declarations, any re-render of AppOperational recreates
  // their identity and remounts them, silently wiping the very changes the user chose to keep.
  // The global dialog's state lives outside this tree entirely, so "stay" truly leaves the form untouched.
  const dirtyCheckRef=useRef(null);
  // OpsSettings keeps its draft here: like the forms above it is a nested function declaration,
  // so any re-render of AppOperational remounts it and would otherwise reset unsaved edits.
  const settingsDraftRef=useRef(null);
  const goGuarded=(v,from)=>{
    if(dirtyCheckRef.current&&dirtyCheckRef.current())askUnsaved().then(ok=>{if(ok)go(v,from);});
    else go(v,from);
  };
  const guardedPortalSwitch=p=>{
    if(dirtyCheckRef.current&&dirtyCheckRef.current())askUnsaved().then(ok=>{if(ok)onPortalSwitch(p);});
    else onPortalSwitch(p);
  };
  const guardedLogout=()=>{
    if(dirtyCheckRef.current&&dirtyCheckRef.current())askUnsaved().then(ok=>{if(ok)onLogout();});
    else onLogout();
  };
  // Switching language reloads the page, so an open form's unsaved edits need the same guard
  const guardedLang=l=>{
    if(dirtyCheckRef.current&&dirtyCheckRef.current())askUnsaved().then(ok=>{if(ok)setLang(l);});
    else setLang(l);
  };

  useEffect(()=>{
    const load=k=>LS.get(ns+k);
    // Projects joined Settings → Numbering; at first they take the sales quotation's year digits and start number
    const c0=load('co');
    const c=c0&&!('prjPfx'in c0)?{...c0,prjPfx:'PRJ'+((/\d+$/.exec((c0.sqPfx||'').trim())||[''])[0]),prjStart:c0.sqStart||'1'}:c0;
    if(c!==c0)LS.set(ns+'co',c);
    const logo=getLogo();const signature=getSignature();if(c)setCo({...DEF_CO,...c,logo:logo||'',signature:signature||''});else setCo({...DEF_CO,logo:logo||'',signature:signature||''});
    const cu=load('cust');if(cu){const migrated=cu.map(c=>{if('name'in c&&!('contact'in c)){const{name,...rest}=c;return{...rest,contact:name};}return c;});setCustomers(migrated);if(migrated.some((c,i)=>c!==cu[i]))LS.set(ns+'cust',migrated);}
    // Once: projects numbered by the old counter (PRJ-0006) are renumbered from Settings → Numbering, each in the
    // series of its start year (the year digits of the prefix or start number swapped for it), oldest first, and the
    // copies of the number on documents follow. The flag sits in the counters like chargeCats below
    let cn=load('cnt');let pr=load('proj');const prjMap={};
    if(pr&&!(cn&&cn.prjNums)){
      const legacy=n=>/^PRJ-\d+$/.test(n||'');
      const pfx=((c&&c.prjPfx)||'').trim()||DEF_CO.prjPfx,start=String((c&&c.prjStart)||'1');
      const used=pr.map(p=>p.number).filter(n=>!legacy(n));
      const series=p=>{
        const yy=/^\d{4}-/.test(p.startDate||'')?p.startDate.slice(2,4):'';
        if(yy&&/\d\d$/.test(pfx))return[pfx.slice(0,-2)+yy,start];
        if(yy&&/^\d{6}$/.test(start))return[pfx,yy+start.slice(2)];
        return[pfx,start];
      };
      pr.filter(p=>legacy(p.number)).sort((a,b)=>(a.startDate||'').localeCompare(b.startDate||'')||a.number.localeCompare(b.number))
        .forEach(p=>{const[sp,ss]=series(p);const n=nextDocNum(sp,ss,used);used.push(n);prjMap[p.number]=n;});
      if(Object.keys(prjMap).length){pr=pr.map(p=>prjMap[p.number]?{...p,number:prjMap[p.number]}:p);LS.set(ns+'proj',pr);}
      cn={...(cn||{sq:0,si:0,po:0,prj:0}),prjNums:1};LS.set(ns+'cnt',cn);
    }
    const reNum=(key,list)=>{
      if(!list||!Object.keys(prjMap).length)return list;
      const next=list.map(d=>prjMap[d.projectNumber]?{...d,projectNumber:prjMap[d.projectNumber]}:d);
      if(next.some((d,i)=>d!==list[i]))LS.set(ns+key,next);
      return next;
    };
    if(pr)setProjects(pr);
    const sq=reNum('sq',load('sq'));if(sq)setSalesQuotes(sq);
    const si=reNum('si',load('si'));if(si)setSalesInvoices(si);
    const pq=load('pq');const po=load('po');const ri=load('ri');
    const migratedPO=(po||[]).map(p=>{const out={...p};delete out.status;if(!out.linkedRI){const linked=(ri||[]).find(r=>r.poId===p.id);if(linked)out.linkedRI={id:linked.id,number:linked.number};}return out;});
    const migratedPQ=(pq||[]).map(q=>{const out={...q};delete out.status;if(!out.linkedPO){const linked=migratedPO.find(p=>p.pqId===q.id);if(linked)out.linkedPO={id:linked.id,number:linked.number};}return out;});
    const migratedRI=(ri||[]).map(r=>r.status==='pending'?{...r,status:'unpaid'}:r);
    if(pq&&migratedPQ.some((q,i)=>q!==pq[i]))LS.set(ns+'pq',migratedPQ);
    if(po&&migratedPO.some((p,i)=>p!==po[i]))LS.set(ns+'po',migratedPO);
    if(ri&&migratedRI.some((r,i)=>r!==ri[i]))LS.set(ns+'ri',migratedRI);
    if(pq)setPurchaseQuotes(reNum('pq',migratedPQ));
    if(po)setPurchaseOrders(reNum('po',migratedPO));
    if(ri)setReceivedInvoices(reNum('ri',migratedRI));
    const srq=reNum('srcq',load('srcq'));if(srq)setSrcQuotes(srq);
    const sri=reNum('srci',load('srci'));if(sri)setSrcInvoices(sri);
    const pex=reNum('pexp',load('pexp'));if(pex)setProjExpenses(pex);
    const ce=reNum('ce',load('ce'));if(ce)setCostEsts(ce);
    // Pool purchase prices were keyed by quotation id + line id (lost on every revision); they move to
    // quote group + line key, the latest revision's price winning, and keep the £ they were shown in
    const ph=load('poolhide');if(ph&&typeof ph==='object'&&!Array.isArray(ph))setPoolHidden(ph);
    const pp=load('pp');
    if(pp&&!Array.isArray(pp)){
      const next={},rev={};let moved=false;
      Object.entries(pp).forEach(([k,v])=>{
        if(k.includes('|')){next[k]=v;return;}
        const q=(sq||[]).find(x=>x.id&&k.startsWith(x.id+'_'));
        const it=q&&(q.items||[]).find(i=>i.id===k.slice(q.id.length+1));
        if(!it){next[k]=v;return;}
        const nk=(q.base||q.number)+'|'+(it.key||it.id);
        moved=true;
        if(nk in rev&&rev[nk]>(q.rev||0))return;
        rev[nk]=q.rev||0;
        next[nk]=typeof v==='object'?v:{price:String(v),currency:'GBP'};
      });
      setPurchasePrices(next);
      if(moved)LS.set(ns+'pp',next);
    }
    // Expense categories become {id, code, name, parentId}; the English starter names turn Turkish, and each
    // expense gets the id of its category (matched by name) so renaming a category no longer cuts it loose
    const ec=load('expcat');
    let catChanged=!ec||ec.some(c=>typeof c==='string');
    const cats=(ec||EXP_CATS_DEF).map(c=>{
      const o=typeof c==='string'?{id:uid(),name:c}:{...c};
      const turkish=EXP_CAT_TR[o.name];
      if(turkish||!('code' in o)||!('parentId' in o))catChanged=true;
      return{...o,name:turkish||o.name,code:o.code||'',parentId:o.parentId||null};
    });
    setExpCats(cats);if(catChanged)LS.set(ns+'expcat',cats);
    const ex=load('exp');
    if(ex){
      const next=ex.map(e=>{
        if(e.categoryId&&cats.some(c=>c.id===e.categoryId)||!e.category)return e;
        const nm=(EXP_CAT_TR[e.category]||e.category).toLowerCase();
        const c=cats.find(x=>x.name.toLowerCase()===nm);
        return c?{...e,categoryId:c.id,category:c.name}:e;
      });
      if(next.some((e,i)=>e!==ex[i]))LS.set(ns+'exp',next);
      setExpenses(reNum('exp',next));
    }
    const docs=reNum('docs',load('docs'));if(docs)setDocuments(docs);
    const btx=load('banktx');if(btx)setBankTx(btx);
    const vir=load('virman');if(vir)setVirmans(vir);
    const icat=load('incomecat');setIncomeCats(icat||INCOME_CATS_DEF.map(nm=>({id:uid(),name:nm})));
    if(cn)setCnt(cn);
    // Once: starter categories for charges on supplier documents. The flag sits in the counters (merged, never lost),
    // so categories deleted afterwards do not come back
    if(!(cn&&cn.chargeCats)){
      const has=n=>cats.some(c=>(c.name||'').toLocaleLowerCase('tr')===n.toLocaleLowerCase('tr'));
      let main=cats.find(c=>(c.name||'').toLocaleLowerCase('tr')==='tedarik masrafları');
      const add=[];
      if(!main){main={id:uid(),code:'',name:'Tedarik Masrafları',parentId:null};add.push(main);}
      ['Ambalaj','Navlun','Gümrük','Sigorta','Banka Masrafları'].filter(n=>!has(n)).forEach(n=>add.push({id:uid(),code:'',name:n,parentId:main.id}));
      if(add.length){const next=[...cats,...add];setExpCats(next);LS.set(ns+'expcat',next);}
      const c2={...(cn||{sq:0,si:0,po:0,prj:0}),chargeCats:1};setCnt(c2);LS.set(ns+'cnt',c2);
    }
    setView('home');setCur(null);
  },[]);

  const[navSeq,setNavSeq]=useState(0);
  const go=(v,from)=>{setPrev(from||view);setView(v);setNavSeq(n=>n+1);};
  const save=(key,setter,data)=>{setter(data);LS.set(ns+key,data)};
  const sSQ=d=>save('sq',setSalesQuotes,d);
  const sSI=d=>save('si',setSalesInvoices,d);
  const sPQ=d=>save('pq',setPurchaseQuotes,d);
  const sPO=d=>save('po',setPurchaseOrders,d);
  const sRI=d=>save('ri',setReceivedInvoices,d);
  const sSRQ=d=>save('srcq',setSrcQuotes,d);
  const sSRI=d=>save('srci',setSrcInvoices,d);
  const sPExp=d=>save('pexp',setProjExpenses,d);
  const sCE=d=>save('ce',setCostEsts,d);
  // Purchase price entered by hand in the Product Pool: {price, currency}; an empty price removes it
  const setPoolRows=(ids,val)=>{const next={...poolHidden};ids.forEach(id=>{if(val===undefined)delete next[id];else next[id]=val;});setPoolHidden(next);LS.set(ns+'poolhide',next);};
  const hidePoolRows=ids=>setPoolRows(ids,td());
  const restorePoolRows=ids=>setPoolRows(ids,undefined);
  const purgePoolRows=ids=>setPoolRows(ids,{purged:td()});
  const sPP=(id,val)=>{const next={...purchasePrices};if(val&&+val.price>0)next[id]=val;else delete next[id];setPurchasePrices(next);LS.set(ns+'pp',next);};
  const sExp=d=>save('exp',setExpenses,d);
  const sExpCats=d=>save('expcat',setExpCats,d);
  const sProj=d=>save('proj',setProjects,d);
  const sCust=d=>save('cust',setCustomers,d);
  const sDocs=d=>save('docs',setDocuments,d);
  const sBankTx=d=>save('banktx',setBankTx,d);
  const sVirmans=d=>save('virman',setVirmans,d);
  // Banks save at once, as in Settings; the rest of the company settings is left as stored
  const setBanks=banks=>{LS.set(ns+'co',{...(LS.get(ns+'co')||{}),banks});setCo(x=>({...x,banks}));};
  const bank=makeOpsBankActions({banks:co.banks||[],setBanks,bankTx,sBankTx,extraAllocs:virmans,showToast,go,prev,setCur,txView:'bank_tx_form',fxView:'bank_fx_form',
    docs:{invoice:{list:salesInvoices,set:sSI,unpaid:'sent'},received:{list:receivedInvoices,set:sRI,unpaid:'unpaid'}}});
  // The bank screens read a document's customer as client.name and its supplier as supplier
  const bankInvoices=salesInvoices.map(d=>({...d,client:{...(d.client||{}),name:(d.client&&(d.client.company||d.client.contact))||''}}));
  const bankReceived=receivedInvoices.map(d=>({...d,supplier:d.supplierCompany||''}));
  // What a contact's balance and statement are built from
  const ledgerData={sales:salesInvoices,bills:receivedInvoices,bankTx,virmans,banks:co.banks||[]};
  // Contact transfers: saving or deleting one updates the paid status of the invoices it settles
  const mkVirman=()=>({id:null,date:td(),amount:'',currency:'GBP',debitId:'',creditId:'',reference:'',description:'',allocations:[]});
  const handleSaveVirman=v=>{
    const old=virmans.find(x=>x.id===v.id);
    const next=old?virmans.map(x=>x.id===v.id?v:x):[...virmans,v];
    sVirmans(next);
    bank.syncDocStatuses(bankTx,[...((old&&old.allocations)||[]),...(v.allocations||[])],next);
    showToast(tr('Saved ✓'));go(prev);
  };
  const handleDeleteVirman=async v=>{
    if(!(await askGlobalConfirm(tr('Delete this contact transfer?'),{confirmLabel:tr('Delete')})))return false;
    const next=virmans.filter(x=>x.id!==v.id);
    sVirmans(next);
    bank.syncDocStatuses(bankTx,v.allocations||[],next);
    showToast(tr('Deleted'));
    return true;
  };

  // ── DOCUMENT NUMBERS ──
  // PREFIX + 4 digits (SQ0001), using the prefix and start number from Settings → Numbering.
  // The next number follows the highest existing one with that prefix — no counter, so cancelled
  // or deleted drafts never leave gaps. A number that doesn't start with the current prefix was
  // typed by hand and is kept as is.
  const docPfx=k=>(co[k+'Pfx']||'').trim()||DEF_CO[k+'Pfx'];
  // A quotation number typed by hand (manualNo) stays out of the series even when it starts with the prefix,
  // and so do its revisions (they share its base)
  const sqBase=q=>(q.base||q.number||'').replace(/\.R\d+$/,'');
  const usedDocNums={
    sq:()=>{const hand=new Set(salesQuotes.filter(q=>q.manualNo).map(sqBase));return salesQuotes.map(sqBase).filter(b=>!hand.has(b));},
    si:()=>salesInvoices.filter(d=>!d.manualNo).map(d=>d.number), // like quotations, typed numbers stay out of the series
    po:()=>purchaseOrders.map(d=>d.number),
    ce:()=>costEsts.map(d=>d.number),
    prj:()=>projects.map(p=>p.number),
  };
  const docNum=k=>{
    let n=nextDocNum(docPfx(k),co[k+'Start'],usedDocNums[k]());
    // Skip a number a hand-typed quotation already holds
    const held=k==='sq'?salesQuotes.map(sqBase):k==='si'?salesInvoices.map(d=>d.number||''):null;
    if(held){const taken=new Set(held.map(x=>x.toUpperCase()));while(taken.has(n.toUpperCase()))n=nextDocNum(docPfx(k),co[k+'Start'],[n]);}
    return n;
  };
  const isAutoNum=(k,num)=>!num||num.startsWith(docPfx(k));

  // ── SALES QUOTATION LOGIC ──
  // Each quote group has a base number (SQ0001).
  // revNum=0 → SQ0001, revNum=1 → SQ0001.R01, etc.
  // items carry invoicedQty (tracked per item)
  const assignQuoteNumber=(q)=>{
    // A hand-typed number becomes its own base so the quote list can group its revisions
    if(q.manualNo||!isAutoNum('sq',q.number))return q.base?q:{...q,base:q.number};
    // Revisions keep the base of the quote they revise
    if(q.base)return{...q,number:genQuoteNum(q.base,q.rev||0)};
    const base=docNum('sq');
    return{...q,base,number:genQuoteNum(base,q.rev||0)};
  };
  const mkSalesQuote=(base,rev,fromQuote)=>{
    const num=genQuoteNum(base,rev);
    return{id:null,base,rev,number:num,date:td(),validUntil:addD(30),
      currency:(fromQuote&&fromQuote.currency)||'GBP',
      status:'draft',locked:false,
      ...(isServiceQ(fromQuote)?{kind:'service'}:{}), // a revision keeps its quotation's type
      project:(fromQuote&&fromQuote.project)||'',
      projectNumber:(fromQuote&&fromQuote.projectNumber)||'',
      client:(fromQuote&&fromQuote.client)?{...fromQuote.client}:{name:'',company:'',address:'',email:'',phone:'',ref:''},
      shipToEnabled:(fromQuote&&fromQuote.shipToEnabled)||false,
      shipTo:(fromQuote&&fromQuote.shipTo)?{...fromQuote.shipTo}:{company:'',contact:'',email:'',phone:'',address:'',ref:''},
      // Lines keep their key across revisions so procurement matches still point at them
      items:((fromQuote&&fromQuote.items)||[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:'',invoicedQty:0}]).map(i=>({...i,id:uid(),key:fromQuote?sqItemKey(i):undefined,invoicedQty:0})),
      notes:(fromQuote&&fromQuote.notes)||'',
      // Terms and discount carry over to the next revision
      paymentTerms:(fromQuote&&fromQuote.paymentTerms)||'',deliveryTime:(fromQuote&&fromQuote.deliveryTime)||'',
      ...(fromQuote&&fromQuote.discOn?{discOn:true,discType:fromQuote.discType||'pct',discRate:fromQuote.discRate||'',discAmt:fromQuote.discAmt||''}:{})};
  };

  // Any quotation can be edited; anything past draft asks first (its status and lock stay as they are).
  // _unlock opens a locked quotation's fields for this edit only and is not saved.
  const QUOTE_EDIT_WARN={
    sent:'This quotation has been sent to the customer. Edit it anyway?',
    approved:'This quotation is approved and locked. Edit it anyway?',
    locked:'This quotation is approved and locked. Edit it anyway?',
    passive:'This quotation is passive — a newer revision replaced it. Edit it anyway?',
    closed:'This quotation is closed — it has been fully invoiced. Edit it anyway?',
  };
  const editQuote=q=>{
    const open=()=>{setCur(q.status==='draft'?q:{...q,_unlock:true});go('sales_quote_form');};
    const warn=QUOTE_EDIT_WARN[q.status];
    if(!warn){open();return;}
    askGlobalConfirm(tr(warn),{confirmLabel:tr('Edit anyway'),cancelLabel:tr('Cancel')}).then(ok=>{if(ok)open();});
  };
  const handleSaveSQ=q0=>{
    const{_unlock,_revOf,...q}=addrCaseDoc(q0);
    const fresh=!q.id;
    const numbered=fresh?assignQuoteNumber(q):q;
    const saved={...numbered,id:numbered.id||uid()};
    // A new revision replaces the quote it revises only now, when it is saved; prevStatus lets that quote take its
    // place again if the revision is deleted later
    const base=_revOf?salesQuotes.map(x=>x.id===_revOf?{...x,status:'passive',locked:false,prevStatus:x.status}:x):salesQuotes;
    sSQ(fresh?[...base,saved]:base.map(x=>x.id===saved.id?saved:x));
    showToast(tr('Saved ✓'));go('sales_quotes');
  };

  // Opens the next revision as an unsaved draft; cancelling it leaves the current quote exactly as it was
  const handleNewRevision=(q)=>{
    const newQ={...mkSalesQuote(q.base,q.rev+1,q),_revOf:q.id};
    setCur(newQ);go('sales_quote_form');
  };
  // After quotes are deleted: in each group whose latest revision went, the revision before it becomes the active
  // quote again, with the status it had before it was revised
  const reactivateAfterDelete=list=>{
    const groups={};
    list.forEach(q=>{const b=sqBaseOf(q);(groups[b]=groups[b]||[]).push(q);});
    const back=new Set(Object.values(groups).map(revs=>revs.reduce((a,x)=>(x.rev||0)>(a.rev||0)?x:a)).filter(q=>q.status==='passive').map(q=>q.id));
    if(!back.size)return list;
    return list.map(q=>{
      if(!back.has(q.id))return q;
      const{prevStatus,...rest}=q;
      const st=prevStatus||'sent';
      return{...rest,status:st,locked:st==='approved'||st==='locked'};
    });
  };

  const handleUnlockQuote=(q)=>{
    if(q.status==='locked'||q.status==='approved'){
      handleNewRevision(q);
    } else {
      sSQ(salesQuotes.map(x=>x.id===q.id?{...x,locked:false,status:'draft'}:x));
      showToast(tr('Quote unlocked'));
    }
  };

  const handleMarkAsSent=(q)=>{
    sSQ(salesQuotes.map(x=>x.id===q.id?{...x,status:'sent'}:x));
    showToast(tr('Quote marked as sent'));
  };
  const handleMarkInvoiceAsSent=(inv)=>{
    sSI(salesInvoices.map(x=>x.id===inv.id?{...x,status:'sent'}:x));
    showToast(tr('Invoice marked as sent'));
  };
  const handleApproveQuote=(q)=>{
    // already fully invoiced on an earlier revision → it closes right away
    sSQ(syncQuoteStatuses(salesQuotes.map(x=>x.id===q.id?{...x,status:'approved',locked:true}:x),salesInvoices));
    showToast(tr('Quote approved & locked'));
  };

  // What is still to invoice on a quote. Invoices count per quotation line across every revision of the group (lines
  // keep their key across revisions), so a revision of a partly invoiced quote only offers what is left.
  // A service quotation (kind 'service', chosen in its header) is invoiced by amount: each of its lines can be
  // invoiced in parts (11,000 of 27,500) until its total is reached. A goods quotation is invoiced by quantity.
  const isServiceQ=q=>!!q&&q.kind==='service';
  const invoicedByKey=(base,invs=salesInvoices,quotes=salesQuotes,byAmount=false)=>{
    const byId={};quotes.forEach(q=>{byId[q.id]=q;});
    const m={};
    invs.forEach(si=>{
      const sq=byId[si.quoteId];
      if(!sq||sqBaseOf(sq)!==base)return;
      (si.items||[]).forEach(ii=>{
        const line=(sq.items||[]).find(i=>i.id===ii.quoteItemId);
        const k=line?sqItemKey(line):ii.quoteItemKey;
        if(k)m[k]=(m[k]||0)+(byAmount?lt(ii):+(ii.qty||0));
      });
    });
    return m;
  };
  // Every line with what is left of it (remainingQty, and remainingAmt in the quote's currency); `all` keeps the
  // lines with nothing left too
  const quoteRemaining=(q,invs=salesInvoices,quotes=salesQuotes,all=false)=>{
    const svc=isServiceQ(q);
    const done=invoicedByKey(sqBaseOf(q),invs,quotes,svc);
    return(q.items||[]).map(it=>{
      const invoiced=done[sqItemKey(it)]||0;
      if(svc){const rem=Math.round((lt(it)-invoiced)*100)/100;return{...it,invoicedAmt:invoiced,remainingAmt:rem,remainingQty:rem>0.005?+(it.qty||0):0};}
      const remQ=+(it.qty||0)-invoiced;
      return{...it,invoicedQty:invoiced,remainingQty:remQ,remainingAmt:remQ*(+(it.price||0))};
    }).filter(it=>all||(svc?it.remainingAmt>0.005:it.remainingQty>0));
  };
  const getQuoteRemainingItems=(q,invs=salesInvoices,quotes=salesQuotes)=>quoteRemaining(q,invs,quotes);
  // An approved quote closes once every line is invoiced and opens again when an invoice is removed or reduced
  const syncQuoteStatuses=(quotes,invs)=>{
    let changed=false;
    const next=quotes.map(q=>{
      if(q.status!=='approved'&&q.status!=='closed')return q;
      const st=getQuoteRemainingItems(q,invs,quotes).length?'approved':'closed';
      if(st===q.status)return q;
      changed=true;return{...q,status:st};
    });
    return changed?next:quotes;
  };
  const saveInvoices=invs=>{
    sSI(invs);
    const next=syncQuoteStatuses(salesQuotes,invs);
    if(next!==salesQuotes)sSQ(next);
  };

  // Create SI from quote
  const mkSalesInvoice=(q)=>{
    const num=docNum('si');
    const remaining=getQuoteRemainingItems(q);
    // A service line comes over as one amount: what is left of it
    const svcLine=it=>isServiceQ(q)?{qty:'1',price:String(it.remainingAmt)}:{};
    return{id:null,number:num,quoteId:q.id,quoteNum:q.number,date:td(),terms:'Due on Receipt',currency:q.currency||'GBP',bankId:q.bankId||'',paymentTerms:q.paymentTerms||'',status:'draft',project:q.project||'',projectNumber:q.projectNumber||'',client:{...q.client},shipToEnabled:q.shipToEnabled||false,shipTo:q.shipTo?{...q.shipTo}:{company:'',contact:'',email:'',phone:'',address:''},items:remaining.map(it=>({id:uid(),quoteItemId:it.id,quoteItemKey:sqItemKey(it),item:it.item,desc:it.desc,unit:it.unit,price:it.price,qty:String(it.remainingQty),maxQty:it.remainingQty,...svcLine(it)})),notes:q.notes||''};
  };
  const assignInvoiceNumber=(si)=>{
    return !si.manualNo&&isAutoNum('si',si.number)?{...si,number:docNum('si')}:si;
  };

  const handleSaveSI=si0=>{
    // _pct is the percentage typed on a service line while editing; the amount (price) is what is kept
    const si=addrCaseDoc({...si0,items:(si0.items||[]).map(({_pct,...it})=>it)});
    const fresh=!si.id;
    const numbered=fresh?assignInvoiceNumber(si):si;
    const saved={...numbered,id:numbered.id||uid()};
    // The quote's status follows from all its invoices including this one (an edited invoice replaces its old version)
    saveInvoices(fresh?[...salesInvoices,saved]:salesInvoices.map(x=>x.id===saved.id?saved:x));
    showToast(tr('Invoice saved'));go('sales_invoices');
  };

  // ── ITEM MATCHING ──
  // Supplier lines are matched by hand to the customer's lines: a received quote / PO / received invoice points at a
  // sales quotation group (sqBase) and each of its lines at one customer line (sqKey). Matches resolve against the
  // group's latest revision; quotation lines keep their key across revisions (older lines use their id).
  const sqItemKey=it=>it.key||it.id;
  // Customer lines a supplier line is matched to: one (sqKey), or several when its quantity is split across them
  // (sqSplit: [{key, qty}], on sub-supplier quote lines; a transfer turns such a line into one line per customer line)
  const lineKeys=it=>it.sqSplit&&it.sqSplit.length>1?it.sqSplit.map(a=>a.key).filter(Boolean):it.sqKey?[it.sqKey]:[];
  const sqBaseOf=q=>q.base||q.number;
  const latestSQ=base=>base?salesQuotes.filter(q=>sqBaseOf(q)===base).reduce((a,q)=>!a||(q.rev||0)>(a.rev||0)?q:a,null):null;
  const sqLineText=it=>it.desc||it.item||'—';

  // ── PRODUCT IDENTITY ──
  // Two lines are the same product when their codes match or their descriptions match, ignoring case, spaces and
  // punctuation ("Pipet 10ml" = "pipet 10 ML"). Descriptions sharing 60 % of their words and the same numbers are only
  // similar: "Pipet 10 ml" and "Pipet 100 ml" share two of three words but are different products.
  const prodKey=s=>String(s||'').replace(/[İIı]/g,'i').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
  const prodWords=s=>String(s||'').replace(/[İIı]/g,'i').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const prodNumbers=s=>(String(s||'').match(/\d+(?:[.,]\d+)?/g)||[]).map(n=>n.replace(',','.')).sort().join('|');
  const similarProduct=(a,b)=>{
    if(prodNumbers(a)!==prodNumbers(b))return false;
    const t1=prodWords(a),t2=prodWords(b);
    const[shorter,longer]=t1.length<=t2.length?[t1,t2]:[t2,t1];
    return shorter.length>0&&shorter.filter(t=>longer.includes(t)).length/shorter.length>=0.6;
  };

  // ── CHARGES ON SUPPLIER DOCUMENTS ──
  // A line marked kind 'charge' (packing, freight, customs, insurance, bank charges…) is not a product: it carries an
  // expense category (expCatId), is never matched to a customer line and stays out of the Product Pool; the project
  // shows it under Expenses. Its cost is what the supplier billed for it: after the discount, VAT included.
  const isCharge=it=>!!it&&it.kind==='charge';
  const lineGross=(d,i)=>lt(i)*(1-(d.discOn?lineRate(i,'discRate',d.discRate):0)/100)*(1+(d.vatOn?lineRate(i,'vatRate',d.vatRate):0)/100);
  const CHARGE_GUESS=[[/\b(packing|packaging|crating|ambalaj)\b/i,'Ambalaj'],[/\b(freight|shipping|courier|carriage|navlun|nakliye|kargo)\b/i,'Navlun'],
    [/\b(customs|clearance|duty|duties|gümrük)\b/i,'Gümrük'],[/\b(insurance|sigorta)\b/i,'Sigorta'],[/\b(bank|swift|havale)\b/i,'Banka Masrafları'],
    [/\b(handling|charges?|fees?|surcharge)\b/i,'Tedarik Masrafları']];
  // Expense category for a description that reads like a charge ('' when its category is missing), undefined otherwise
  const guessCharge=desc=>{const g=CHARGE_GUESS.find(([re])=>re.test(desc||''));if(!g)return undefined;const c=expCats.find(x=>(x.name||'').toLocaleLowerCase('tr')===g[1].toLocaleLowerCase('tr'));return c?c.id:'';};
  const chargeCats=()=>expCatTree(expCats).map(({c,depth})=>({id:c.id,label:(depth?'\u00a0\u00a0\u00a0':'')+expCatLabel(c)}));
  // The charge lines of the received invoices as expense rows, listed with the expenses entered by hand. They live on
  // the invoice, so they are changed there (fromInvoice; riId). The sub-supplier charges are not Green Med's own
  // expenses: they are the project's indirect costs (srcCharges) and stay out of the Expenses list.
  const chargeRows=(docs,key,label,cur)=>docs.flatMap(d=>(d.items||[]).filter(isCharge).map(i=>({id:key+':'+d.id+':'+i.id,[key==='ri'?'riId':'srcInvId']:d.id,fromInvoice:true,
    date:d.date||'',currency:d.currency||cur,amount:lineGross(d,i),description:i.desc||i.item||'',categoryId:i.expCatId||'',category:i.expCatId?'':tr('Charge'),
    project:d.project||'',employee:'',reference:d.number||'',src:label+' '+(d.number||'')+(d.supplierCompany?' · '+d.supplierCompany:'')})));
  const invoiceCharges=chargeRows(receivedInvoices,'ri',tr('Received invoice'),'GBP');

  // ── PRICE RECORDS ──
  // Every priced quotation line, for a product's price history: sent quotations, once each with their current
  // revision (the prices of the revisions it replaced ride along in prev), and received quotes. Orders and invoices
  // repeat a quote's price, so they stay out.
  const BUY_RANK={pq:2,manual:1}; // on the same date a supplier's quote wins over a price entered by hand
  const priceRecords=(()=>{
    const out=[];
    const add=(side,kind,doc,it,extra)=>{
      const price=+it.price;
      if(!(price>0)||!(it.desc||it.item))return;
      out.push({side,kind,docId:doc.id,date:doc.date||'',number:doc.number||'',qty:it.qty,unit:it.unit||'',price,currency:doc.currency||'GBP',
        code:it.item||'',name:it.desc||'',codeKey:prodKey(it.item),nameKey:prodKey(it.desc),...extra});
    };
    const client=d=>(d.client&&(d.client.company||d.client.contact))||'';
    const groups={};
    salesQuotes.filter(q=>q.status!=='draft').forEach(q=>{const b=sqBaseOf(q);(groups[b]=groups[b]||[]).push(q);});
    Object.values(groups).forEach(revs=>{
      const sorted=[...revs].sort((a,b)=>(a.rev||0)-(b.rev||0)),q=sorted[sorted.length-1];
      if(isServiceQ(q))return; // services are not products
      (q.items||[]).forEach(it=>{
        const k=sqItemKey(it),prev=[];
        sorted.slice(0,-1).forEach(o=>{
          const x=(o.items||[]).find(i=>sqItemKey(i)===k),cur=o.currency||'GBP';
          const last=prev[prev.length-1];
          if(x&&+x.price>0&&!(last&&last.price===+x.price&&last.currency===cur))prev.push({price:+x.price,currency:cur});
        });
        const now=prev[prev.length-1];
        if(now&&now.price===+it.price&&now.currency===(q.currency||'GBP'))prev.pop(); // the same price as now
        if(poolHidden[sqBaseOf(q)+'|'+k])return; // removed from the Product Pool by hand
        add('sale','sq',q,it,{party:client(q),prev,base:sqBaseOf(q)});
      });
    });
    purchaseQuotes.forEach(d=>(d.items||[]).filter(it=>!isCharge(it)) // charges (packing, freight…) are not products
      .forEach(it=>add('buy','pq',d,it,{party:d.supplierCompany||d.supplier||'',sqBase:d.sqBase||'',sqKey:it.sqKey||''})));
    return out;
  })();
  const newestFirst=(a,b)=>(b.date||'').localeCompare(a.date||'')||(BUY_RANK[b.kind]||0)-(BUY_RANK[a.kind]||0)
    ||(b.number||'').localeCompare(a.number||'');

  // ── PRODUCT POOL ──
  // Price memory for later quotations: one row per product. A product gathers the quotation lines (each line once, from
  // the latest revision that went to the customer) whose codes or descriptions match, chained: A and B share a code, B
  // and C a description, so all three are one product. Its records are the price records of those lines' products plus
  // the received quote lines matched to them by hand; the list shows the newest sale and purchase price. Prices entered
  // by hand are kept per quotation line (ops_pp, keyed like the line so they survive revisions, dated when entered); a
  // new one goes on the product's newest line. Approximate costs are preliminary work and never a price source.
  const poolKey=(base,it)=>base+'|'+sqItemKey(it);
  const manualPP=v=>{
    if(v==null||v==='')return null;
    if(typeof v==='object')return +v.price>0?{price:+v.price,currency:v.currency||'GBP',date:v.date||''}:null;
    return +v>0?{price:+v,currency:'GBP',date:''}:null; // prices saved before currencies were added were shown in £
  };
  const{active:poolItems,trash:poolTrash}=(()=>{
    const groups={};
    salesQuotes.forEach(q=>{const b=sqBaseOf(q);(groups[b]=groups[b]||[]).push(q);});
    const rows=Object.entries(groups).filter(([,revs])=>revs.some(q=>q.status!=='draft')).flatMap(([base,revs])=>{
      // the latest revision that went to the customer; a draft revision in progress does not change the pool yet
      const q=revs.filter(x=>x.status!=='draft').reduce((a,x)=>(x.rev||0)>(a.rev||0)?x:a);
      if(isServiceQ(q))return[]; // a service quotation stays out of the Product Pool
      return(q.items||[]).filter(it=>it.desc).map(it=>{
        const id=poolKey(base,it);
        const manual=manualPP(purchasePrices[id]);
        return{id,base,key:sqItemKey(it),projectId:q.project||'',code:it.item||'',name:it.desc||'',brand:it.brand||'',model:it.model||'',
          codeKey:prodKey(it.item),nameKey:prodKey(it.desc),unit:it.unit||'',currency:q.currency||'GBP',
          manual,quoteNum:q.number,date:q.date,customer:(q.client&&(q.client.company||q.client.contact))||''};
      });
    });
    // Prices entered by hand are purchase records too; one without a date takes its quotation's date
    const manuals=rows.filter(r=>r.manual).map(r=>({side:'buy',kind:'manual',date:r.manual.date||r.date||'',number:'',qty:'',unit:r.unit,
      price:r.manual.price,currency:r.manual.currency,code:r.code,name:r.name,codeKey:r.codeKey,nameKey:r.nameKey,party:'',poolId:r.id}));
    const byCode={},byName={};
    [...priceRecords,...manuals].forEach(r=>{if(r.codeKey)(byCode[r.codeKey]=byCode[r.codeKey]||[]).push(r);if(r.nameKey)(byName[r.nameKey]=byName[r.nameKey]||[]).push(r);});
    const sameRecords=r=>[...(r.codeKey&&byCode[r.codeKey]||[]),...(r.nameKey&&byName[r.nameKey]||[])];
    // Supplier lines matched by hand to a quotation line belong to its product. Several lines of one document matched
    // to the same customer line are the parts of a set (A = X + Y + Z) and give one record: what the parts cost per
    // unit of the customer line
    const byMatch={},parts={};
    priceRecords.forEach(x=>{if(x.side==='buy'&&x.sqBase&&x.sqKey)(parts[x.docId+'|'+x.sqBase+'|'+x.sqKey]=parts[x.docId+'|'+x.sqBase+'|'+x.sqKey]||[]).push(x);});
    Object.values(parts).forEach(ls=>{
      let r=ls[0];
      if(ls.length>1){
        const q=latestSQ(r.sqBase),line=q&&(q.items||[]).find(i=>sqItemKey(i)===r.sqKey);
        const cost=ls.reduce((s,x)=>s+(+x.qty||0)*x.price,0),per=+(line&&line.qty)||1;
        r={...r,qty:line?line.qty:'1',unit:line?line.unit||'':'',price:cost/per,code:line?line.item||'':'',name:line?line.desc||r.name:r.name,codeKey:'',nameKey:'',set:ls.length};
      }
      (byMatch[r.sqBase+'|'+r.sqKey]=byMatch[r.sqBase+'|'+r.sqKey]||[]).push(r);
    });
    // Lines are joined into products through shared codes / descriptions. Lines removed from the pool by hand stay out
    // of it; those still in Deleted items are grouped the same way there
    const group=lines=>{
      const parent=lines.map((_,i)=>i);
      const find=i=>parent[i]===i?i:(parent[i]=find(parent[i]));
      const first={};
      lines.forEach((r,i)=>[r.codeKey&&'c'+r.codeKey,r.nameKey&&'n'+r.nameKey].filter(Boolean).forEach(k=>{
        if(k in first)parent[find(i)]=find(first[k]);else first[k]=i;
      }));
      const products={};
      lines.forEach((r,i)=>{const g=find(i);(products[g]=products[g]||[]).push(r);});
      return Object.values(products).map(ls=>{
        ls.sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.quoteNum||'').localeCompare(a.quoteNum||''));
        const head=ls[0];
        const records=[...new Set(ls.flatMap(l=>[...sameRecords(l),...(byMatch[l.id]||[])]))].sort(newestFirst);
        const sale=records.find(x=>x.side==='sale'),buy=records.find(x=>x.side==='buy');
        const pick=f=>(ls.find(l=>l[f])||{})[f]||'';
        return{id:head.id,lineIds:ls.map(l=>l.id),keys:new Set(ls.flatMap(l=>[l.codeKey&&'c'+l.codeKey,l.nameKey&&'n'+l.nameKey]).filter(Boolean)),code:pick('code'),name:head.name,brand:pick('brand'),model:pick('model'),unit:pick('unit'),
          manual:head.manual,currency:head.currency,date:head.date,dates:ls.map(l=>l.date||''),quoteCount:new Set(ls.map(l=>l.base)).size,
          search:[head.name,...ls.flatMap(l=>[l.code,l.name,l.projectId,l.customer,l.quoteNum])].join('\n').toLowerCase(),records,
          salePrice:sale?sale.price:'',saleCurrency:sale?sale.currency:'',saleRef:sale?sale.number:'',saleDate:sale?sale.date:'',
          purchasePrice:buy?buy.price:'',purchaseCurrency:buy?buy.currency:'',purchaseSrc:buy?buy.kind:'',purchaseRef:buy?buy.number:'',purchaseDate:buy?buy.date:''};
      });
    };
    const trash=group(rows.filter(r=>typeof poolHidden[r.id]==='string'))
      .map(p=>({...p,deletedOn:p.lineIds.map(id=>poolHidden[id]).sort().pop()}));
    return{active:group(rows.filter(r=>!poolHidden[r.id])),trash};
  })();
  const poolSimilar=row=>{
    const own=new Set(row.records);
    return priceRecords.filter(x=>!own.has(x)&&similarProduct(row.name,x.name)).sort(newestFirst);
  };
  const poolExport=list=>[['Code','Description','Unit','Quotations','Last Sale Price','Sale Currency','Sale Quote','Sale Date',
    'Last Purchase Price','Purchase Currency','Purchase Price Source','Purchase Price Date'],
    ...list.map(p=>[p.code||'',p.name||'',p.unit||'',p.quoteCount,p.salePrice||'',p.saleCurrency||'',p.saleRef||'',p.saleDate||'',
      p.purchasePrice||'',p.purchaseCurrency||'',p.purchaseSrc?(PRICE_KIND[p.purchaseSrc]+' '+(p.purchaseRef||'')).trim():'',p.purchaseDate||''])];
  const sqMatchOptions=base=>{const q=latestSQ(base);return q?(q.items||[]).map((it,i)=>({key:sqItemKey(it),label:`#${i+1} ${sqLineText(it)}`})):[];};
  // "↳ Customer line (SQ0001.R01 #3)" under a supplier line in quick views
  const sqItemNote=doc=>it=>{
    const q=doc.sqBase&&it.sqKey&&latestSQ(doc.sqBase);
    const i=q?(q.items||[]).findIndex(x=>sqItemKey(x)===it.sqKey):-1;
    const parts=[i>=0?`↳ ${sqLineText(q.items[i])} (${q.number} #${i+1})`:null,
      it.srcSupplier?`${tr('Sub-supplier')}: ${it.srcSupplier}${it.srcDocNo?' · '+it.srcDocNo:''}${+it.srcPrice?' · '+(CURR[lineCur(doc,it)]||lineCur(doc,it))+fmt(+it.srcPrice):''}`:null].filter(Boolean);
    return parts.length?parts.join('   '):null;
  };
  // A converted document's lines remember the line they came from (srcId); older ones pair up by position
  const legacyPair=(parent,child)=>!(child.items||[]).some(x=>x.srcId);
  const parentLine=(parent,child,childItem)=>(parent.items||[]).find(x=>x.id===childItem.srcId)||(legacyPair(parent,child)?(parent.items||[])[(child.items||[]).indexOf(childItem)]:null)||null;
  const childLine=(parent,child,parentItem)=>(child.items||[]).find(x=>x.srcId&&x.srcId===parentItem.id)||(legacyPair(parent,child)?(child.items||[])[(parent.items||[]).indexOf(parentItem)]:null)||null;
  // A received quote, its PO and the PO's received invoice are one supply; a match (and, for a group company, the
  // source supplier details) changed on any of them is copied to the others. Works on the given lists and returns
  // them (unchanged arrays when nothing moved).
  const CHAIN_DOC_FIELDS=['sqBase','srcCurrency','fxRate','fxSource'];
  const CHAIN_LINE_FIELDS=['sqKey','srcSupplier','srcDocNo','srcDocDate','srcPrice','srcCurrency','fxRate','fxSource','kind','expCatId'];
  const pickFields=(o,fields)=>fields.reduce((r,f)=>({...r,[f]:o[f]||''}),{});
  const syncMatchChain=(kind,saved,{pq,po,ri})=>{
    const put=(arr,d)=>{const old=arr.find(x=>x.id===d.id);return old&&JSON.stringify(old)===JSON.stringify(d)?arr:arr.map(x=>x.id===d.id?d:x);};
    const down=(parent,child)=>({...child,...pickFields(parent,CHAIN_DOC_FIELDS),items:(child.items||[]).map(x=>{const p=parentLine(parent,child,x);return p?{...x,...pickFields(p,CHAIN_LINE_FIELDS)}:x;})});
    const up=(child,parent)=>({...parent,...pickFields(child,CHAIN_DOC_FIELDS),items:(parent.items||[]).map(x=>{const c=childLine(parent,child,x);return c?{...x,...pickFields(c,CHAIN_LINE_FIELDS)}:x;})});
    let o=kind==='po'?saved:null;
    if(kind==='pq'){const o0=po.find(x=>x.pqId===saved.id);if(o0){o=down(saved,o0);po=put(po,o);}}
    if(kind==='ri'){const o0=po.find(x=>x.id===saved.poId);if(o0){o=up(saved,o0);po=put(po,o);}}
    if(o&&kind!=='pq'&&o.pqId){const q0=pq.find(x=>x.id===o.pqId);if(q0)pq=put(pq,up(o,q0));}
    if(o&&kind!=='ri'){const r0=ri.find(x=>x.poId===o.id);if(r0)ri=put(ri,down(o,r0));}
    return{pq,po,ri};
  };
  const commitProc=next=>{
    if(next.pq!==purchaseQuotes)sPQ(next.pq);
    if(next.po!==purchaseOrders)sPO(next.po);
    if(next.ri!==receivedInvoices)sRI(next.ri);
  };
  const upsert=(arr,d)=>arr.some(x=>x.id===d.id)?arr.map(x=>x.id===d.id?d:x):[...arr,d];

  // ── GROUP COMPANY SUPPLY (e.g. Egefe buys in Turkey and invoices Green Med) ──
  // Documents of a supplier marked as group company also record, per line, the source supplier that sold the item to it
  // (name, invoice no/date, unit price in the source currency) and, on the PO, the shipment to the customer.
  const normName=v=>(v||'').trim().toLowerCase();
  const isGroupDoc=d=>!!d&&customers.some(c=>c.groupCompany&&(c.type==='supplier'||c.type==='both')&&((d.supplierId&&c.id===d.supplierId)||(!!normName(c.company)&&normName(c.company)===normName(d.supplierCompany))));
  // fxRate is how many source-currency units one document-currency unit buys. A line transferred from a sub-supplier
  // quote carries that quote's currency (it.srcCurrency) and the rate of its date (it.fxRate), so one document can hold
  // lines from quotes in different currencies; typed lines, and lines transferred before currency and rate were kept
  // per line, use the document's currency and rate
  const srcCur=d=>d.srcCurrency||'TRY';
  const lineCur=(d,it)=>(it&&it.srcCurrency)||srcCur(d);
  const lineFx=(d,it)=>+(it.fxRate||0)||+(d.fxRate||0);
  const srcInDocCur=(d,it)=>{const v=+(it.srcPrice||0);if(!v)return null;if(lineCur(d,it)===(d.currency||'GBP'))return v;const r=lineFx(d,it);return r>0?v/r:null;};
  // ── SOURCE QUOTES / SOURCE INVOICES ──
  // The group company collects quotes from its own suppliers (one record each, matched to the customer's lines), then
  // quotes Green Med by transferring the chosen lines into a received quote. A source line is "pending" until a group
  // quote uses it ("quoted", quotedIn) or uses another sub-supplier's offer for the same customer line ("unused", unusedBy).
  const mkSrcQuote=()=>({id:null,number:'',date:td(),supplierId:'',supplierCompany:'',currency:'TRY',project:'',projectNumber:'',sqBase:'',items:[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}],notes:''});
  const mkSrcInvoice=q=>({id:null,number:'',date:td(),supplierId:(q&&q.supplierId)||'',supplierCompany:(q&&q.supplierCompany)||'',currency:(q&&q.currency)||'TRY',
    project:(q&&q.project)||'',projectNumber:(q&&q.projectNumber)||'',sqBase:(q&&q.sqBase)||'',srcqId:(q&&q.id)||'',srcqNumber:(q&&q.number)||'',vatOn:!!(q&&q.vatOn),vatRate:(q&&q.vatRate)||'',discOn:!!(q&&q.discOn),discRate:(q&&q.discRate)||'',
    items:q?(q.items||[]).filter(i=>(i.desc||i.item)&&(i.status||'pending')!=='unused').map(i=>({id:uid(),srcId:i.id,item:i.item||'',desc:i.desc||'',qty:i.qty,unit:i.unit||'',price:i.price,vatRate:i.vatRate||'',discRate:i.discRate||'',brand:i.brand||'',...(i.kind?{kind:i.kind,kindAuto:!!i.kindAuto,expCatId:i.expCatId||''}:{}),sqKey:i.sqKey||'',...(i.sqSplit?{sqSplit:i.sqSplit}:{})})):[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}],notes:''});
  const srcLineState=it=>it.status||'pending';
  const srcQuoteState=q=>{const s=(q.items||[]).filter(i=>(i.desc||i.item)&&!isCharge(i)).map(srcLineState);
    if(!s.length||s.every(x=>x==='pending'))return'pending';if(s.every(x=>x==='unused'))return'unused';if(s.includes('pending'))return'partial';return'quoted';};
  // ── SUB-SUPPLIER INDIRECT COSTS ──
  // Freight, packing… the group company pays its suppliers and does not bill on (its small markup goes to its own
  // running costs) are still what the project costs: the project shows them as indirect costs, never the Expenses
  // list. They come from the sub-supplier quotes (a quote's charges count once it is (partly) quoted, are only expected
  // while it is still to be quoted, and an unused quote's are left out) and from the project expenses the group company
  // entered (paid, so counted at once).
  // Sub-supplier invoices are not used, so their menu is hidden (the screens stay, behind SHOW_SRC_INVOICES).
  const SHOW_SRC_INVOICES=false;
  const srcCharges=[...srcQuotes.flatMap(q=>{const st=srcQuoteState(q);
    return st==='unused'?[]:chargeRows([q],'sq',tr('Sub-supplier Quote'),'TRY').map(r=>({...r,srcInvId:undefined,srcqId:q.id,expected:st==='pending'}));}),
    ...projExpenses.map(e=>{const qt=[e.srcqNumber,e.srcqSupplier].filter(Boolean).join(' · ');return{id:'pe:'+e.id,peId:e.id,date:e.date||'',currency:e.currency||'TRY',
      amount:+(e.amount||0),description:e.description||'',categoryId:e.categoryId||'',category:e.categoryId?'':e.category||'',project:e.project||'',reference:e.reference||'',
      srcqId:e.srcqId||'',src:[tr('Project expense'),e.srcqId?qt:'',e.reference||''].filter(Boolean).join(' · '),expected:false};})];
  const SRC_STATE={pending:['To be quoted',''],partial:['Partly quoted',''],quoted:['Quoted','ok'],unused:['Not used','off']};
  const SrcBadge=({s})=><span className={'mt-state '+SRC_STATE[s][1]}>{tr(SRC_STATE[s][0])}</span>;
  // Invoice of a source line, if one was recorded
  const srcInvoiceOf=lineId=>lineId?srcInvoices.find(v=>(v.items||[]).some(i=>i.srcId===lineId)):null;
  // Re-marks the source lines after a group quote is saved (or deleted, removed=true)
  const syncSrcStatus=(doc,removed)=>{
    const lines=removed?[]:(doc.items||[]).filter(i=>i.srcq);
    const used=new Set(lines.map(i=>i.srcq.lineId));
    // Customer line → sub-supplier quotes used for it. Only offers of other quotes for a used customer line become
    // "Not used"; the other lines of a quote used for it, e.g. the remaining parts of a set, stay open
    const usedFor={};
    lines.forEach(i=>{if(i.sqKey)(usedFor[i.sqKey]=usedFor[i.sqKey]||new Set()).add(i.srcq.qid);});
    const ref={id:doc.id,number:doc.number||''};
    let changed=false;
    const next=srcQuotes.map(q=>{
      let qChanged=false;
      const items=(q.items||[]).map(it=>{
        let n=it;
        if((it.quotedIn&&it.quotedIn.id===doc.id)||(it.unusedBy&&it.unusedBy.id===doc.id))n={...it,status:'pending',quotedIn:null,unusedBy:null};
        if(used.has(it.id))n={...n,status:'quoted',quotedIn:ref,unusedBy:null};
        // (a line split across several customer lines only when every one of them was covered by another quote)
        else if(!removed&&srcLineState(n)==='pending'&&q.sqBase&&q.sqBase===doc.sqBase&&lineKeys(n).length&&lineKeys(n).every(k=>usedFor[k]&&!usedFor[k].has(q.id)))n={...n,status:'unused',unusedBy:ref};
        if(JSON.stringify(n)!==JSON.stringify(it))qChanged=true;
        return n;
      });
      if(!qChanged)return q;
      changed=true;return{...q,items};
    });
    if(changed)sSRQ(next);
  };
  const handleSaveSrcQ=q=>{const saved={...q,id:q.id||uid()};sSRQ(upsert(srcQuotes,saved));showToast(tr('Saved ✓'));go('source_quotes');};
  const handleSaveSrcI=v=>{const saved={...v,id:v.id||uid()};sSRI(upsert(srcInvoices,saved));showToast(tr('Saved ✓'));go('source_invoices');};

  // ── APPROXIMATE COSTS (YM0001) ──
  // Price research before a sales quotation: each line has a purchase price and where it was found (free text),
  // then three rates in % chosen per line: freight, customs and margin. Each is a share of the purchase price and they
  // are added up (freight and customs are estimates passed on to the customer, the margin is earned on the goods):
  // offer = cost × (1 + freight% + customs% + margin%). The offer unit price is rounded to 2 decimals,
  // the price that goes on the sales quotation, so both documents show the same totals.
  // "Transfer" writes the lines into a draft sales quotation (ce/sq links both ways); transferring again rewrites
  // that draft. Once the quotation is no longer a draft (sent, approved, revised) the approximate cost is read-only.
  const CE_RATES=[['frt','Freight %'],['cus','Customs %'],['mar','Margin %']];
  const ceNum=v=>{const n=parseFloat(v);return isFinite(n)?n:0;};
  const ceBlank=v=>String(v??'').trim()==='';
  const ceCalc=it=>{
    const q=ceNum(it.qty),c=ceNum(it.cost);
    const fr=ceNum(it.frt)/100,cu=ceNum(it.cus)/100,ma=ceNum(it.mar)/100;
    const f=c*(1+fr),g=c*(1+fr+cu); // unit price with freight, then with freight and customs
    const o=Math.round(c*(1+fr+cu+ma)*100)/100;
    return{q,c,f,g,o,tc:c*q,tf:f*q,tg:g*q,to:o*q};
  };
  const ceTotals=items=>(items||[]).reduce((s,it)=>{const x=ceCalc(it);return{c:s.c+x.tc,f:s.f+x.tf,g:s.g+x.tg,o:s.o+x.to};},{c:0,f:0,g:0,o:0});
  // A named line without a purchase price or with a rate left empty (0 is a rate; empty means "not decided yet")
  const ceIncomplete=it=>ceBlank(it.cost)||CE_RATES.some(([k])=>ceBlank(it[k]));
  const ceLine=(rates={})=>({id:uid(),category:'',desc:'',brand:'',model:'',unit:'',qty:'1',cost:'',frt:rates.frt||'',cus:rates.cus||'',mar:rates.mar||'',source:''});
  const mkCostEst=()=>({id:null,number:docNum('ce'),date:td(),currency:'GBP',project:'',projectNumber:'',clientId:'',
    client:{company:'',contact:'',email:'',phone:'',address:''},rates:{frt:'',cus:'',mar:''},items:[ceLine()],notes:'',sq:null});
  const ceQuote=d=>d&&d.sq?salesQuotes.find(q=>q.id===d.sq.id)||null:null;
  // draft: not transferred (or its quotation was deleted) · transferred: quotation still a draft · locked: quotation sent on
  const ceState=d=>{const q=ceQuote(d);return!q?'draft':q.status==='draft'?'transferred':'locked';};
  const CE_STATE={draft:['Draft','b-draft'],transferred:['Transferred to quotation','b-sent'],locked:['Locked','b-locked']};
  const CeBadge=({s})=><span className={'bdg '+CE_STATE[s][1]}>{tr(CE_STATE[s][0])}</span>;
  const ceFinal=d=>{
    const items=(d.items||[]).filter(i=>(i.desc||'').trim()||!ceBlank(i.cost)).map(i=>({...i,desc:(i.desc||'').trim()}));
    const fresh=!d.id;
    const number=fresh&&isAutoNum('ce',d.number)?docNum('ce'):(d.number||'').trim();
    return{...d,id:d.id||uid(),number,items};
  };
  const handleSaveCE=d=>{const saved=ceFinal(d);sCE(upsert(costEsts,saved));showToast(tr('Saved ✓'));go('cost_estimates');};
  const handleDeleteCE=d=>{if(d.id)sCE(costEsts.filter(x=>x.id!==d.id));showToast(tr('Deleted'));go('cost_estimates');};
  const handleTransferCE=d=>{
    const ce=ceFinal(d);
    const old=ceQuote(ce);
    if(old&&old.status!=='draft'){showToast(tr('The quotation was already sent — it can no longer be changed from here'));return;}
    const prev=old?old.items||[]:[];
    // Lines keep their quotation line (id, key, item code) across transfers, so matches made on the quotation survive
    const items=ce.items.filter(i=>i.desc).map(l=>{
      const p=prev.find(i=>i.ceLine===l.id);
      return{...(p||{}),id:(p&&p.id)||uid(),item:(p&&p.item)||'',desc:l.desc,brand:l.brand||'',model:l.model||'',category:l.category||'',
        qty:String(l.qty||'1'),unit:l.unit||'',price:ceCalc(l).o.toFixed(2),invoicedQty:(p&&p.invoicedQty)||0,ceLine:l.id};
    });
    const hasClient=Object.values(ce.client||{}).some(v=>(v||'').trim());
    const link={id:ce.id,number:ce.number};
    const base={currency:ce.currency,project:ce.project,projectNumber:ce.projectNumber,items,ce:link};
    let q;
    if(old){
      q=addrCaseDoc({...old,...base,client:hasClient?{...old.client,...ce.client}:old.client});
      sSQ(salesQuotes.map(x=>x.id===q.id?q:x));
    }else{
      const blank=mkSalesQuote(null,0);
      q=addrCaseDoc(assignQuoteNumber({...blank,...base,client:{...blank.client,...ce.client}}));
      q={...q,id:uid()};
      sSQ([...salesQuotes,q]);
    }
    sCE(upsert(costEsts,{...ce,sq:{id:q.id,number:q.number}}));
    showToast(old?tr('Quotation {0} updated',q.number):tr('Quotation {0} created as a draft',q.number));
    setCur(q);go('sales_quote_form');
  };
  const SHIP_FIELDS=[['date','Ship Date','date'],['incoterm','Incoterm'],['carrier','Carrier'],['awb','AWB / BL No'],['gcb','Customs Declaration (GÇB) No']];

  // ── PROCUREMENT LOGIC ──
  const mkPurchaseQuote=()=>({id:null,number:'',date:td(),supplier:'',supplierAddress:'',currency:'GBP',project:'',projectNumber:'',sqBase:'',linkedPO:null,items:[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}],notes:''});
  const mkPurchaseOrder=(pq)=>{
    const num=docNum('po');
    return{id:null,number:num,pqId:(pq&&pq.id)||null,pqNum:(pq&&pq.number)||'',date:td(),supplierCompany:(pq&&pq.supplierCompany)||'',supplierContact:(pq&&pq.supplierContact)||'',supplierEmail:(pq&&pq.supplierEmail)||'',supplierPhone:(pq&&pq.supplierPhone)||'',supplierAddress:(pq&&pq.supplierAddress)||'',currency:(pq&&pq.currency)||'GBP',project:(pq&&pq.project)||'',projectNumber:(pq&&pq.projectNumber)||'',sqBase:(pq&&pq.sqBase)||'',supplierId:(pq&&pq.supplierId)||'',srcCurrency:(pq&&pq.srcCurrency)||'',fxRate:(pq&&pq.fxRate)||'',discOn:!!(pq&&pq.discOn),discRate:(pq&&pq.discRate)||'',linkedRI:null,items:((pq&&pq.items)||[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}]).map(i=>({...i,id:uid(),srcId:pq?i.id:undefined})),notes:''};
  };
  const assignPONumber=(po)=>{
    return isAutoNum('po',po.number)?{...po,number:docNum('po')}:po;
  };
  const mkReceivedInvoice=(po)=>({id:null,number:'',poId:(po&&po.id)||null,poNum:(po&&po.number)||'',date:td(),terms:'Due on Receipt',supplierCompany:(po&&po.supplierCompany)||'',supplierContact:(po&&po.supplierContact)||'',supplierEmail:(po&&po.supplierEmail)||'',supplierPhone:(po&&po.supplierPhone)||'',supplierAddress:(po&&po.supplierAddress)||'',currency:(po&&po.currency)||'GBP',status:'unpaid',project:(po&&po.project)||'',projectNumber:(po&&po.projectNumber)||'',sqBase:(po&&po.sqBase)||'',supplierId:(po&&po.supplierId)||'',srcCurrency:(po&&po.srcCurrency)||'',fxRate:(po&&po.fxRate)||'',discOn:!!(po&&po.discOn),discRate:(po&&po.discRate)||'',items:((po&&po.items)||[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}]).map(i=>({...i,id:uid(),srcId:po?i.id:undefined})),notes:''});

  const handleSavePQ=pq0=>{
    const pq=addrCaseDoc(pq0);
    const saved={...pq,id:pq.id||uid()};
    commitProc(syncMatchChain('pq',saved,{pq:upsert(purchaseQuotes,saved),po:purchaseOrders,ri:receivedInvoices}));
    syncSrcStatus(saved);
    showToast(tr('Saved ✓'));go('purchase_quotes');
  };
  const handleConvertPQtoPO=(pq)=>{
    const po=mkPurchaseOrder(pq);
    const numbered=assignPONumber(po);
    const newPO={...numbered,id:uid()};
    sPO([...purchaseOrders,newPO]);
    sPQ(purchaseQuotes.map(x=>x.id===pq.id?{...x,linkedPO:{id:newPO.id,number:newPO.number}}:x));
    showToast(tr('Converted to PO'));go('purchase_orders');
  };
  const handleSavePO=po0=>{
    const po=addrCaseDoc(po0);
    const fresh=!po.id;
    const numbered=fresh?assignPONumber(po):po;
    const saved={...numbered,id:numbered.id||uid()};
    commitProc(syncMatchChain('po',saved,{pq:purchaseQuotes,po:upsert(purchaseOrders,saved),ri:receivedInvoices}));
    showToast(tr('Saved ✓'));go('purchase_orders');
  };
  const handleConvertPOtoRI=(po)=>{
    const ri=mkReceivedInvoice(po);
    setCur({...ri,_pendingPOId:po.id});
    go('received_invoice_form');
  };
  // Same supplier, same invoice number: almost always the same invoice entered twice
  const confirmNewSupplierInvoice=async ri=>!isDupSupplierInvoice(receivedInvoices,ri,ri.supplierCompany)
    ||askGlobalConfirm(tr('{0} already has an invoice numbered {1}. Save anyway?',ri.supplierCompany,(ri.number||'').trim()),{confirmLabel:tr('Save Anyway')});
  const handleSaveRIFromPO=async ri0=>{
    const ri=addrCaseDoc(ri0);
    if(!(await confirmNewSupplierInvoice(ri)))return;
    const saved={...ri,id:ri.id||uid()};
    const pendingPOId=ri._pendingPOId;
    const {_pendingPOId:_,...cleanRI}=saved;
    const po=pendingPOId?purchaseOrders.map(x=>x.id===pendingPOId?{...x,linkedRI:{id:cleanRI.id,number:cleanRI.number}}:x):purchaseOrders;
    commitProc(syncMatchChain('ri',cleanRI,{pq:purchaseQuotes,po,ri:upsert(receivedInvoices,cleanRI)}));
    showToast(tr('Saved ✓'));go('received_invoices');
  };
  const handleSaveRI=async ri0=>{
    const ri=addrCaseDoc(ri0);
    if(!(await confirmNewSupplierInvoice(ri)))return;
    const saved={...ri,id:ri.id||uid()};
    commitProc(syncMatchChain('ri',saved,{pq:purchaseQuotes,po:purchaseOrders,ri:upsert(receivedInvoices,saved)}));
    showToast(tr('Saved ✓'));go('received_invoices');
  };

  // ── PROJECT ──
  const mkProject=()=>({id:null,number:docNum('prj'),name:'',client:'',clientId:'',budget:'',currency:'GBP',startDate:td(),status:'active',desc:''});
  const handleSaveProj=p=>{
    const fresh=!p.id;
    // A new project takes the next free number when saved, unless one was typed by hand
    const numbered=fresh&&isAutoNum('prj',p.number)?{...p,number:docNum('prj')}:p;
    const saved={...numbered,id:numbered.id||uid()};
    sProj(fresh?[...projects,saved]:projects.map(x=>x.id===saved.id?saved:x));
    // Documents are filed under their project's name, so a rename carries over to everything filed under the old one
    const old=!fresh&&projects.find(x=>x.id===saved.id);
    if(old&&old.name&&old.name!==saved.name){
      const moved=list=>list.some(d=>d.project===old.name)?list.map(d=>d.project===old.name?{...d,project:saved.name,projectNumber:saved.number||d.projectNumber||''}:d):null;
      [[salesQuotes,sSQ],[salesInvoices,sSI],[purchaseQuotes,sPQ],[purchaseOrders,sPO],[receivedInvoices,sRI],[srcQuotes,sSRQ],[srcInvoices,sSRI],[projExpenses,sPExp],[costEsts,sCE],[expenses,sExp],[documents,sDocs]]
        .forEach(([list,set])=>{const next=moved(list);if(next)set(next);});
    }
    showToast(tr('Saved ✓'));go('projects');
  };

  // ── CASCADE DELETE HELPERS ──
  const deleteSQ=(id)=>{
    sSQ(reactivateAfterDelete(salesQuotes.filter(x=>x.id!==id)));
    sSI(salesInvoices.map(si=>si.quoteId===id?{...si,quoteId:null,quoteNum:''}:si));
  };
  // Source-quote lines used by deleted received quotes become available again (what syncSrcStatus(doc,true) does
  // for one quote, for several at once)
  const releaseSrcLines=ids=>{
    let changed=false;
    const next=srcQuotes.map(q=>{
      let qChanged=false;
      const items=(q.items||[]).map(it=>{
        if(!(it.quotedIn&&ids.has(it.quotedIn.id))&&!(it.unusedBy&&ids.has(it.unusedBy.id)))return it;
        qChanged=true;return{...it,status:'pending',quotedIn:null,unusedBy:null};
      });
      if(!qChanged)return q;
      changed=true;return{...q,items};
    });
    if(changed)sSRQ(next);
  };
  // Deletes received quotes / purchase orders / received invoices (a Set of ids, one or many) in one pass and
  // unlinks the documents that pointed at them — calling a single delete repeatedly would work on stale lists
  const deleteProc=(kind,ids)=>{
    if(kind==='pq'){
      sPQ(purchaseQuotes.filter(x=>!ids.has(x.id)));
      releaseSrcLines(ids);
      sPO(purchaseOrders.map(p=>ids.has(p.pqId)?{...p,pqId:null,pqNum:''}:p));
    }else if(kind==='po'){
      const pqIds=new Set(purchaseOrders.filter(p=>ids.has(p.id)&&p.pqId).map(p=>p.pqId));
      sPO(purchaseOrders.filter(x=>!ids.has(x.id)));
      sRI(receivedInvoices.map(r=>ids.has(r.poId)?{...r,poId:null,poNum:''}:r));
      if(pqIds.size)sPQ(purchaseQuotes.map(q=>pqIds.has(q.id)?{...q,linkedPO:null}:q));
    }else{
      const poIds=new Set(receivedInvoices.filter(r=>ids.has(r.id)&&r.poId).map(r=>r.poId));
      sRI(receivedInvoices.filter(x=>!ids.has(x.id)));
      if(poIds.size)sPO(purchaseOrders.map(p=>poIds.has(p.id)?{...p,linkedRI:null}:p));
    }
  };
  const deletePQ=id=>deleteProc('pq',new Set([id]));
  const deletePO=id=>deleteProc('po',new Set([id]));
  const deleteRI=id=>deleteProc('ri',new Set([id]));

  // ── EXPENSE ──
  const mkExpense=()=>({id:null,date:td(),categoryId:'',category:'',description:'',amount:'',currency:'GBP',reference:'',project:'',employee:'',notes:''});
  const saveExpense=e=>{const fresh=!e.id;const saved=fresh?{...e,id:uid()}:e;sExp(fresh?[...expenses,saved]:expenses.map(x=>x.id===saved.id?saved:x));};
  const handleSaveExp=e=>{saveExpense(e);showToast(tr('Saved ✓'));go('expenses');};
  const handleSaveExpAndNew=e=>{saveExpense(e);showToast(tr('Saved ✓ — ready for the next one'));};

  // ── CUSTOMER ──
  const handleSaveCust=c=>{const fresh=!c.id;const saved=fresh?{...c,id:uid()}:c;sCust(fresh?[...customers,saved]:customers.map(x=>x.id===saved.id?saved:x));showToast(tr('Saved ✓'));go('customers');};

  // ── VIEWS ──

  // Sales Quotes List
  function SalesQuotesList(){
    const[fs,setFs]=useState({q:'',s:'',k:'',dateFrom:'',dateTo:''});
    const{sort,onSort}=useSort();
    const[expandedGroups,setExpandedGroups]=useState(new Set());
    const[quickView,setQuickView]=useState(null);
    const[remTip,setRemTip]=useState(null);
    const hasFilter=fs.q||fs.s||fs.k||fs.dateFrom||fs.dateTo;
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    const toggleGroup=(base)=>{setExpandedGroups(prev=>{const next=new Set(prev);if(next.has(base))next.delete(base);else next.add(base);return next;});};
    const matchesFilter=(q)=>{
      const company=(q.client&&q.client.company)||'';
      const contact=(q.client&&q.client.contact)||'';
      if(fs.q&&![company,contact,q.number].some(x=>x.toLowerCase().includes(fs.q.toLowerCase())))return false;
      if(fs.s&&q.status!==fs.s)return false;
      if(fs.k&&(isServiceQ(q)?'service':'goods')!==fs.k)return false;
      if(fs.dateFrom&&q.date<fs.dateFrom)return false;
      if(fs.dateTo&&q.date>fs.dateTo)return false;
      return true;
    };
    const allGroups={};
    salesQuotes.forEach(q=>{if(!allGroups[q.base])allGroups[q.base]=[];allGroups[q.base].push(q);});
    const filteredGroups=Object.entries(allGroups)
      .filter(([,revs])=>!hasFilter||revs.some(matchesFilter))
      .map(([base,revs])=>{const sorted=[...revs].sort((a,b)=>b.rev-a.rev);return{base,revs:sorted,latest:sorted[0]};});
    const qCols={date:q=>q.date,no:q=>q.number,project:q=>q.project,customer:q=>q.client&&q.client.company,total:q=>docTotals(q).total,status:q=>q.status};
    const flatFiltered=sortRows(salesQuotes.filter(matchesFilter),sort,qCols);
    // Each revision group sorts by its latest revision
    const sortedGroups=sortRows(filteredGroups,sort,Object.fromEntries(Object.entries(qCols).map(([k,f])=>[k,g=>f(g.latest)])));
    const isExpanded=(base)=>hasFilter||expandedGroups.has(base);
    // Bulk actions work on each selected group's latest revision — the row the list shows
    const bulk=useBulkSelect(sortedGroups.map(g=>g.latest.id));
    const picked=sortedGroups.filter(g=>bulk.has(g.latest.id)).map(g=>g.latest);
    const pickedDrafts=picked.filter(q=>q.status==='draft');
    const[zipBusy,setZipBusy]=useState(false);
    const bulkMarkSent=()=>{
      const ids=new Set(pickedDrafts.map(q=>q.id));
      sSQ(salesQuotes.map(x=>ids.has(x.id)?{...x,status:'sent'}:x));
      const skipped=picked.length-ids.size;
      showToast(tr('{0} marked as sent',ids.size)+(skipped?' · '+tr('{0} skipped (not a draft)',skipped):''));
      bulk.clear();
    };
    const bulkDelete=()=>{
      const ids=new Set(pickedDrafts.map(q=>q.id));
      const kept=picked.length-ids.size;
      askGlobalConfirm(tr('Delete {0} draft quotations?',ids.size)+(kept?' '+tr('{0} selected quotations are not drafts and will be kept.',kept):''),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
        if(!ok)return;
        sSQ(reactivateAfterDelete(salesQuotes.filter(x=>!ids.has(x.id))));
        sSI(salesInvoices.map(si=>ids.has(si.quoteId)?{...si,quoteId:null,quoteNum:''}:si));
        showToast(tr('{0} deleted',ids.size));
        bulk.clear();
      });
    };
    const bulkPDF=async()=>{
      setZipBusy(true);
      const done=await downloadPDFZip(picked,co,'sales_quote',FULL_BANK,'sales-quotations',(i,n)=>showToast(tr('Preparing PDFs… {0}/{1}',i,n)));
      setZipBusy(false);
      if(done){showToast(tr('{0} PDFs downloaded',picked.length));bulk.clear();}
    };
    return(<div className="content">
      <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={tr("Search customer, quote no...")} active={[fs.s,fs.k,fs.dateFrom,fs.dateTo].filter(Boolean).length} onClear={()=>setFs(f=>({...f,s:'',k:'',dateFrom:'',dateTo:''}))}>
        <FilterField label={tr("Status")}><select value={fs.s} onChange={e=>setFs(f=>({...f,s:e.target.value}))}>
          <option value="">{tr("All Statuses")}</option>
          {['draft','sent','approved','locked','passive','closed'].map(s=><option key={s} value={s}>{(SM[s]&&SM[s].l)||s}</option>)}
        </select></FilterField>
        <FilterField label={tr("Type")}><select value={fs.k} onChange={e=>setFs(f=>({...f,k:e.target.value}))}>
          <option value="">{tr("All Types")}</option>
          <option value="goods">{tr("Goods")}</option>
          <option value="service">{tr("Service")}</option>
        </select></FilterField>
        <FilterField label={tr("From")}><input type="date" value={fs.dateFrom} onChange={e=>setFs(f=>({...f,dateFrom:e.target.value}))}/></FilterField>
        <FilterField label={tr("To")}><input type="date" value={fs.dateTo} onChange={e=>setFs(f=>({...f,dateTo:e.target.value}))}/></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <BulkBtn badge={pickedDrafts.length} disabled={!pickedDrafts.length} onClick={bulkMarkSent}>{tr("Mark as Sent")}</BulkBtn>
        <BulkBtn onClick={()=>exportExcel([['Date','Number','Company','Contact','Total','Status','Project'],...picked.map(q=>[q.date,q.number,(q.client&&q.client.company)||'',(q.client&&q.client.contact)||'',fmt(docTotals(q).total),q.status,q.project||''])],'sales-quotations')}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="dl" disabled={zipBusy} onClick={bulkPDF}>{zipBusy?tr('Preparing…'):tr('Download PDF')}</BulkBtn>
        <BulkBtn icon="trash" danger badge={pickedDrafts.length} disabled={!pickedDrafts.length} onClick={bulkDelete}>{tr("Delete drafts")}</BulkBtn>
      </BulkBar>
      {sortedGroups.length===0?<div className="tcard"><div className="empty"><Ico n="quote" size={38}/><div className="empty-t">{tr("No quotations yet")}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit" data-grow="4 5">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
            <SortTh k="no" sort={sort} onSort={onSort}>{tr("Quote No")}</SortTh>
            <SortTh k="project" sort={sort} onSort={onSort}>{tr("Project")}</SortTh>
            <SortTh k="customer" sort={sort} onSort={onSort}>{tr("Customer")}</SortTh>
            <SortTh k="total" sort={sort} onSort={onSort} className="tar">{tr("Total")}</SortTh>
            <th className="tac">{tr("Actions")}</th>
            <SortTh k="status" sort={sort} onSort={onSort} className="tac">{tr("Status")}</SortTh>
          </tr></thead>
          <tbody>{sortedGroups.slice((pg-1)*ps,pg*ps).map(({base,revs,latest})=>{
            const history=revs.slice(1);
            const hasHistory=history.length>0;
            const expanded=isExpanded(base);
            const remaining=getQuoteRemainingItems(latest);
            const remAmt=remaining.reduce((s,i)=>s+i.remainingAmt,0);
            return(<React.Fragment key={base}>
              <tr className={bulk.has(latest.id)?'is-sel':''} style={{fontStyle:latest.status==='passive'?'italic':'normal',cursor:'pointer'}} onClick={()=>setQuickView(latest)}>
                <SelTd bulk={bulk} id={latest.id}/>
                <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(latest.date)}</td>
                <td>
                  {/* The number never breaks; the lock and revision badges move under it when the column is narrow */}
                  <div style={{display:'flex',alignItems:'center',flexWrap:'wrap',gap:5}}>
                    {hasHistory
                      ?<button onClick={e=>{e.stopPropagation();toggleGroup(base);}} style={{background:'none',border:'none',cursor:'pointer',padding:'2px',color:'var(--g400)',display:'flex',alignItems:'center',flexShrink:0}}>
                          <svg style={{width:12,height:12,transition:'transform .15s',transform:expanded?'rotate(90deg)':'rotate(0deg)',stroke:'currentColor',fill:'none',strokeWidth:2}} viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
                        </button>
                      :<span style={{width:16,flexShrink:0}}/>
                    }
                    <span style={{fontFamily:'Inter',fontSize:11,whiteSpace:'nowrap'}}>{latest.number}</span>
                    {latest.locked&&<span className="locked-badge" title={tr("Locked")}><Ico n="lock" size={10}/></span>}
                    {hasHistory&&<span style={{fontSize:10,color:'var(--g400)',background:'var(--g100)',padding:'1px 6px',borderRadius:8,flexShrink:0,whiteSpace:'nowrap'}}>{tr("{0} rev", history.length)}</span>}
                  </div>
                </td>
                <td style={{color:'var(--g500)',fontSize:12}}>{latest.project||'—'}</td>
                <td>{(latest.client&&latest.client.company)?latest.client.company:'—'}</td>
                <td className="tar">
                  <div style={{display:'flex',alignItems:'center'}}>
                    <span style={{width:18,display:'inline-flex',flexShrink:0}}>
                      {latest.status==='approved'&&remaining.length>0&&
                        <span
                          onMouseEnter={e=>{const r=e.currentTarget.getBoundingClientRect();setRemTip({text:tr('Remaining to invoice: {0}',(CURR[latest.currency]||'£')+fmt(remAmt)),x:r.left+r.width/2,y:r.top});}}
                          onMouseLeave={()=>setRemTip(null)}
                          style={{display:'inline-flex',alignItems:'center',justifyContent:'center',width:15,height:15,borderRadius:'50%',background:'var(--amberl)',color:'var(--amber)',fontSize:10,fontWeight:700,fontStyle:'italic',cursor:'default'}}
                        >i</span>
                      }
                    </span>
                    <span style={{flex:1,textAlign:'right'}}>{CURR[latest.currency]||'£'}{fmt(docTotals(latest).total)}</span>
                  </div>
                </td>
                <td className="tac">
                  {latest.status==='draft'&&<ActBtn label={tr("Mark as Sent")} onClick={()=>handleMarkAsSent(latest)} due={tr('Draft — not sent yet')}/>}
                  {latest.status==='sent'&&<ActBtn label={tr("Approve")} onClick={()=>handleApproveQuote(latest)} due={isStale(latest)?tr('Waiting for a reply for over 14 days'):''}/>}
                  {latest.status==='approved'&&remaining.length>0&&<ActBtn label={tr("Create Invoice")} onClick={()=>{setCur(mkSalesInvoice(latest));go('sales_invoice_form');}} due={tr('Approved — not invoiced yet')}/>}
                </td>
                <td className="tac"><Badge s={latest.status}/></td>
              </tr>
              {expanded&&history.map(q=>(
                <tr key={q.id} style={{background:'var(--g50)',fontStyle:'italic',cursor:'pointer'}} onClick={()=>setQuickView(q)}>
                  <td></td>
                  <td style={{fontSize:12}}>{fmtD(q.date)}</td>
                  <td>
                    <div style={{display:'flex',alignItems:'center',gap:5,paddingLeft:22}}>
                      <span style={{color:'var(--g300)',fontSize:13,lineHeight:1}}>└</span>
                      <span style={{fontFamily:'Inter',fontSize:11,whiteSpace:'nowrap'}}>{q.number}</span>
                    </div>
                  </td>
                  <td style={{fontSize:12}}>{q.project||'—'}</td>
                  <td style={{fontSize:12}}>{(q.client&&q.client.company)||'—'}</td>
                  <td className="tar" style={{fontSize:12}}>{CURR[q.currency]||'£'}{fmt(docTotals(q).total)}</td>
                  <td></td>
                  <td className="tac"><Badge s={q.status}/></td>
                </tr>
              ))}
            </React.Fragment>);
          })}</tbody>
        </table><Pagination total={sortedGroups.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
      {quickView&&(()=>{
        const remaining=getQuoteRemainingItems(quickView);
        const extraActions=[];
        if(quickView.status==='sent')extraActions.push({label:tr('Approve'),onClick:()=>{handleApproveQuote(quickView);setQuickView(null);}});
        if(['sent','approved','locked'].includes(quickView.status))extraActions.push({label:tr('Revise'),onClick:()=>{setQuickView(null);handleNewRevision(quickView);}});
        if(quickView.status==='approved'&&remaining.length>0)extraActions.push({label:tr('Create Invoice'),onClick:()=>{setQuickView(null);setCur(mkSalesInvoice(quickView));go('sales_invoice_form');}});
        return(<DocQuickModal doc={quickView} co={co} docType="sales_quote" pdfOpts={FULL_BANK} onClose={()=>setQuickView(null)}
          onEdit={()=>editQuote(quickView)}
          onDelete={()=>askConfirm(tr('Delete this quotation?'),()=>{deleteSQ(quickView.id);showToast(tr('Deleted'));setQuickView(null);})}
          extraActions={extraActions}/>);
      })()}
      {remTip&&<div style={{position:'fixed',left:remTip.x,top:remTip.y-10,transform:'translateX(-50%) translateY(-100%)',background:'#1e293b',color:'#f1f5f9',padding:'8px 12px',borderRadius:9,maxWidth:280,width:'max-content',fontSize:12.5,lineHeight:1.5,zIndex:99999,pointerEvents:'none',boxShadow:'0 8px 24px rgba(0,0,0,.28)',wordBreak:'break-word'}}>{remTip.text}<div style={{position:'absolute',top:'100%',left:'50%',transform:'translateX(-50%)',border:'6px solid transparent',borderTopColor:'#1e293b'}}/></div>}
    </div>);
  }

  // Sales Quote Form
  function SalesQuoteForm({quote:init,onSave,onCancel}){
    const[q,setQ]=useState(init);
    const[items,setItems]=useState(init.items||[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:'',invoicedQty:0}]);
    // Columns that already hold data (e.g. lines transferred from an approximate cost) start visible
    const[columnSettings,setColumnSettings]=useState(()=>{const has=f=>(init.items||[]).some(i=>(i[f]||'').trim());return{brand:has('brand'),model:has('model'),category:has('category')};});
    const[priceWarnings,setPriceWarnings]=useState({});
    const[previewQuote,setPreviewQuote]=useState(null); // an earlier quotation opened from a price hint
    const[poolTip,setPoolTip]=useState(null);
    const[collapsed,setCollapsed]=useState({details:false,billTo:false,shipTo:false,items:false,notes:false});
    // Local toast (not the shared app-level one): the shared showToast lives in AppOperational,
    // so calling it here would re-render AppOperational and remount this form with a fresh
    // function identity — silently discarding the items/columnSettings just set below.
    const[importMsg,showImportMsg]=useToast();
    
    const toggleSection=(section)=>setCollapsed(prev=>({...prev,[section]:!prev[section]}));
    const set=(p,v)=>setQ(d=>{if(!p.includes('.'))return{...d,[p]:v};const[a,b]=p.split('.');return{...d,[a]:{...d[a],[b]:v}};});
    const fileRef=useRef();
    const savedQ={...q,items};
    const isLocked=q.locked&&!q._unlock;
    // A new quotation (not a revision or a transferred one) can take a hand-typed number: unlocking the
    // field marks it manualNo, locking it again brings back the automatic number
    const canTypeNo=!q.id&&!q.base;
    const typingNo=canTypeNo&&!!q.manualNo;
    // The type is fixed once any revision of the quotation has an invoice: they count by quantity or by amount
    const kindLocked=!!q.base&&salesInvoices.some(si=>{const x=salesQuotes.find(y=>y.id===si.quoteId);return!!x&&sqBaseOf(x)===q.base;});
    const toggleNoLock=()=>setQ(d=>d.manualNo?{...d,manualNo:false,number:docNum('sq')}:{...d,manualNo:true});
    const trySave=()=>{
      if(!typingNo){onSave(savedQ);return;}
      const n=(q.number||'').trim();
      if(!n){uiAlert(tr('Enter the quote number'));return;}
      if(/\.R\d+$/i.test(n)){uiAlert(tr('A quote number cannot end in .R and a number — revisions add that themselves.'));return;}
      const N=n.toUpperCase();
      if(salesQuotes.some(x=>(x.number||'').toUpperCase()===N||(x.base||'').toUpperCase()===N)){uiAlert(tr('Quote number {0} is already used by another quotation.',n));return;}
      onSave({...savedQ,number:n});
    };
    const _initStr=useRef(JSON.stringify({...init,items:init.items||[]}));
    const _isDirty=()=>JSON.stringify({...q,items})!==_initStr.current;
    const _handleCancel=()=>{if(!isLocked&&_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=()=>!isLocked&&_isDirty();
    
    // Earlier sent quotations of the same product (a pool product sharing the code or description, or a line that does; see
    // PRODUCT IDENTITY), oldest first, then those of similar products; this quotation and its other revisions are left out
    const findPoolMatches=line=>{
      const ck=prodKey(line.item),nk=prodKey(line.desc);
      if(!ck&&!nk)return[];
      const own=r=>r.docId===q.id||(!!q.base&&r.base===q.base);
      const sales=priceRecords.filter(r=>r.side==='sale'&&!own(r));
      const products=poolItems.filter(p=>(ck&&p.keys.has('c'+ck))||(nk&&p.keys.has('n'+nk)));
      const same=sales.filter(r=>(ck&&r.codeKey===ck)||(nk&&r.nameKey===nk)||products.some(p=>p.records.includes(r)));
      const similar=line.desc?sales.filter(r=>!same.includes(r)&&similarProduct(line.desc,r.name)):[];
      const oldest=l=>[...l].sort(newestFirst).reverse();
      const view=sim=>r=>({price:r.price,currency:r.currency,quoteNum:r.number,docId:r.docId,date:r.date,party:r.party,prev:r.prev,matchedName:r.name,similar:sim});
      return[...oldest(same).map(view(false)),...oldest(similar).map(view(true))];
    };
    const checkPriceHistory=(itemId,line)=>{
      const matches=isServiceQ(q)?[]:findPoolMatches(line); // services have no price history
      if(matches.length>0)setPriceWarnings(prev=>({...prev,[itemId]:matches}));
      else setPriceWarnings(prev=>{const n={...prev};delete n[itemId];return n;});
    };
    
    // Excel/CSV Import Handler
    const handleFileImport=(e)=>{
      const file=e.target.files[0];
      if(!file)return;
      const isCSV=file.name.toLowerCase().endsWith('.csv');

      const reader=new FileReader();
      reader.onload=(evt)=>{
        try{
          const wb=XLSX.read(evt.target.result,{type:isCSV?'string':'binary'});
          const ws=wb.Sheets[wb.SheetNames[0]];
          const rows=XLSX.utils.sheet_to_json(ws,{header:1,defval:''});

          if(!rows||rows.length===0){
            uiAlert(tr('No data found in file'));
            return;
          }

          // Map columns by header name (order-independent) instead of fixed position,
          // so the sheet can freely include/omit Brand, Model, Category, Total, etc.
          const headerMap=rows[0].map(h=>IMPORT_HEADER_ALIASES(h));
          if(!headerMap.includes('desc')){
            uiAlert(tr('Could not find a "Description" column in the first row. Use "Download Template" to get the expected headers.'));
            return;
          }

          const imported=[];
          let anyBrand=false,anyModel=false,anyCategory=false;
          for(let i=1;i<rows.length;i++){
            const row=rows[i];
            if(!row||row.every(c=>String(c||'').trim()===''))continue;
            const obj={};
            headerMap.forEach((key,idx)=>{if(key)obj[key]=String(row[idx]??'').trim();});
            if(!obj.item&&!obj.desc)continue;
            if(obj.brand)anyBrand=true;
            if(obj.model)anyModel=true;
            if(obj.category)anyCategory=true;
            imported.push({
              id:uid(),
              item:obj.item||'',
              desc:obj.desc||'',
              qty:obj.qty||'1',
              unit:obj.unit||'',
              price:obj.price||'0',
              brand:obj.brand||'',
              model:obj.model||'',
              category:obj.category||'',
              invoicedQty:0
            });
          }

          if(imported.length===0){
            uiAlert(tr('No valid items found'));
            return;
          }

          // Sheet may include Brand/Model/Category without the user having ticked those
          // column checkboxes yet — turn them on so the imported data is actually visible.
          // Never turns a column off; manual toggling still works normally afterwards.
          if(anyBrand||anyModel||anyCategory){
            setColumnSettings(cs=>({brand:cs.brand||anyBrand,model:cs.model||anyModel,category:cs.category||anyCategory}));
          }

          const currentItems=items.filter(it=>it.item||it.desc||(it.price&&it.price!=='0'));
          setItems([...currentItems,...imported]);

          // Bulk Product Pool price-history check (the per-row onBlur check never fires on import)
          const newWarnings={};
          let matchCount=0;
          imported.forEach(it=>{
            const matches=findPoolMatches(it);
            if(matches.length>0){matchCount++;newWarnings[it.id]=matches;}
          });
          if(matchCount>0)setPriceWarnings(prev=>({...prev,...newWarnings}));

          showImportMsg(matchCount>0
            ?`✓ ${imported.length} items imported — ${matchCount} match previous pricing, check the highlighted rows`
            :`✓ ${imported.length} items imported`);

        }catch(err){
          console.error('Import error:', err);
          uiAlert(tr('Import error: ')+err.message);
        }
      };

      reader.onerror=(err)=>{
        console.error('File read error:', err);
        uiAlert(tr('Failed to read file'));
      };

      ensureXLSX().then(()=>{if(isCSV)reader.readAsText(file);else reader.readAsBinaryString(file);},libLoadFailed);

      e.target.value='';
    };
    const downloadImportTemplate=()=>{
      exportExcel([
        ['Item Code','Description','Brand','Model','Category','Qty','Unit','Unit Price','Total'],
        ['ITM-001','Example item description','Acme','X100','General',1,'pcs',0,0]
      ],'quote-import-template');
    };
    
    return(<div className="content"><div className="fw doc-fw">
      <FormHeader parent={'sales_quotes'} onBack={_handleCancel} title={<>{q.id?tr('Edit Quotation'):tr('New Quotation')} — <span style={{fontFamily:'Inter',fontWeight:700,color:'var(--gm-500)'}}>{q.number}</span>
          {q.rev>0&&<span className="rev-badge" style={{marginLeft:10}}>{tr("Revision {0}", q.rev)}</span>}</>}>
        <Btn v="bgh bsm" onClick={()=>{setCur({...savedQ});go('sales_quote_preview','sales_quote_form')}}><Ico n="eye"/>{tr("Preview")}</Btn>
        <Btn v="bgh bsm" onClick={()=>savePDF(savedQ,co,'sales_quote',FULL_BANK)}><Ico n="dl"/>{tr("PDF")}</Btn>
        <Btn v="bp bsm" onClick={trySave}>{tr("Save Quotation")}</Btn>
      </FormHeader>
      {q.ce&&costEsts.some(d=>d.id===q.ce.id)&&<div className="mt-banner">{q.status==='draft'
        ?tr("From approximate cost {0}. Transferring it again replaces the items of this draft.",q.ce.number)
        :tr("From approximate cost {0}.",q.ce.number)}</div>}
      <div className={`fc fc-collapsible ${collapsed.details?'fc-collapsed':''}`}>
        <div className="fc-header" onClick={()=>toggleSection('details')}>
          <div className="fct" style={{margin:0,padding:0,border:'none'}}>{tr("Quotation Details")}</div>
          <div className="fc-toggle"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></div>
        </div>
        <div className="fc-body">
        <div className="fg g4">
          <Fld label={tr("Quote No")}><div style={{display:'flex',gap:6}}>
            <input value={q.number||''} onChange={e=>set('number',e.target.value)} readOnly={!typingNo} className="fi" style={{fontFamily:'monospace',fontWeight:700,flex:1,minWidth:0}}/>
            {canTypeNo&&<Btn v="bgh bsm" onClick={toggleNoLock} title={q.manualNo?tr('Use the automatic number'):tr('Unlock to type a different number')} aria-label={q.manualNo?tr('Use the automatic number'):tr('Unlock to type a different number')} style={{padding:'0 9px',flexShrink:0}}><Ico n={q.manualNo?'unlock':'lock'} size={13}/></Btn>}
          </div></Fld>
          <Fld label={tr("Date")}><input type="date" value={q.date||''} onChange={e=>set('date',e.target.value)} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Valid Until")}><input type="date" value={q.validUntil||addD(30)} onChange={e=>set('validUntil',e.target.value)} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Currency")}><select value={q.currency||'GBP'} onChange={e=>set('currency',e.target.value)} className="fi" disabled={isLocked}>{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select></Fld>
        </div>
        <div className="fg g3" style={{marginTop:12}}>
          <Fld label={tr("Type")}><select value={isServiceQ(q)?'service':'goods'} onChange={e=>set('kind',e.target.value==='service'?'service':undefined)} className="fi" disabled={isLocked||kindLocked} title={kindLocked?tr('This quotation has invoices, so its type cannot change.'):tr('Service quotations stay out of the Product Pool and are invoiced by amount.')}>
            <option value="goods">{tr("Goods")}</option><option value="service">{tr("Service")}</option>
          </select></Fld>
          <Fld label={tr("Project")}><select value={q.project||''} onChange={e=>{const projName=e.target.value;const proj=projects.find(p=>p.name===projName);set('project',projName);if(proj)set('projectNumber',proj.number);else set('projectNumber','');}} className="fi" disabled={isLocked}><option value="">{tr("— None —")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.number?(p.number+' - '):''}{p.name}</option>)}</select></Fld>
          <BankSelect doc={q} banks={co.banks} onChange={v=>set('bankId',v)} disabled={isLocked} allowNone/>
        </div>
        </div>
      </div>
      <div className={`fc fc-collapsible ${collapsed.billTo?'fc-collapsed':''}`}>
        <div className="fc-header" onClick={()=>toggleSection('billTo')}>
          <div className="fct" style={{margin:0,padding:0,border:'none'}}>{tr("Bill To")}</div>
          <div className="fc-toggle"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></div>
        </div>
        <div className="fc-body">
        {(()=>{const custPick=customers.filter(c=>{const t=c.type||'customer';return t==='customer'||t==='both';});return custPick.length>0&&!isLocked&&<div style={{marginBottom:12}}>
          <select className="fi" style={{maxWidth:300}} onChange={e=>{const c=custPick.find(x=>x.id===e.target.value);if(c){set('client.company',c.company||'');set('client.contact',c.contact||'');set('client.email',c.email||'');set('client.address',c.address||'');set('client.phone',c.phone||'');}}}>
            <option value="">{tr("— Quick fill —")}</option>
            {custPick.map(c=><option key={c.id} value={c.id}>{c.company?`${c.company} (${c.contact||''})`:c.contact||''}</option>)}
          </select>
        </div>;})()}
        <div className="fg g2">
          <Fld label={tr("Company Name")}><input value={(q.client&&q.client.company)||''} onChange={e=>set('client.company',e.target.value)} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Contact Person")}><input value={(q.client&&q.client.contact)||''} onChange={e=>set('client.contact',e.target.value)} className="fi" disabled={isLocked}/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Email")}><input value={(q.client&&q.client.email)||''} onChange={e=>set('client.email',e.target.value)} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Phone")}><input value={(q.client&&q.client.phone)||''} onChange={e=>set('client.phone',e.target.value)} className="fi" disabled={isLocked}/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Address")}><textarea value={(q.client&&q.client.address)||''} onChange={e=>set('client.address',e.target.value)} rows={2} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Reference")}><input value={(q.client&&q.client.ref)||''} onChange={e=>set('client.ref',e.target.value)} className="fi" disabled={isLocked}/></Fld>
        </div>
        </div>
      </div>
      {!q.shipToEnabled&&!isLocked&&<div style={{marginTop:12,marginBottom:12}}>
        <button className="bbgh bsm" onClick={()=>set('shipToEnabled',true)} style={{fontSize:12}}><Ico n="plus"/>{tr("Add Ship To")}</button>
      </div>}
      {q.shipToEnabled&&<div className={`fc fc-collapsible ${collapsed.shipTo?'fc-collapsed':''}`}>
        <div className="fc-header" onClick={()=>toggleSection('shipTo')}>
          <div className="fct" style={{margin:0,padding:0,border:'none'}}>{tr("Ship To")}</div>
          <div className="fc-toggle"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></div>
        </div>
        <div className="fc-body">
        {customers.length>0&&!isLocked&&<div style={{marginBottom:12}}>
          <select className="fi" style={{maxWidth:300}} onChange={e=>{const c=customers.find(x=>x.id===e.target.value);if(c){set('shipTo.company',c.company||'');set('shipTo.contact',c.contact||'');set('shipTo.email',c.email||'');set('shipTo.address',c.address||'');set('shipTo.phone',c.phone||'');}}}>
            <option value="">{tr("— Quick fill —")}</option>
            {customers.map(c=><option key={c.id} value={c.id}>{c.company?`${c.company} (${c.contact||''})`:c.contact||''}</option>)}
          </select>
        </div>}
        <div className="fg g2">
          <Fld label={tr("Company Name")}><input value={(q.shipTo&&q.shipTo.company)||''} onChange={e=>set('shipTo.company',e.target.value)} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Contact Person")}><input value={(q.shipTo&&q.shipTo.contact)||''} onChange={e=>set('shipTo.contact',e.target.value)} className="fi" disabled={isLocked}/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Email")}><input value={(q.shipTo&&q.shipTo.email)||''} onChange={e=>set('shipTo.email',e.target.value)} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Phone")}><input value={(q.shipTo&&q.shipTo.phone)||''} onChange={e=>set('shipTo.phone',e.target.value)} className="fi" disabled={isLocked}/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Address")}><textarea value={(q.shipTo&&q.shipTo.address)||''} onChange={e=>set('shipTo.address',e.target.value)} rows={2} className="fi" disabled={isLocked}/></Fld>
          <Fld label={tr("Reference")}><input value={(q.shipTo&&q.shipTo.ref)||''} onChange={e=>set('shipTo.ref',e.target.value)} className="fi" disabled={isLocked}/></Fld>
        </div>
        {!isLocked&&<div style={{marginTop:12}}>
          <button className="bbgh bsm" onClick={()=>{set('shipToEnabled',false);set('shipTo.company','');set('shipTo.contact','');set('shipTo.email','');set('shipTo.phone','');set('shipTo.address','');set('shipTo.ref','');}} style={{fontSize:12,color:'var(--red)'}}><Ico n="x"/>{tr("Remove Ship To")}</button>
        </div>}
        </div>
      </div>}
      <div className={`fc fc-collapsible ${collapsed.items?'fc-collapsed':''}`}>
        <div className="fc-header" onClick={()=>toggleSection('items')}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',width:'100%'}}>
            <div className="fct" style={{margin:0,padding:0,border:'none'}}>{tr("Line Items")}</div>
            <div style={{display:'flex',alignItems:'center',gap:10}}>
              <div className="fc-toggle" onClick={(e)=>{e.stopPropagation();toggleSection('items');}}><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></div>
            </div>
          </div>
        </div>
        <div className="fc-body">
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:14,paddingBottom:10,borderBottom:'1px solid var(--g100)'}}>
          <div style={{fontSize:'9.5px',fontWeight:700,textTransform:'uppercase',letterSpacing:'1px',color:'var(--g400)',display:'flex',alignItems:'center',gap:7}}><div style={{width:3,height:12,background:'linear-gradient(180deg,var(--gm-400),var(--gm-500))',borderRadius:2}}/> {tr("Configure Items")}</div>
          <div style={{display:'flex',gap:8,alignItems:'center'}}>
            {!isLocked&&<div style={{display:'flex',gap:6,alignItems:'center',fontSize:11,color:'var(--g500)'}}>
              <span style={{fontWeight:600,marginRight:4}}>{tr("Columns:")}</span>
              <label style={{display:'flex',alignItems:'center',gap:4,cursor:'pointer',userSelect:'none'}}>
                <input type="checkbox" checked={columnSettings.brand} onChange={e=>setColumnSettings({...columnSettings,brand:e.target.checked})} style={{cursor:'pointer'}}/>
                <span>{tr("Brand")}</span>
              </label>
              <label style={{display:'flex',alignItems:'center',gap:4,cursor:'pointer',userSelect:'none'}}>
                <input type="checkbox" checked={columnSettings.model} onChange={e=>setColumnSettings({...columnSettings,model:e.target.checked})} style={{cursor:'pointer'}}/>
                <span>{tr("Model")}</span>
              </label>
              <label style={{display:'flex',alignItems:'center',gap:4,cursor:'pointer',userSelect:'none'}}>
                <input type="checkbox" checked={columnSettings.category} onChange={e=>setColumnSettings({...columnSettings,category:e.target.checked})} style={{cursor:'pointer'}}/>
                <span>{tr("Category")}</span>
              </label>
            </div>}
            {!isLocked&&<div style={{display:'flex',gap:6,alignItems:'center'}}>
              <Btn v="bgh bsm" onClick={downloadImportTemplate}><Ico n="dl"/>{tr("Download Template")}</Btn>
              <Btn v="bgh bsm" onClick={()=>fileRef.current&&fileRef.current.click()}><Ico n="upload"/>{tr("Import Excel/CSV")}</Btn>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{display:'none'}} onChange={handleFileImport}/>
            </div>}
          </div>
        </div>
        {importMsg&&<div className="toast">{importMsg}</div>}
        <div className="iw">
          <table className="ie" style={{tableLayout:'auto'}}>
            <thead><tr>
              <th style={{textAlign:'left',width:'12%'}}>{tr("Item")}</th>
              <th style={{textAlign:'left',width:columnSettings.brand||columnSettings.model||columnSettings.category?'20%':'28%'}}>{tr("Description")}</th>
              {columnSettings.brand&&<th style={{textAlign:'left',width:'10%'}}>{tr("Brand")}</th>}
              {columnSettings.model&&<th style={{textAlign:'left',width:'10%'}}>{tr("Model")}</th>}
              {columnSettings.category&&<th style={{textAlign:'left',width:'10%'}}>{tr("Category")}</th>}
              <th style={{textAlign:'right',width:'8%'}}>{tr("Qty")}</th>
              <th style={{textAlign:'left',width:'8%'}}>{tr("Unit")}</th>
              <th style={{textAlign:'right',width:'10%'}}>{tr("Unit Price")}</th>
              <th style={{textAlign:'right',width:'10%'}}>{tr("Total")}</th>
              {!isLocked&&<th style={{width:'4%'}}></th>}
            </tr></thead>
            <tbody onKeyDown={isLocked?undefined:onLineEnter(items,setItems,()=>({id:uid(),item:'',desc:'',qty:'1',unit:'',price:'',invoicedQty:0}))}>{items.map((it,idx)=>{
              const si=(id,f,v)=>setItems(items.map(i=>i.id===id?{...i,[f]:v}:i));
              const rmL=id=>setItems(items.filter(i=>i.id!==id));
              const applyPrice=(itemId,price)=>{si(itemId,'price',price);};
              // Duplicate check: ONLY by description
              const isDup=items.filter((x,i)=>i!==idx&&x.desc&&it.desc&&x.desc.toLowerCase().trim()===it.desc.toLowerCase().trim()).length>0;
              const warnings=priceWarnings[it.id]||[];
              const flagged=isDup||warnings.length>0;
              return(<React.Fragment key={it.id}>
                <tr className={flagged?'row-warn':''} data-line={it.id}>
                <td title={isDup?tr('Duplicate item (same description)'):(warnings.length>0?tr('Previously quoted — see price history below'):'')}><input value={it.item||''} onChange={e=>si(it.id,'item',e.target.value)} onBlur={e=>checkPriceHistory(it.id,{...it,item:e.target.value})} placeholder={tr("Item code...")} readOnly={isLocked} style={flagged?{color:'var(--amber)',fontWeight:600}:{}}/></td>
                <td><LineText value={it.desc||''} onChange={e=>si(it.id,'desc',e.target.value)} onBlur={e=>checkPriceHistory(it.id,{...it,desc:e.target.value})} placeholder={tr("Description...")} readOnly={isLocked} style={flagged?{color:'var(--amber)',fontWeight:600}:{}}/></td>
                {columnSettings.brand&&<td><input value={it.brand||''} onChange={e=>si(it.id,'brand',e.target.value)} placeholder={tr("Brand...")} readOnly={isLocked}/></td>}
                {columnSettings.model&&<td><input value={it.model||''} onChange={e=>si(it.id,'model',e.target.value)} placeholder={tr("Model...")} readOnly={isLocked}/></td>}
                {columnSettings.category&&<td><input value={it.category||''} onChange={e=>si(it.id,'category',e.target.value)} placeholder={tr("Category...")} readOnly={isLocked}/></td>}
                <td><input type="number" value={it.qty||''} onChange={e=>si(it.id,'qty',e.target.value)} min="0" step=".01" style={{textAlign:'right'}} readOnly={isLocked}/></td>
                <td><input value={it.unit||''} onChange={e=>si(it.id,'unit',e.target.value)} placeholder="pcs" readOnly={isLocked}/></td>
                <td><input type="number" value={it.price||''} onChange={e=>si(it.id,'price',e.target.value)} min="0" step=".01" placeholder="0.00" style={{textAlign:'right'}} readOnly={isLocked}/></td>
                <td className="lt">{CURR[q.currency]||'£'}{fmt(lt(it))}</td>
                {!isLocked&&<td style={{textAlign:'center'}}>{items.length>1&&<button className="dlb" onClick={()=>rmL(it.id)}>×</button>}</td>}
              </tr>
              {warnings.length>0&&<tr><td colSpan={columnSettings.brand||columnSettings.model||columnSettings.category?10:7} style={{padding:0,border:'none'}}><div className="pw">
                <div className="pw-h"><svg viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>{tr("This item was previously used:")}</div>
                {warnings.map((w,i)=>{const showName=prodKey(w.matchedName)!==prodKey(it.desc);return(<div key={i} className="pw-row">
                  <span className="pw-date">{fmtD(w.date)||'—'}</span>
                  <button type="button" className="ph-doc pw-no" onClick={()=>{const d=salesQuotes.find(x=>x.id===w.docId);if(d)setPreviewQuote(d);}}>{w.quoteNum||'—'}</button>
                  <span className="pw-party"><span className="pw-name">{w.party||'—'}</span>
                    {w.similar&&<span className="mt-tag">{tr("similar")}</span>}
                    {showName&&<span className="pw-info" onMouseEnter={e=>{const r=e.currentTarget.getBoundingClientRect();setPoolTip({text:w.matchedName,x:r.left+r.width/2,y:r.top});}} onMouseLeave={()=>setPoolTip(null)}>ⓘ</span>}
                  </span>
                  <span className="pw-price">{money(w.price,w.currency)}{w.prev&&w.prev.length>0&&<span className="pw-prev">{tr("previous: {0}",w.prev.map(x=>money(x.price,x.currency)).join(' · '))}</span>}</span>
                  {!isLocked&&<button type="button" className="pw-use" onClick={()=>applyPrice(it.id,w.price)}>{tr("Use {0}",money(w.price,w.currency))}</button>}
                </div>);})}
              </div></td></tr>}
              </React.Fragment>);
            })}</tbody>
          </table>
        </div>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
          {!isLocked?<Btn v="bgh bsm" onClick={()=>setItems([...items,{id:uid(),item:'',desc:'',qty:'1',unit:'',price:'',invoicedQty:0}])}><Ico n="plus"/>{tr("Add Line")}</Btn>:<div/>}
          {(()=>{const sym=CURR[q.currency]||'£',t=docTotals(savedQ);return t.disc>0
            ?<div className="totbox totbox-vat">
              <span className="totlbl">{tr("Sub Total")}</span><span className="totsub">{sym}{fmt(t.sub)}</span>
              <span className="totlbl">{discLabel(t)}</span><span className="totsub">−{sym}{fmt(t.disc)}</span>
              <span className="totlbl">{tr("Total")}</span><span className="totamt">{sym}{fmt(t.total)}</span>
            </div>
            :<div className="totbox"><span className="totlbl">{tr("Total")}</span><span className="totamt">{sym}{fmt(t.total)}</span></div>;})()}
        </div>
        {(!isLocked||q.discOn)&&<div className="vat-row">
          <label className="st-check"><input type="checkbox" checked={!!q.discOn} disabled={isLocked} onChange={e=>{const on=e.target.checked;setQ(d=>({...d,discOn:on,discType:d.discType||'pct'}));}}/><span>{tr("Apply discount")}</span></label>
          {q.discOn&&<div className="vat-rate">
            <span>{tr("Discount")}</span>
            <input value={(q.discType==='amt'?q.discAmt:q.discRate)||''} onChange={e=>set(q.discType==='amt'?'discAmt':'discRate',e.target.value.replace(/[^\d.,]/g,''))} className="fi" inputMode="decimal" placeholder="0" readOnly={isLocked} aria-label={tr("Discount")}/>
            <select value={q.discType||'pct'} onChange={e=>set('discType',e.target.value)} className="fi disc-type" disabled={isLocked} aria-label={tr("Discount type")}>
              <option value="pct">%</option>
              <option value="amt">{(CURR[q.currency]||'£')+' '+(q.currency||'GBP')}</option>
            </select>
          </div>}
        </div>}
        </div>
      </div>
      <div className={`fc fc-collapsible ${collapsed.notes?'fc-collapsed':''}`}>
        <div className="fc-header" onClick={()=>toggleSection('notes')}>
          <div className="fct" style={{margin:0,padding:0,border:'none'}}>{tr("Notes")}</div>
          <div className="fc-toggle"><svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></div>
        </div>
        <div className="fc-body">
        {/* Printed in English under TERMS AND CONDITIONS on the PDF, so the examples are English too */}
        <div className="fg g2" style={{marginBottom:12}}>
          <Fld label={tr("Payment Terms")}><MultiLineField value={q.paymentTerms||''} onChange={v=>set('paymentTerms',v)} placeholder="30% advance, 70% before shipment" disabled={isLocked} title={tr('Alt+Enter: new line')}/></Fld>
          <Fld label={tr("Delivery Time")}><input value={q.deliveryTime||''} onChange={e=>set('deliveryTime',e.target.value)} className="fi" placeholder="4-6 weeks after order confirmation" disabled={isLocked}/></Fld>
        </div>
        <Fld label={tr("Notes")}><textarea value={q.notes||''} onChange={e=>set('notes',e.target.value)} rows={2} className="fi" disabled={isLocked}/></Fld>
        <div style={{marginTop:12}}>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,cursor:'pointer',userSelect:'none'}}>
            <input 
              type="checkbox" 
              checked={q.signatureEnabled||false}
              onChange={e=>set('signatureEnabled',e.target.checked)}
              disabled={isLocked}
              style={{cursor:isLocked?'not-allowed':'pointer'}}
            />
            <span style={{color:isLocked?'var(--g400)':'var(--g700)'}}>{tr("Add Signature to PDF")}</span>
          </label>
        </div>
        </div>
      </div>
      {isLocked&&<div className="alert-red" style={{marginBottom:14}}><Ico n="lock" size={14}/> {tr("This quotation is locked. To make changes, click \"New Revision\" from the list.")}</div>}
      <div style={{position:'sticky',bottom:0,background:'var(--white)',borderTop:'2px solid var(--g200)',padding:'16px 0',marginTop:'20px',display:'flex',justifyContent:'flex-end',gap:10,zIndex:50,boxShadow:'0 -4px 12px rgba(0,0,0,.06)'}}>
        <Btn v="bgh bsm" onClick={onCancel}>{tr("Cancel")}</Btn>
        <Btn v="bp bsm" onClick={trySave} disabled={isLocked}>{tr("Save Quotation")}</Btn>
      </div>
      {previewQuote&&<DocQuickModal doc={previewQuote} co={co} docType="sales_quote" pdfOpts={FULL_BANK} onClose={()=>setPreviewQuote(null)}/>}
      {poolTip&&<div style={{position:'fixed',left:poolTip.x,top:poolTip.y-10,transform:'translateX(-50%) translateY(-100%)',background:'#1e293b',color:'#f1f5f9',padding:'10px 14px',borderRadius:9,maxWidth:420,width:'max-content',fontSize:13,lineHeight:1.6,zIndex:99999,pointerEvents:'none',boxShadow:'0 8px 24px rgba(0,0,0,.28)',wordBreak:'break-word'}}>≈ {poolTip.text}<div style={{position:'absolute',top:'100%',left:'50%',transform:'translateX(-50%)',border:'6px solid transparent',borderTopColor:'#1e293b'}}/></div>}
    </div></div>);
  }

  // Sales Invoice Form
  function SalesInvoiceForm({invoice:init,onSave,onCancel}){
    const[inv,setInv]=useState(init);
    const[items,setItems]=useState(init.items||[]);
    const set=(p,v)=>setInv(d=>{if(!p.includes('.'))return{...d,[p]:v};const[a,b]=p.split('.');return{...d,[a]:{...d[a],[b]:v}};});
    const sym=CURR[inv.currency]||'£';
    const savedInv={...inv,items};
    const _initStr=useRef(JSON.stringify({...init,items:init.items||[]}));
    const _isDirty=()=>JSON.stringify({...inv,items})!==_initStr.current;
    const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=_isDirty;

    // The quotation this invoice comes from, and what is still open on each of its lines leaving this invoice out
    const lq=inv.quoteId?salesQuotes.find(x=>x.id===inv.quoteId):null;
    const svc=isServiceQ(lq);
    const open={};
    if(lq)quoteRemaining(lq,salesInvoices.filter(x=>x.id!==inv.id),salesQuotes,true).forEach(l=>{open[sqItemKey(l)]=l;});
    const openOf=it=>{if(!lq)return null;const l=(lq.items||[]).find(x=>x.id===it.quoteItemId)||(lq.items||[]).find(x=>sqItemKey(x)===it.quoteItemKey);return l?open[sqItemKey(l)]:null;};
    const r2=n=>Math.round(n*100)/100;
    // A new invoice can take a hand-typed number, as a new quotation can (see SalesQuoteForm)
    const typingNo=!inv.id&&!!inv.manualNo;
    const toggleNoLock=()=>setInv(d=>d.manualNo?{...d,manualNo:false,number:docNum('si')}:{...d,manualNo:true});
    const trySave=()=>{
      let num=inv.number;
      if(typingNo){
        num=(inv.number||'').trim();
        if(!num){uiAlert(tr('Enter the invoice number'));return;}
        const N=num.toUpperCase();
        if(salesInvoices.some(x=>(x.number||'').toUpperCase()===N)){uiAlert(tr('Invoice number {0} is already used by another invoice.',num));return;}
      }
      const over=svc&&items.find(it=>{const o=openOf(it);return o&&lt(it)>o.remainingAmt+0.005;});
      if(over){uiAlert(tr('{0}: the amount is more than what is left to invoice on the quotation ({1}).',over.desc||over.item||'',sym+fmt(openOf(over).remainingAmt)));return;}
      onSave({...savedInv,number:num});
    };

    // Linking an invoice raised by hand to the quotation it belongs to: each of its lines is matched to a quotation line
    const[linking,setLinking]=useState(false);
    const[pickId,setPickId]=useState('');
    const[lineMap,setLineMap]=useState({});
    const usedLines=items.filter(it=>(it.item||'').trim()||(it.desc||'').trim()||+(it.price||0));
    const latestOf={};
    salesQuotes.forEach(x=>{const b=sqBaseOf(x);if(!latestOf[b]||(x.rev||0)>(latestOf[b].rev||0))latestOf[b]=x;});
    const coKey=s=>String(s||'').trim().toLowerCase();
    const sameCo=x=>coKey(x.client&&x.client.company)&&coKey(x.client&&x.client.company)===coKey(inv.client&&inv.client.company)?1:0;
    const cands=Object.values(latestOf).filter(x=>x.status==='approved'&&getQuoteRemainingItems(x).length)
      .sort((a,b)=>sameCo(b)-sameCo(a)||(b.date||'').localeCompare(a.date||''));
    const picked=cands.find(x=>x.id===pickId)||null;
    const pickQuote=id=>{
      setPickId(id);
      const Q=cands.find(x=>x.id===id);
      if(!Q){setLineMap({});return;}
      const ql=Q.items||[];
      // Lines with the same code or description pair up; a quotation with one line takes every invoice line
      setLineMap(Object.fromEntries(usedLines.map(it=>{
        const m=ql.find(l=>(prodKey(it.desc)&&prodKey(l.desc)===prodKey(it.desc))||(prodKey(it.item)&&prodKey(l.item)===prodKey(it.item)))||(ql.length===1?ql[0]:null);
        return[it.id,m?m.id:''];
      })));
    };
    const doLink=()=>{
      const Q=picked;if(!Q)return;
      if((Q.currency||'GBP')!==(inv.currency||'GBP')){uiAlert(tr('The quotation is in {0} and this invoice in {1}; they must be in the same currency.',Q.currency||'GBP',inv.currency||'GBP'));return;}
      if(usedLines.some(it=>!lineMap[it.id])){uiAlert(tr('Choose a quotation line for every invoice line.'));return;}
      setInv(d=>({...d,quoteId:Q.id,quoteNum:Q.number,project:d.project||Q.project||'',projectNumber:d.projectNumber||Q.projectNumber||''}));
      setItems(usedLines.map(it=>{const l=Q.items.find(x=>x.id===lineMap[it.id]);return{...it,quoteItemId:l.id,quoteItemKey:sqItemKey(l),maxQty:+(l.qty||0)};}));
      setLinking(false);setPickId('');setLineMap({});
    };
    const unlink=()=>{
      setInv(d=>({...d,quoteId:null,quoteNum:''}));
      setItems(items.map(({quoteItemId,quoteItemKey,maxQty,_pct,...it})=>it));
    };
    return(<div className="content"><div className="fw doc-fw">
      <FormHeader parent={'sales_invoices'} onBack={_handleCancel} title={<>{tr("{0} Sales Invoice —", inv.id?tr('Edit'):tr('New'))} <span style={{fontFamily:'Inter',fontWeight:600,color:'var(--gm-500)'}}>{inv.number}</span></>}>
        {!inv.quoteId&&!linking&&<Btn v="bgh bsm" onClick={()=>setLinking(true)}><Ico n="quote"/>{tr("Link to Quotation")}</Btn>}
        <Btn v="bgh bsm" onClick={()=>savePDF(savedInv,co,'invoice',FULL_BANK)}><Ico n="dl"/>{tr("PDF")}</Btn>
        <Btn v="bp bsm" onClick={trySave}>{tr("Save Invoice")}</Btn>
      </FormHeader>
      {inv.quoteNum&&<div style={{background:'var(--bluel)',border:'1px solid #bfdbfe',borderRadius:8,padding:'8px 14px',marginBottom:14,fontSize:12.5,color:'var(--blue)',display:'flex',alignItems:'center',gap:8}}><Ico n="quote"/>{tr("From Quotation:")} <strong>{inv.quoteNum}</strong>{svc&&<span>· {tr("Service — invoiced by amount")}</span>}
        <button className="bbgh bsm" onClick={unlink} style={{marginLeft:'auto',fontSize:12}} title={tr("The invoice stays; it no longer counts against the quotation")}>{tr("Unlink")}</button></div>}
      {linking&&<div className="fc"><div className="fct">{tr("Link to Quotation")}</div>
        {cands.length===0?<div style={{fontSize:13,color:'var(--g500)'}}>{tr("There is no approved quotation with something left to invoice. Approve the quotation first.")}</div>:<>
        <Fld label={tr("Quotation")}><select value={pickId} onChange={e=>pickQuote(e.target.value)} className="fi" style={{maxWidth:520}}>
          <option value="">{tr("— Choose —")}</option>
          {cands.map(x=><option key={x.id} value={x.id}>{x.number} · {(x.client&&x.client.company)||'—'} · {CURR[x.currency]||'£'}{fmt(docTotals(x).total)}{isServiceQ(x)?' · '+tr('Service'):''}</option>)}
        </select></Fld>
        {picked&&<div className="iw" style={{marginTop:12}}><table className="ie">
          <thead><tr><th>{tr("Invoice line")}</th><th style={{textAlign:'right'}}>{tr("Amount")}</th><th>{tr("Quotation line")}</th></tr></thead>
          <tbody>{usedLines.map(it=><tr key={it.id}>
            <td><input value={it.desc||it.item||''} readOnly/></td>
            <td className="lt">{sym}{fmt(lt(it))}</td>
            <td><select value={lineMap[it.id]||''} onChange={e=>setLineMap(m=>({...m,[it.id]:e.target.value}))} className="fi">
              <option value="">{tr("— Choose —")}</option>
              {quoteRemaining(picked).map(l=><option key={l.id} value={l.id}>{(l.desc||l.item||'').slice(0,70)} · {tr('left')} {isServiceQ(picked)?(CURR[picked.currency]||'£')+fmt(l.remainingAmt):l.remainingQty}</option>)}
            </select></td>
          </tr>)}</tbody>
        </table></div>}</>}
        <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:12}}>
          <Btn v="bgh bsm" onClick={()=>{setLinking(false);setPickId('');setLineMap({});}}>{tr("Cancel")}</Btn>
          {cands.length>0&&<Btn v="bp bsm" onClick={doLink} disabled={!picked}>{tr("Link")}</Btn>}
        </div>
      </div>}
      <div className="fc"><div className="fct">{tr("Invoice Details")}</div>
        <div className="fg g3">
          <Fld label={tr("Invoice No")}><div style={{display:'flex',gap:6}}>
            <input value={inv.number||''} onChange={e=>set('number',e.target.value)} readOnly={!typingNo} className="fi" style={{fontFamily:'monospace',fontWeight:700,flex:1,minWidth:0}}/>
            {!inv.id&&<Btn v="bgh bsm" onClick={toggleNoLock} title={inv.manualNo?tr('Use the automatic number'):tr('Unlock to type a different number')} aria-label={inv.manualNo?tr('Use the automatic number'):tr('Unlock to type a different number')} style={{padding:'0 9px',flexShrink:0}}><Ico n={inv.manualNo?'unlock':'lock'} size={13}/></Btn>}
          </div></Fld>
          <Fld label={tr("Invoice Date")}><input type="date" value={inv.date||''} onChange={e=>set('date',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Terms")}><select value={inv.terms||'Due on Receipt'} onChange={e=>set('terms',e.target.value)} className="fi">{ITRM.map(t=><option key={t} value={t}>{t}</option>)}</select></Fld>
        </div>
        <div className="fg g3" style={{marginTop:12}}>
          <Fld label={tr("Currency")}><select value={inv.currency||'GBP'} onChange={e=>set('currency',e.target.value)} className="fi">{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select></Fld>
          <Fld label={tr("Status")}><select value={inv.status||'draft'} onChange={e=>set('status',e.target.value)} className="fi"><option value="draft">{tr("Draft")}</option><option value="sent">{tr("Sent")}</option></select></Fld>
          <BankSelect doc={inv} banks={co.banks} onChange={v=>set('bankId',v)} allowNone/>
        </div>
      </div>
      <div className="fc"><div className="fct">{tr("Bill To")}</div>
        {(()=>{const custPick=customers.filter(c=>{const t=c.type||'customer';return t==='customer'||t==='both';});return custPick.length>0&&<div style={{marginBottom:12}}>
          <select className="fi" style={{maxWidth:300}} onChange={e=>{const c=custPick.find(x=>x.id===e.target.value);if(c){set('client.company',c.company||'');set('client.contact',c.contact||'');set('client.email',c.email||'');set('client.address',c.address||'');set('client.phone',c.phone||'');}}}>
            <option value="">{tr("— Quick fill —")}</option>
            {custPick.map(c=><option key={c.id} value={c.id}>{c.company?`${c.company} (${c.contact||''})`:c.contact||''}</option>)}
          </select>
        </div>;})()}
        <div className="fg g2">
          <Fld label={tr("Company Name")}><input value={(inv.client&&inv.client.company)||''} onChange={e=>set('client.company',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Contact Person")}><input value={(inv.client&&inv.client.contact)||''} onChange={e=>set('client.contact',e.target.value)} className="fi"/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Email")}><input value={(inv.client&&inv.client.email)||''} onChange={e=>set('client.email',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Phone")}><input value={(inv.client&&inv.client.phone)||''} onChange={e=>set('client.phone',e.target.value)} className="fi"/></Fld>
        </div>
        <div style={{marginTop:12}}><Fld label={tr("Address")}><textarea value={(inv.client&&inv.client.address)||''} onChange={e=>set('client.address',e.target.value)} rows={2} className="fi"/></Fld></div>
      </div>
      {!inv.shipToEnabled&&<div style={{marginTop:12,marginBottom:12}}>
        <button className="bbgh bsm" onClick={()=>set('shipToEnabled',true)} style={{fontSize:12}}><Ico n="plus"/>{tr("Add Ship To")}</button>
      </div>}
      {inv.shipToEnabled&&<div className="fc"><div className="fct">{tr("Ship To")}</div>
        {customers.length>0&&<div style={{marginBottom:12}}>
          <select className="fi" style={{maxWidth:300}} onChange={e=>{const c=customers.find(x=>x.id===e.target.value);if(c){set('shipTo.company',c.company||'');set('shipTo.contact',c.contact||'');set('shipTo.email',c.email||'');set('shipTo.address',c.address||'');set('shipTo.phone',c.phone||'');}}}>
            <option value="">{tr("— Quick fill —")}</option>
            {customers.map(c=><option key={c.id} value={c.id}>{c.company?`${c.company} (${c.contact||''})`:c.contact||''}</option>)}
          </select>
        </div>}
        <div className="fg g2">
          <Fld label={tr("Company Name")}><input value={(inv.shipTo&&inv.shipTo.company)||''} onChange={e=>set('shipTo.company',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Contact Person")}><input value={(inv.shipTo&&inv.shipTo.contact)||''} onChange={e=>set('shipTo.contact',e.target.value)} className="fi"/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Email")}><input value={(inv.shipTo&&inv.shipTo.email)||''} onChange={e=>set('shipTo.email',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Phone")}><input value={(inv.shipTo&&inv.shipTo.phone)||''} onChange={e=>set('shipTo.phone',e.target.value)} className="fi"/></Fld>
        </div>
        <div style={{marginTop:12}}><Fld label={tr("Address")}><textarea value={(inv.shipTo&&inv.shipTo.address)||''} onChange={e=>set('shipTo.address',e.target.value)} rows={2} className="fi"/></Fld></div>
        <div style={{marginTop:12}}>
          <button className="bbgh bsm" onClick={()=>{set('shipToEnabled',false);set('shipTo.company','');set('shipTo.contact','');set('shipTo.email','');set('shipTo.phone','');set('shipTo.address','');}} style={{fontSize:12,color:'var(--red)'}}><Ico n="x"/>{tr("Remove Ship To")}</button>
        </div>
      </div>}
      {/* Invoices raised directly (no quotation) get the free line editor; quote invoices only adjust qty/price */}
      {!inv.quoteId?<div className="fc"><div className="fct">{tr("Line Items")}</div>
        <ItemsEditor items={items} setItems={setItems} currency={inv.currency||'GBP'} multi/>
      </div>:
      <div className="fc"><div className="fct">{tr("Line Items (from Quotation)")}</div>
        {svc?<div className="iw"><table className="ie">
          {/* A service line is invoiced as an amount: typed directly or as a percentage of the quotation line */}
          <thead><tr><th>{tr("Description")}</th><th style={{textAlign:'right'}}>{tr("Quotation Amount")}</th><th style={{textAlign:'right'}}>{tr("Left to Invoice")}</th><th style={{textAlign:'right',width:90}}>%</th><th style={{textAlign:'right',width:150}}>{tr("Invoice Amount")}</th></tr></thead>
          <tbody>{items.map(it=>{
            const o=openOf(it);
            const full=o?lt(o):0,left=o?o.remainingAmt:0,amt=lt(it);
            const pct=it._pct!=null?it._pct:(full?String(r2(amt/full*100)):'');
            const setAmt=v=>setItems(items.map(x=>x.id===it.id?{...x,qty:'1',price:v,_pct:undefined}:x));
            const setPct=v=>setItems(items.map(x=>x.id===it.id?{...x,qty:'1',price:v===''?'':String(r2(full*(+v)/100)),_pct:v}:x));
            return(<tr key={it.id}>
              <td><input value={it.desc||it.item||''} readOnly style={{fontWeight:500}}/></td>
              <td className="lt" style={{color:'var(--g500)'}}>{sym}{fmt(full)}</td>
              <td className="lt" style={{color:'var(--g500)'}}>{sym}{fmt(left)}</td>
              <td><input type="number" value={pct} onChange={e=>setPct(e.target.value)} min="0" max="100" step=".01" style={{textAlign:'right'}} aria-label={tr("Percentage")}/></td>
              <td><input type="number" value={amt?String(r2(amt)):''} onChange={e=>setAmt(e.target.value)} min="0" step=".01" style={{textAlign:'right',borderColor:amt>left+0.005?'var(--red)':'transparent'}} aria-label={tr("Invoice Amount")}/></td>
            </tr>);
          })}</tbody>
        </table></div>:
        <div className="iw"><table className="ie">
          <thead><tr><th>{tr("Item")}</th><th>{tr("Description")}</th><th>{tr("Available Qty")}</th><th style={{textAlign:'right'}}>{tr("Invoice Qty")}</th><th>{tr("Unit")}</th><th style={{textAlign:'right'}}>{tr("Unit Price")}</th><th style={{textAlign:'right'}}>{tr("Total")}</th></tr></thead>
          <tbody>{items.map((it,i)=>{
            const setQty=(v)=>setItems(items.map(x=>x.id===it.id?{...x,qty:v}:x));
            const setPrice=(v)=>setItems(items.map(x=>x.id===it.id?{...x,price:v}:x));
            const o=openOf(it),maxQ=o?o.remainingQty:it.maxQty; // what is open without this invoice
            return(<tr key={it.id}>
              <td><input value={it.item||''} readOnly style={{fontWeight:500}}/></td>
              <td><input value={it.desc||''} readOnly/></td>
              <td style={{textAlign:'center',color:'var(--g500)',fontSize:12,paddingLeft:8}}>{maxQ}</td>
              <td><input type="number" value={it.qty||''} onChange={e=>setQty(e.target.value)} min="0" max={maxQ} step=".01" style={{textAlign:'right',borderColor:+(it.qty||0)>maxQ?'var(--red)':'transparent'}}/></td>
              <td><input value={it.unit||''} readOnly/></td>
              <td><input type="number" value={it.price||''} onChange={e=>setPrice(e.target.value)} min="0" step=".01" style={{textAlign:'right'}}/></td>
              <td className="lt">{sym}{fmt(lt(it))}</td>
            </tr>);
          })}</tbody>
        </table></div>}
        <div style={{display:'flex',justifyContent:'flex-end'}}>
          <div className="totbox"><span className="totlbl">{tr("Total")}</span><span className="totamt">{sym}{fmt(dt(items))}</span></div>
        </div>
      </div>}
      <div className="fc"><div className="fct">{tr("Notes")}</div>
        {/* Printed in English under TERMS AND CONDITIONS on the PDF */}
        <div style={{marginBottom:12}}><Fld label={tr("Payment Terms")}><MultiLineField value={inv.paymentTerms||''} onChange={v=>set('paymentTerms',v)} placeholder="30% advance, 70% before shipment" title={tr('Alt+Enter: new line')}/></Fld></div>
        <Fld label={tr("Notes")}><textarea value={inv.notes||''} onChange={e=>set('notes',e.target.value)} rows={2} className="fi"/></Fld>
        <div style={{marginTop:12}}>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,cursor:'pointer',userSelect:'none'}}>
            <input 
              type="checkbox" 
              checked={inv.signatureEnabled||false}
              onChange={e=>set('signatureEnabled',e.target.checked)}
            />
            <span>{tr("Add Signature to PDF")}</span>
          </label>
        </div>
      </div>
      <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={trySave}>{tr("Save Invoice")}</Btn></div>
    </div></div>);
  }

  // Sales Invoices List
  function SalesInvoicesList(){
    const[fs,setFs]=useState({q:'',s:'',dateFrom:'',dateTo:''});
    const{sort,onSort}=useSort();
    const[quickView,setQuickView]=useState(null);
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    const filtered=salesInvoices.filter(d=>{
      const company=(d&&d.client&&d.client.company)||'';
      const contact=(d&&d.client&&d.client.contact)||'';
      if(fs.q&&![company,contact,d.number||''].some(x=>x.toLowerCase().includes(fs.q.toLowerCase())))return false;
      if(fs.s&&d.status!==fs.s)return false;
      if(fs.dateFrom&&d.date<fs.dateFrom)return false;
      if(fs.dateTo&&d.date>fs.dateTo)return false;
      return true;
    });
    const sorted=sortRows(filtered,sort,{date:d=>d.date,no:d=>d.number,quote:d=>d.quoteNum,customer:d=>d.client&&d.client.company,total:d=>dt(d.items||[]),status:d=>d.status});
    const bulk=useBulkSelect(sorted.map(d=>d.id));
    const picked=sorted.filter(d=>bulk.has(d.id));
    const pickedDrafts=picked.filter(d=>d.status==='draft');
    const[zipBusy,setZipBusy]=useState(false);
    const bulkMarkSent=()=>{
      const ids=new Set(pickedDrafts.map(d=>d.id));
      sSI(salesInvoices.map(x=>ids.has(x.id)?{...x,status:'sent'}:x));
      const skipped=picked.length-ids.size;
      showToast(tr('{0} marked as sent',ids.size)+(skipped?' · '+tr('{0} skipped (not a draft)',skipped):''));
      bulk.clear();
    };
    const bulkPDF=async()=>{
      setZipBusy(true);
      const done=await downloadPDFZip(picked,co,'invoice',FULL_BANK,'sales-invoices',(i,n)=>showToast(tr('Preparing PDFs… {0}/{1}',i,n)));
      setZipBusy(false);
      if(done){showToast(tr('{0} PDFs downloaded',picked.length));bulk.clear();}
    };
    return(<div className="content">
      <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={tr("Search customer or invoice no...")} active={[fs.s,fs.dateFrom,fs.dateTo].filter(Boolean).length} onClear={()=>setFs(f=>({...f,s:'',dateFrom:'',dateTo:''}))}>
        <FilterField label={tr("Status")}><select value={fs.s} onChange={e=>setFs(f=>({...f,s:e.target.value}))}>
          <option value="">{tr("All Statuses")}</option><option value="draft">{tr("Draft")}</option><option value="sent">{tr("Sent")}</option>
        </select></FilterField>
        <FilterField label={tr("From")}><input type="date" value={fs.dateFrom} onChange={e=>setFs(f=>({...f,dateFrom:e.target.value}))}/></FilterField>
        <FilterField label={tr("To")}><input type="date" value={fs.dateTo} onChange={e=>setFs(f=>({...f,dateTo:e.target.value}))}/></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <BulkBtn badge={pickedDrafts.length} disabled={!pickedDrafts.length} onClick={bulkMarkSent}>{tr("Mark as Sent")}</BulkBtn>
        <BulkBtn onClick={()=>exportExcel([['Date','Number','Company','Contact','Total','Status','From Quote'],...picked.map(d=>[d.date,d.number,(d&&d.client&&d.client.company)||'',(d&&d.client&&d.client.contact)||'',fmt(dt(d.items)),d.status,d.quoteNum||''])],'sales-invoices')}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="dl" disabled={zipBusy} onClick={bulkPDF}>{zipBusy?tr('Preparing…'):tr('Download PDF')}</BulkBtn>
      </BulkBar>
      {filtered.length===0?<div className="tcard"><div className="empty"><Ico n="invoice" size={38}/><div className="empty-t">{tr("No sales invoices yet")}</div><div className="empty-s">{tr("Approve a quotation and convert it to invoice")}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit" data-grow="5">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
            <SortTh k="no" sort={sort} onSort={onSort}>{tr("Invoice No")}</SortTh>
            <SortTh k="quote" sort={sort} onSort={onSort}>{tr("From Quote")}</SortTh>
            <SortTh k="customer" sort={sort} onSort={onSort}>{tr("Customer")}</SortTh>
            <SortTh k="total" sort={sort} onSort={onSort} className="tar">{tr("Total")}</SortTh>
            <th className="tac">{tr("Actions")}</th>
            <SortTh k="status" sort={sort} onSort={onSort} className="tac">{tr("Status")}</SortTh>
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(d=>(
            <tr key={d.id} className={bulk.has(d.id)?'is-sel':''} style={{cursor:'pointer'}} onClick={()=>setQuickView(d)}>
              <SelTd bulk={bulk} id={d.id}/>
              <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(d.date)}</td>
              <td><span style={{fontFamily:'Inter',fontSize:11}}>{d.number}</span></td>
              <td>{d.quoteNum?<span style={{fontFamily:'Inter',fontSize:11,color:'var(--gm-500)'}}>{d.quoteNum}</span>:'—'}</td>
              <td>
                {(d&&d.client&&d.client.company)?d.client.company:'—'}
              </td>
              <td className="tar">{CURR[d.currency]||'£'}{fmt(dt(d.items))}</td>
              <td className="tac">{d.status==='draft'&&<ActBtn label={tr("Mark as Sent")} onClick={()=>handleMarkInvoiceAsSent(d)} due={tr('Draft — not sent yet')}/>}</td>
              <td className="tac"><Badge s={d.status}/></td>
            </tr>
          ))}</tbody>
        </table><Pagination total={sorted.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
      {quickView&&<DocQuickModal doc={quickView} co={co} docType="invoice" pdfOpts={FULL_BANK} onClose={()=>setQuickView(null)}
        onEdit={()=>{const openEdit=()=>{setQuickView(null);setCur(quickView);go('sales_invoice_edit');};if(quickView.status==='sent'){askConfirm(tr('This invoice has been marked as sent. Edit anyway?'),openEdit);}else{openEdit();}}}
        onDelete={()=>askConfirm(tr('Delete this invoice?'),()=>{saveInvoices(salesInvoices.filter(x=>x.id!==quickView.id));showToast(tr('Deleted'));setQuickView(null);})}
        extraActions={[]}/>}
    </div>);
  }

  // Generic list for PQ, PO, RI
  function ProcurementList({type,items,title}){
    const[fs,setFs]=useState({q:'',s:'',dateFrom:'',dateTo:''});
    const{sort,onSort}=useSort();
    const[quickView,setQuickView]=useState(null);
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    const isRI=type==='ri',isPQ=type==='pq',isPO=type==='po';
    const filtered=items.filter(d=>{
      if(fs.q&&![d.supplierCompany||'',d.number||''].some(x=>x.toLowerCase().includes(fs.q.toLowerCase())))return false;
      if(isRI&&fs.s&&d.status!==fs.s)return false;
      if(fs.dateFrom&&d.date<fs.dateFrom)return false;
      if(fs.dateTo&&d.date>fs.dateTo)return false;
      return true;
    });
    const sorted=sortRows(filtered,sort,{date:d=>d.date,no:d=>d.number,project:d=>d.project,supplier:d=>d.supplierCompany,total:d=>docTotals(d).total,
      linked:d=>isPQ?d.linkedPO&&d.linkedPO.number:isPO?d.pqNum:d.poNum,status:d=>d.status||'unpaid'});
    const lbl=isPQ?tr('Received Quote'):isPO?tr('Purchase Order'):tr('Received Invoice');
    const linkChip=(label,num)=><span style={{display:'inline-flex',alignItems:'center',gap:3,fontSize:10,fontWeight:600,padding:'2px 7px',borderRadius:5,background:'rgba(61,105,22,.09)',color:'#3D6916',border:'1px solid rgba(61,105,22,.18)'}}>{label} {num}</span>;
    const bulk=useBulkSelect(sorted.map(d=>d.id));
    const picked=sorted.filter(d=>bulk.has(d.id));
    const[zipBusy,setZipBusy]=useState(false);
    const exportRows=docs=>exportExcel([['Date','Number','Supplier','Total',...(isRI?['Status']:[])],...docs.map(d=>[d.date,d.number,d.supplierCompany,fmt(docTotals(d).total),...(isRI?[d.status]:[])])],type);
    const bulkPDF=async()=>{
      setZipBusy(true);
      const done=await downloadPDFZip(picked,co,isPO?'po':isRI?'invoice':'quote',SALES_PDF,isPQ?'received-quotes':isPO?'purchase-orders':'received-invoices',(i,n)=>showToast(tr('Preparing PDFs… {0}/{1}',i,n)));
      setZipBusy(false);
      if(done){showToast(tr('{0} PDFs downloaded',picked.length));bulk.clear();}
    };
    const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected documents?',picked.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;
      deleteProc(type,new Set(picked.map(d=>d.id)));
      showToast(tr('{0} deleted',picked.length));
      bulk.clear();
    });
    return(<div className="content">
      <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={tr("Search supplier or ref...")} active={[fs.s,fs.dateFrom,fs.dateTo].filter(Boolean).length} onClear={()=>setFs(f=>({...f,s:'',dateFrom:'',dateTo:''}))}>
        {isRI&&<FilterField label={tr("Status")}><select value={fs.s} onChange={e=>setFs(f=>({...f,s:e.target.value}))}>
          <option value="">{tr("All")}</option><option value="unpaid">{tr("Unpaid")}</option><option value="paid">{tr("Paid")}</option>
        </select></FilterField>}
        <FilterField label={tr("From")}><input type="date" value={fs.dateFrom} onChange={e=>setFs(f=>({...f,dateFrom:e.target.value}))}/></FilterField>
        <FilterField label={tr("To")}><input type="date" value={fs.dateTo} onChange={e=>setFs(f=>({...f,dateTo:e.target.value}))}/></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="dl" disabled={zipBusy} onClick={bulkPDF}>{zipBusy?tr('Preparing…'):tr('Download PDF')}</BulkBtn>
        <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
      </BulkBar>
      {filtered.length===0?<div className="tcard"><div className="empty"><Ico n={isRI?'received':'po'} size={38}/><div className="empty-t">{tr("No {0}s yet", lbl.toLowerCase())}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit" data-grow="4 5">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
            <SortTh k="no" sort={sort} onSort={onSort}>{tr("No")}</SortTh>
            <SortTh k="project" sort={sort} onSort={onSort}>{tr("Project")}</SortTh>
            <SortTh k="supplier" sort={sort} onSort={onSort}>{tr("Supplier")}</SortTh>
            <SortTh k="total" sort={sort} onSort={onSort} className="tar">{tr("Total")}</SortTh>
            <SortTh k="linked" sort={sort} onSort={onSort} className="tac">{isPQ?tr('Linked To'):tr('Linked From')}</SortTh>
            <th className="tac">{tr("Actions")}</th>
            {isRI&&<SortTh k="status" sort={sort} onSort={onSort} className="tac">{tr("Status")}</SortTh>}
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(d=>(
            <tr key={d.id} className={bulk.has(d.id)?'is-sel':''} style={{cursor:'pointer'}} onClick={()=>setQuickView(d)}>
              <SelTd bulk={bulk} id={d.id}/>
              <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(d.date)}</td>
              <td><span className="dn">{d.number||'—'}</span></td>
              <td style={{color:'var(--g500)',fontSize:12}}>{d.project||'—'}</td>
              <td style={{color:'var(--g800)'}}>{d.supplierCompany||'—'}</td>
              <td className="tar">{CURR[d.currency]||'£'}{fmt(docTotals(d).total)}</td>
              <td className="tac">
                {isPQ&&(d.linkedPO?linkChip('→',d.linkedPO.number):<span style={{fontSize:11,color:'var(--g300)'}}>—</span>)}
                {isPO&&(d.pqNum?linkChip('←',d.pqNum):<span style={{fontSize:11,color:'var(--g300)'}}>—</span>)}
                {isRI&&(d.poNum?linkChip('←',d.poNum):<span style={{fontSize:11,color:'var(--g300)'}}>—</span>)}
              </td>
              <td className="tac">
                {isPQ&&!d.linkedPO&&<ActBtn label={tr('Convert to PO')} onClick={()=>handleConvertPQtoPO(d)} due={isStale(d)?tr('Not ordered for over 14 days'):''}/>}
                {isPO&&!d.linkedRI&&<ActBtn label={tr('Add Invoice')} onClick={()=>handleConvertPOtoRI(d)} due={isStale(d)?tr('No invoice for over 14 days'):''}/>}
                {isRI&&d.status!=='paid'&&<ActBtn label={tr('Mark as Paid')} onClick={()=>{sRI(receivedInvoices.map(x=>x.id===d.id?{...x,status:'paid'}:x));showToast(tr('Marked as paid'));}} due={tr('Not paid yet')}/>}
              </td>
              {isRI&&<td className="tac"><Badge s={d.status||'unpaid'}/></td>}
            </tr>
          ))}</tbody>
        </table><Pagination total={sorted.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
      {quickView&&(()=>{
        const extraActions=[];
        if(isPQ&&!quickView.linkedPO)extraActions.push({label:tr('Convert to Purchase Order'),onClick:()=>{setQuickView(null);handleConvertPQtoPO(quickView);}});
        if(isPO&&!quickView.linkedRI)extraActions.push({label:tr('Create Received Invoice'),onClick:()=>{setQuickView(null);handleConvertPOtoRI(quickView);}});
        if(isRI&&quickView.status==='unpaid')extraActions.push({label:tr('Mark as Paid'),onClick:()=>{sRI(receivedInvoices.map(x=>x.id===quickView.id?{...x,status:'paid'}:x));showToast(tr('Marked as paid'));setQuickView(null);}});
        return(<DocQuickModal doc={quickView} co={co} docType={isPO?'po':isRI?'invoice':'quote'} pdfOpts={SALES_PDF} itemNote={sqItemNote(quickView)} onClose={()=>setQuickView(null)}
          onEdit={()=>{setQuickView(null);setCur(quickView);go(isPQ?'pq_form':isPO?'po_form':'ri_form');}}
          onDelete={()=>askConfirm(tr("Delete this {0}?", lbl.toLowerCase()),()=>{isPQ?deletePQ(quickView.id):isPO?deletePO(quickView.id):deleteRI(quickView.id);showToast(tr('Deleted'));setQuickView(null);})}
          extraActions={extraActions}/>);
      })()}
    </div>);
  }

  // Generic Procurement Form (PQ, PO, RI)
  function ProcurementForm({doc:init,docType,onSave,onCancel}){
    const[doc,setDoc]=useState(init);
    const[items,setItems]=useState(init.items||[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}]);
    const[xfer,setXfer]=useState(null); // "Transfer from sub-supplier quotes" dialog: {step:'quotes'|'lines',quotes:Set of quote ids,sel:Set of line ids,cur,rate,src,markup}
    useEscape(()=>setXfer(null),!!xfer);
    const set=(p,v)=>setDoc(d=>{if(!p.includes('.'))return{...d,[p]:v};const[a,b]=p.split('.');return{...d,[a]:{...d[a],[b]:v}};});
    const _initStr=useRef(JSON.stringify({...init,items:init.items||[]}));
    const _isDirty=()=>JSON.stringify({...doc,items})!==_initStr.current;
    const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=_isDirty;
    const isPQ=docType==='pq',isPO=docType==='po',isRI=docType==='ri';
    // Lines of a received quote can be moved, unless its order still pairs lines by position (made before lines
    // remembered the line they came from): moving them would pair them wrongly
    const legacyOrder=isPQ&&!!doc.id&&(()=>{const o=purchaseOrders.find(x=>x.pqId===doc.id);return!!o&&legacyPair(doc,o);})();
    const lbl=isPQ?tr('Received Quote'):isPO?tr('Purchase Order'):tr('Received Invoice');
    const supplierLocked=(isPO&&!!doc.pqId)||(isRI&&!!doc.poId);
    const roStyle={background:'var(--g50)',color:'var(--g700)',cursor:'default'};
    const savedDoc={...doc,items};
    // A PO made from a received quote (an invoice from a PO) does not follow lines added to or split on that document
    // afterwards: they are pointed out here and brought over on request (missing lines added, quantities matched).
    // Documents paired by position (made before lines kept their source line) are not compared
    const parentDoc=isPO&&doc.pqId?purchaseQuotes.find(q=>q.id===doc.pqId):isRI&&doc.poId?purchaseOrders.find(o=>o.id===doc.poId):null;
    const drift=(()=>{
      if(!parentDoc||!items.some(i=>i.srcId))return null;
      const pl=(parentDoc.items||[]).filter(p=>p.desc||p.item||+p.price);
      const missing=pl.filter(p=>!items.some(c=>c.srcId===p.id));
      const qtyDiff=pl.filter(p=>{const c=items.find(c=>c.srcId===p.id);return c&&(+c.qty||0)!==(+p.qty||0);});
      return missing.length||qtyDiff.length?{missing,qtyDiff}:null;
    })();
    const syncWithParent=()=>setItems(its=>[
      ...its.map(c=>{const p=c.srcId&&drift.qtyDiff.find(x=>x.id===c.srcId);return p?{...c,qty:p.qty}:c;}).filter(c=>c.srcId||c.desc||c.item||+c.price),
      ...drift.missing.map(p=>({...p,id:uid(),srcId:p.id}))]);
    // Sales quotation whose customer lines this document's lines are matched to (latest revision of each group)
    const sqChoices=[...new Set(salesQuotes.filter(q=>!doc.project||q.project===doc.project).map(sqBaseOf))].concat(doc.sqBase?[doc.sqBase]:[])
      .filter((b,i,a)=>a.indexOf(b)===i).map(latestSQ).filter(Boolean);
    const clearMatches=()=>setItems(its=>its.map(i=>i.sqKey||i.sqSplit?{...i,sqKey:'',sqSplit:undefined}:i));
    const pickSQ=base=>{
      if(base===(doc.sqBase||''))return;
      const q=latestSQ(base);
      setDoc(d=>({...d,sqBase:base,...(q&&!d.project&&q.project?{project:q.project,projectNumber:q.projectNumber||''}:{})}));
      clearMatches();
    };
    const pickProject=projName=>{
      const proj=projects.find(p=>p.name===projName);
      const q=latestSQ(doc.sqBase);
      const keepSQ=!q||!projName||q.project===projName;
      setDoc(d=>({...d,project:projName,projectNumber:proj?proj.number:'',...(keepSQ?{}:{sqBase:''})}));
      if(!keepSQ)clearMatches();
    };
    const sqField=<Fld label={tr("Sales Quotation")}><select value={doc.sqBase||''} onChange={e=>pickSQ(e.target.value)} className="fi">
      <option value="">{tr("— None —")}</option>
      {sqChoices.map(q=><option key={sqBaseOf(q)} value={sqBaseOf(q)}>{q.number} · {(q.client&&(q.client.company||q.client.contact))||'—'}</option>)}
    </select></Fld>;
    // ── Transfer from sub-supplier quotes (group company) ──
    // Step 1 lists the sub-supplier quotes with lines that can still be added to this quote, step 2 those lines to tick
    // (searchable; lines already transferred are hidden unless asked for, and can't be ticked). A line comes matched to
    // the customer line it was matched to when the sub-supplier quote was entered, at its price after the sub-supplier's
    // discount, converted at its quote's rate (the TCMB rate of its date unless typed) with the markup of the transfer;
    // both are kept on the line (fxRate, markup). A transfer only adds lines: the lines already on the quote keep their
    // price, quantity and match, so prices typed by hand are never worked out again. A line is taken out with its ×
    // in the form, and its sub-supplier line is open again for a later transfer.
    const xferIds=new Set(items.filter(i=>i.srcq).map(i=>i.srcq.lineId));
    const usedHere=it=>!!doc.id&&((it.quotedIn&&it.quotedIn.id===doc.id)||(it.unusedBy&&it.unusedBy.id===doc.id));
    const xferNamed=it=>!!(it.desc||it.item)&&!isCharge(it);
    // Can be added now: not on this quote yet, and still open (or set aside by this quote, which is being edited)
    const xferAddable=it=>xferNamed(it)&&!xferIds.has(it.id)&&(srcLineState(it)==='pending'||usedHere(it));
    const xferQuotes=srcQuotes.filter(s=>(doc.sqBase?s.sqBase===doc.sqBase||(!s.sqBase&&!!doc.project&&s.project===doc.project):!doc.project||s.project===doc.project)
      &&(s.items||[]).some(xferAddable)).sort((a,b)=>(b.date||'').localeCompare(a.date||'')||(b.number||'').localeCompare(a.number||''));
    const srcNet=(s,it)=>{const r=s.discOn?lineRate(it,'discRate',s.discRate):0;return Math.round(+(it.price||0)*(1-r/100)*10000)/10000;};
    const qCur=s=>s.currency||'TRY';
    // TCMB banknote buying rate on each quote's date, in that quote's currency (a holiday takes the bulletin before).
    // Unless overwrite, a rate already there (typed meanwhile, or kept from an earlier transfer) stays
    const fetchXferRates=(quotes,overwrite)=>{
      const dc=doc.currency||'GBP';
      quotes.filter(s=>qCur(s)!==dc).forEach(s=>{
        setXfer(v=>v&&{...v,busy:{...v.busy,[s.id]:true},errs:{...v.errs,[s.id]:''}});
        tcmbRate(s.date||doc.date,dc,qCur(s))
          .then(r=>setXfer(v=>v&&{...v,busy:{...v.busy,[s.id]:false},rates:overwrite||!(+((v.rates||{})[s.id]||{}).rate>0)?{...v.rates,[s.id]:{rate:String(r.rate),src:{date:r.date,kind:'banknoteBuying'}}}:v.rates}))
          .catch(e=>setXfer(v=>v&&{...v,busy:{...v.busy,[s.id]:false},errs:{...v.errs,[s.id]:e.message}}));
      });
    };
    const openXfer=()=>setXfer({step:'quotes',quotes:new Set(),sel:new Set(),markup:doc.markup||'',q1:'',q:'',showDone:false});
    const xferDialog=()=>{
      const x=xfer,dc=doc.currency||'GBP';
      const chosenQ=xferQuotes.filter(s=>x.quotes.has(s.id));
      // Quotes that can join the transfer: those for the sales quotation of this quote (or of the first quote ticked).
      // Their currencies may differ: each quote is converted at its own rate
      const base=doc.sqBase||(chosenQ.find(s=>s.sqBase)||{}).sqBase||'';
      const blocked=s=>base&&s.sqBase&&s.sqBase!==base?tr("For another sales quotation"):null;
      const sq=latestSQ(base);
      const close=()=>setXfer(null);
      const has=(q,...parts)=>!q||parts.some(p=>String(p||'').toLocaleLowerCase('tr').includes(q));
      const head=<div className="mt-dialog-h">
        <div><div className="mt-dialog-k">{tr("Transfer from sub-supplier quotes")}</div><div className="mt-dialog-t">{sq?sq.number+' · ':''}{doc.supplierCompany}</div></div>
        <button className="ab" onClick={close} aria-label={tr("Close")}><Ico n="x"/></button>
      </div>;
      if(x.step==='quotes'){
        const toggleQ=s=>setXfer(v=>{const n=new Set(v.quotes);if(n.has(s.id))n.delete(s.id);else n.add(s.id);return{...v,quotes:n};});
        const q1=(x.q1||'').trim().toLocaleLowerCase('tr');
        const shown=xferQuotes.filter(s=>x.quotes.has(s.id)||has(q1,s.number,s.supplierCompany));
        const next=()=>{
          // Each quote's rate: one typed earlier in this dialog, else the one its transferred lines keep, else TCMB's
          const kept=s=>{const i=items.find(l=>l.srcq&&l.srcq.qid===s.id);return i&&lineCur(doc,i)===qCur(s)&&lineFx(doc,i)>0?{rate:String(lineFx(doc,i)),src:+i.fxRate?i.fxSource||null:doc.fxSource||null}:null;};
          const rates=Object.fromEntries(chosenQ.map(s=>[s.id,x.rates&&x.rates[s.id]&&+x.rates[s.id].rate>0?x.rates[s.id]:kept(s)]).filter(([,r])=>r));
          setXfer(v=>({...v,step:'lines',sel:new Set([...v.sel].filter(id=>chosenQ.some(s=>(s.items||[]).some(it=>it.id===id&&xferAddable(it))))),rates,busy:{},errs:{}}));
          fetchXferRates(chosenQ.filter(s=>!rates[s.id]),false);
        };
        return(<div className="mt-overlay" onClick={close}>
          <div className="mt-dialog mt-dialog-lg" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
            {head}
            <div className="mt-dialog-b">
              {xferQuotes.length===0?<div className="empty"><div className="empty-t">{tr("No open sub-supplier quotes")}</div>
                <div className="empty-s">{tr("Enter the sub-supplier quotes under Group Company with this project and sales quotation selected.")}</div></div>:<>
              <div className="xf-tools">
                <input className="fi xf-search" type="search" value={x.q1||''} onChange={e=>{const v=e.target.value;setXfer(o=>({...o,q1:v}));}} placeholder={tr("Search quote no or sub-supplier...")} aria-label={tr("Search")}/>
                <span className="xf-note" style={{margin:0}}>{tr("Tick the sub-supplier quotes to transfer from.")}</span>
              </div>
              <table className="xf-tbl">
                <thead><tr><th style={{width:32}}/><th>{tr("Date")}</th><th>{tr("Quote No")}</th><th>{tr("Sub-supplier")}</th><th className="tar">{tr("Open lines")}</th><th className="tar">{tr("Total")}</th><th>{tr("Status")}</th></tr></thead>
                <tbody>{shown.length===0?<tr><td colSpan={7}><div className="xf-note">{tr("No items match the filter")}</div></td></tr>:
                  shown.map(s=>{const why=blocked(s),on=x.quotes.has(s.id),named=(s.items||[]).filter(xferNamed);return(
                  <tr key={s.id} className={'xf-pick'+(on?' on':'')+(why&&!on?' off':'')} onClick={()=>(!why||on)&&toggleQ(s)}>
                    <td><input type="checkbox" checked={on} disabled={!!why&&!on} onChange={()=>toggleQ(s)} onClick={e=>e.stopPropagation()} aria-label={s.number||s.supplierCompany}/></td>
                    <td style={{color:'var(--g500)',whiteSpace:'nowrap'}}>{fmtD(s.date)||'—'}</td>
                    <td><span className="mt-chip">{s.number||'—'}</span></td>
                    <td><b style={{color:'var(--g900)'}}>{s.supplierCompany||'—'}</b>{why&&!on&&<div className="xf-why">{why}</div>}</td>
                    <td className="tar">{named.filter(xferAddable).length} / {named.length}</td>
                    <td className="tar" style={{whiteSpace:'nowrap'}}>{CURR[s.currency||'TRY']||s.currency}{fmt(docTotals(s).total)}</td>
                    <td><SrcBadge s={srcQuoteState(s)}/></td>
                  </tr>);})}</tbody>
              </table></>}
            </div>
            <div className="mt-dialog-f">
              <Btn v="bgh bsm" onClick={close}>{tr("Cancel")}</Btn>
              <Btn v="bp bsm" disabled={!chosenQ.length} onClick={next}>{tr("Show lines")} →</Btn>
            </div>
          </div>
        </div>);
      }
      // Step 2: lines of the chosen quotes
      // Unit price in the document currency at a rate, with the markup; a quote's lines use that quote's rate
      const convAt=(v,rate,cur)=>{v=+v||0;if(!v)return null;const c=cur===dc?v:(+rate>0?v/+rate:null);return c==null?null:Math.round(c*(1+(+x.markup||0)/100)*100)/100;};
      const rateOf=s=>((x.rates||{})[s.id]||{}).rate;
      const conv=(s,v)=>convAt(v,rateOf(s),qCur(s));
      const foreign=chosenQ.some(s=>qCur(s)!==dc);
      const str=v=>v==null?'':String(v);
      // Customer line of a source line, and the open lines of other quotes offering the same customer line
      const custNo=key=>{const i=sq?(sq.items||[]).findIndex(c=>sqItemKey(c)===key):-1;return i<0?null:{n:i+1,text:sqLineText(sq.items[i])};};
      const custOf=(s,it)=>it.sqKey&&base&&s.sqBase===base?custNo(it.sqKey):null;
      // A line split across customer lines: one entry per part, with its quantity (and the rest left unmatched)
      const partsOf=(s,it)=>{const sp=it.sqSplit&&it.sqSplit.length>1&&base&&s.sqBase===base?it.sqSplit:null;if(!sp)return null;
        const rest=(+it.qty||0)-sp.reduce((t,a)=>t+(+a.qty||0),0);return[...sp.map(a=>({key:a.key,qty:a.qty,c:custNo(a.key)})),...(rest>0?[{key:'',qty:String(rest),c:null}]:[])];};
      const q=(x.q||'').trim().toLocaleLowerCase('tr');
      const matches=(s,it)=>{const cs=(partsOf(s,it)||[{c:custOf(s,it)}]).map(p=>p.c).filter(Boolean);return has(q,it.desc,it.item,it.brand,...cs.flatMap(c=>[c.text,'#'+c.n]));};
      // Shown: the lines that can be added (and, when asked for, the others greyed out) that match the search
      const groups=chosenQ.map(s=>{const all=(s.items||[]).filter(xferNamed);
        return{s,lines:all.filter(it=>(xferAddable(it)||x.showDone)&&matches(s,it)),done:all.filter(it=>!xferAddable(it)).length};}).filter(g=>g.lines.length||!q);
      const doneCount=groups.reduce((t,g)=>t+g.done,0);
      const pickable=chosenQ.flatMap(s=>(s.items||[]).filter(xferAddable).map(it=>({s,it})));
      const ticked=pickable.filter(o=>x.sel.has(o.it.id));
      const visibleIds=groups.flatMap(g=>g.lines.filter(xferAddable).map(it=>it.id));
      const setSel=(ids,on)=>setXfer(v=>{const n=new Set(v.sel);ids.forEach(id=>on?n.add(id):n.delete(id));return{...v,sel:n};});
      const shares=(l,it)=>lineKeys(l).some(k=>lineKeys(it).includes(k));
      const rivals=(s,it)=>!lineKeys(it).length||!base?[]:srcQuotes.filter(o=>o.id!==s.id&&o.sqBase===base&&(o.items||[]).some(l=>shares(l,it)&&(xferAddable(l)||xferIds.has(l.id))))
        .map(o=>({o,on:(o.items||[]).some(l=>shares(l,it)&&(xferIds.has(l.id)||(x.sel.has(l.id)&&x.quotes.has(o.id))))}));
      const needRate=chosenQ.some(s=>qCur(s)!==dc&&!(+rateOf(s)>0)&&ticked.some(o=>o.s===s));
      const srcSums=curTotals(ticked.map(o=>[qCur(o.s),(+o.it.qty||0)*srcNet(o.s,o.it)]));
      const docSum=ticked.reduce((t,o)=>{const v=conv(o.s,srcNet(o.s,o.it));return t==null||v==null?null:t+(+o.it.qty||0)*v;},0);
      // Rate of one quote, on its header row: fetched from TCMB on the quote's date, or typed
      const rateCtl=s=>{const r=(x.rates||{})[s.id]||{},busy=(x.busy||{})[s.id],err=(x.errs||{})[s.id];return(
        <div className="xf-rate" onClick={e=>e.stopPropagation()}>
          <span>1 {dc} =</span>
          <input className="fi" type="number" min="0" step="0.0001" value={r.rate||''} placeholder={busy?'…':'0.0000'} aria-label={tr("Exchange Rate: 1 {0} = ? {1}",dc,qCur(s))}
            onChange={e=>{const v=e.target.value;setXfer(o=>({...o,rates:{...o.rates,[s.id]:{rate:v,src:null}}}));}}/>
          <span>{qCur(s)}</span>
          <div className="xf-rate-n">{busy?tr('Fetching…'):err?<span className="xf-why">{err}</span>:r.src&&r.src.date?tr('TCMB · {0} · banknote buying',fmtD(r.src.date)):r.rate?tr('Typed'):''}</div>
        </div>);};
      const apply=()=>{
        // One line per customer line the source line is split across (else one line), at the same unit price
        const mk=(s,it)=>{const net=srcNet(s,it);const line=(qty,key,part)=>({id:uid(),item:it.item||'',desc:it.desc||'',...(it.brand?{brand:it.brand}:{}),qty,unit:it.unit||'',
          price:str(conv(s,net)),markup:String(x.markup||''),srcCurrency:qCur(s),fxRate:qCur(s)===dc?'':String(rateOf(s)||''),fxSource:qCur(s)===dc?null:((x.rates||{})[s.id]||{}).src||null,sqKey:key,srcSupplier:s.supplierCompany||'',srcDocNo:s.number||'',srcDocDate:s.date||'',srcPrice:net?String(net):'',srcq:{qid:s.id,lineId:it.id,...(part!=null?{part}:{})}});
          const parts=partsOf(s,it);return parts?parts.map((p,i)=>line(p.qty,p.key,i)):[line(it.qty,base&&s.sqBase===base?it.sqKey||'':'')];};
        // The lines already on the quote stay as they are; those transferred before currencies and markups were kept per
        // line get the document's written on them, so their margins keep reading the same
        const kept=items.filter(i=>i.srcq||i.desc||i.item||+i.price).map(i=>i.srcq?{...i,srcCurrency:lineCur(doc,i),markup:i.markup!=null?i.markup:String(doc.markup||'')}:i);
        const next=[...kept,...ticked.flatMap(o=>mk(o.s,o.it))];
        setItems(next.length?next:[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}]);
        const fromQ=chosenQ.find(s=>s.project);
        const proj=fromQ&&projects.find(p=>p.name===fromQ.project);
        setDoc(d=>({...d,markup:x.markup,...(base&&!d.sqBase?{sqBase:base}:{}),
          ...(!d.project&&fromQ?{project:fromQ.project,projectNumber:(proj&&proj.number)||fromQ.projectNumber||''}:{})}));
        close();
      };
      return(<div className="mt-overlay" onClick={close}>
        <div className="mt-dialog mt-dialog-lg" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
          {head}
          <div className="mt-dialog-b">
            <div className="fg g3">
              <Fld label={tr("Sub-supplier Currency")}><input className="fi" value={[...new Set(chosenQ.map(qCur))].map(c=>`${c} (${CURR[c]||''})`).join(', ')} readOnly style={{background:'var(--g50)',color:'var(--g700)'}}/></Fld>
              <Fld label={tr("Markup %")}><input className="fi" type="number" step="0.01" value={x.markup} onChange={e=>{const m=e.target.value;setXfer(v=>({...v,markup:m}));}} placeholder="0"/></Fld>
              {foreign?<Fld label={tr("Exchange Rates")}><Btn v="bgh bsm" type="button" disabled={Object.values(x.busy||{}).some(Boolean)} onClick={()=>fetchXferRates(chosenQ,true)}>{tr("Refresh TCMB rates")}</Btn></Fld>:<div/>}
            </div>
            <div className="xf-note">{foreign?tr("Each sub-supplier quote is converted at the TCMB banknote buying rate of its date; a rate can be typed over. The markup applies to the lines of this transfer; lines transferred before keep their price."):tr("The markup applies to the lines of this transfer; lines transferred before keep their price.")}</div>
            <div className="xf-tools">
              <input className="fi xf-search" type="search" value={x.q||''} onChange={e=>{const v=e.target.value;setXfer(o=>({...o,q:v}));}} placeholder={tr("Search item, code, brand or customer item...")} aria-label={tr("Search")}/>
              <Btn v="bgh bsm" type="button" disabled={!visibleIds.length} onClick={()=>setSel(visibleIds,true)}>{tr("Select all")}</Btn>
              <Btn v="bgh bsm" type="button" disabled={!ticked.length} onClick={()=>setSel(q?visibleIds:[...x.sel],false)}>{tr("Clear selection")}</Btn>
              {doneCount>0&&<label className="xf-toggle"><input type="checkbox" checked={!!x.showDone} onChange={e=>{const v=e.target.checked;setXfer(o=>({...o,showDone:v}));}}/>{tr("Show transferred ({0})",doneCount)}</label>}
            </div>
            <table className="xf-tbl">
              <thead><tr><th style={{width:32}}/><th>{tr("Item")}</th><th className="tar">{tr("Qty")}</th><th className="tar">{tr("Unit Price")}</th><th className="tar">→ {dc}</th><th>{tr("Customer Item")}</th></tr></thead>
              {groups.length===0?<tbody><tr><td colSpan={6}><div className="xf-note">{tr("No items match the filter")}</div></td></tr></tbody>:groups.map(({s,lines})=>{
                const open=lines.filter(xferAddable).map(it=>it.id),gOn=open.length>0&&open.every(id=>x.sel.has(id));return(<tbody key={s.id}>
                <tr className="xf-grp" onClick={()=>open.length&&setSel(open,!gOn)}>
                  <td><input type="checkbox" checked={gOn} ref={el=>{if(el)el.indeterminate=!gOn&&open.some(id=>x.sel.has(id));}} disabled={!open.length} onChange={()=>setSel(open,!gOn)} onClick={e=>e.stopPropagation()} aria-label={s.number||s.supplierCompany}/></td>
                  <td colSpan={5}><div className="xf-grp-h"><div><span className="mt-chip">{s.number||'—'}</span> <b>{s.supplierCompany||'—'}</b> <span className="xf-sub">· {fmtD(s.date)} · {tr("{0} of {1} ticked",open.filter(id=>x.sel.has(id)).length,open.length)}</span></div>{qCur(s)!==dc&&rateCtl(s)}</div></td>
                </tr>
                {lines.length===0&&<tr><td/><td colSpan={5}><div className="xf-note" style={{margin:0}}>{tr("Every line of this quote is already transferred")}</div></td></tr>}
                {lines.map(it=>{const ok=xferAddable(it),on=x.sel.has(it.id),net=srcNet(s,it),v=conv(s,net),c=custOf(s,it),parts=partsOf(s,it),rv=ok?rivals(s,it):[];
                  const disc=s.discOn?lineRate(it,'discRate',s.discRate):0;
                  return(<tr key={it.id} className={'xf-pick'+(on?' on':'')+(ok?'':' off')} onClick={()=>ok&&setSel([it.id],!on)}>
                    <td>{ok&&<input type="checkbox" checked={on} onChange={()=>setSel([it.id],!on)} onClick={e=>e.stopPropagation()} aria-label={it.desc||it.item}/>}</td>
                    <td><div style={{color:ok?'var(--g900)':undefined}}>{it.desc||it.item}</div>
                      {(it.item&&it.desc||it.brand)&&<div className="xf-sub">{[it.desc&&it.item,it.brand].filter(Boolean).join(' · ')}</div>}
                      {!ok&&<div className="xf-sub">{xferIds.has(it.id)?<span className="mt-tag ok">{tr("In this quote")}</span>:it.quotedIn?tr("Transferred to {0}",it.quotedIn.number||'—'):tr("Not used")}</div>}</td>
                    <td className="tar" style={{whiteSpace:'nowrap'}}>{it.qty} {it.unit||''}</td>
                    <td className="tar" style={{whiteSpace:'nowrap'}}>{CURR[s.currency||'TRY']||s.currency}{fmt(net)}{disc>0&&<div className="xf-sub">{tr("Discount {0}%",disc)}</div>}</td>
                    <td className="tar" style={{whiteSpace:'nowrap',fontWeight:600,color:ok?'var(--gm-600)':undefined}}>{!ok||v==null?<span style={{color:'var(--g300)'}}>—</span>:(CURR[dc]||'')+fmt(v)}</td>
                    <td>{parts?<><span className="mt-tag ok">{tr("→ {0} lines",parts.length)}</span>{parts.map((p,i)=><div key={i}>{p.c?<span>↳ #{p.c.n} {p.c.text}</span>:<span className="mt-none">{tr("Not matched")}</span>} <b>×{p.qty}</b></div>)}</>
                      :c?<span>↳ #{c.n} {c.text}</span>:<span className="mt-none">{tr("Not matched")}</span>}
                      {rv.map(({o,on:both})=><div key={o.id}><span className={'mt-tag'+(both&&on?'':' xf-soft')}>{tr("Also in {0}",o.number||o.supplierCompany)}</span></div>)}</td>
                  </tr>);})}
              </tbody>);})}
            </table>
          </div>
          <div className="mt-dialog-f">
            <span className="xf-sum">{needRate?<span className="mt-none">{tr("Enter the exchange rate")}</span>
              :<>{tr("{0} line(s)",ticked.length)} · {fmtCurTotals(srcSums,(CURR[dc]||'')+fmt(0))}{docSum!=null&&Object.keys(srcSums).some(c=>c!==dc)&&<> → {CURR[dc]||''}{fmt(docSum)}</>}</>}</span>
            <Btn v="bgh bsm" onClick={()=>setXfer(v=>({...v,step:'quotes'}))}>← {tr("Quotes")}</Btn>
            <Btn v="bp bsm" disabled={needRate||!ticked.length} onClick={apply}>{tr("Transfer {0} item(s)",ticked.length)}</Btn>
          </div>
        </div>
      </div>);
    };
    return(<div className="content"><div className="fw doc-fw">
      <FormHeader parent={isPO?'purchase_orders':isRI?'received_invoices':'purchase_quotes'} onBack={_handleCancel} title={<>{doc.id?tr("Edit {0}", lbl):tr("New {0}", lbl)}</>}>
        <Btn v="bgh bsm" onClick={()=>savePDF(savedDoc,co,isPO?'po':isRI?'invoice':'quote',SALES_PDF)}><Ico n="dl"/>{tr("PDF")}</Btn>
        <Btn v="bp bsm" onClick={()=>onSave(savedDoc)}>{tr("Save {0}", lbl)}</Btn>
      </FormHeader>
      {doc.pqNum&&<div style={{background:'var(--teall)',border:'1px solid #a5f3fc',borderRadius:8,padding:'8px 14px',marginBottom:14,fontSize:12.5,color:'var(--teal)'}}>{tr("From Purchase Quotation:")} <strong>{doc.pqNum}</strong></div>}
      {doc.poNum&&<div style={{background:'var(--teall)',border:'1px solid #a5f3fc',borderRadius:8,padding:'8px 14px',marginBottom:14,fontSize:12.5,color:'var(--teal)'}}>{tr("From Purchase Order:")} <strong>{doc.poNum}</strong></div>}
      {drift&&<div className="pd-drift"><span>{tr(isPO?"The received quote {0} has changed since this order was made: {1} line(s) not here, {2} with another quantity.":"The order {0} has changed since this invoice was made: {1} line(s) not here, {2} with another quantity.",parentDoc.number||'—',drift.missing.length,drift.qtyDiff.length)}</span>
        <Btn v="bgh bsm" onClick={syncWithParent}>{isPO?tr("Sync with the quote"):tr("Sync with the order")}</Btn></div>}
      <div className="fc"><div className="fct">{tr("Document Details")}</div>
        <div className="fg g3">
          <Fld label={isPQ?tr("Their PQ No"):isPO?tr("PO No"):tr("Their Invoice No")}><input value={doc.number||''} onChange={e=>set('number',e.target.value)} className="fi" readOnly={isPO} style={isPO?{fontFamily:'monospace',fontWeight:700}:{}}/></Fld>
          <Fld label={tr("Date")}><input type="date" value={doc.date||''} onChange={e=>set('date',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Currency")}><select value={doc.currency||'GBP'} onChange={e=>set('currency',e.target.value)} className="fi">{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select></Fld>
        </div>
        <div className="fg g3" style={{marginTop:12}}>
          {isRI&&<Fld label={tr("Terms")}><select value={doc.terms||'Due on Receipt'} onChange={e=>set('terms',e.target.value)} className="fi">{ITRM.map(t=><option key={t} value={t}>{t}</option>)}</select></Fld>}
          {isRI&&<Fld label={tr("Status")}><select value={doc.status||'unpaid'} onChange={e=>set('status',e.target.value)} className="fi"><option value="unpaid">{tr("Unpaid")}</option><option value="paid">{tr("Paid")}</option></select></Fld>}
          <Fld label={tr("Project")}><select value={doc.project||''} onChange={e=>pickProject(e.target.value)} className="fi"><option value="">{tr("— None —")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.number?(p.number+' - '):''}{p.name}</option>)}</select></Fld>
          {!isRI&&sqField}
        </div>
        {isRI&&<div className="fg g3" style={{marginTop:12}}>{sqField}</div>}
      </div>
      <div className="fc"><div className="fct" style={{display:'flex',alignItems:'center',gap:8}}>{tr("Vendor / Supplier")}{supplierLocked&&<span style={{fontSize:11,fontWeight:600,color:'var(--g500)',display:'inline-flex',alignItems:'center',gap:3}}><Ico n="lock" size={11}/>{tr("Locked")}</span>}</div>
        {(()=>{const supPick=customers.filter(c=>{const t=c.type||'customer';return t==='supplier'||t==='both'||(isRI&&t==='expense');});return !supplierLocked&&supPick.length>0&&<div style={{marginBottom:12}}>
          <select className="fi" style={{maxWidth:300}} onChange={e=>{const c=supPick.find(x=>x.id===e.target.value);if(c){set('supplierId',c.id);set('supplierCompany',c.company||'');set('supplierContact',c.contact||'');set('supplierEmail',c.email||'');set('supplierPhone',c.phone||'');set('supplierAddress',c.address||'');}}}>
            <option value="">{tr("— Quick fill —")}</option>
            {supPick.map(c=><option key={c.id} value={c.id}>{c.company?`${c.company} (${c.contact||''})`:c.contact||''}</option>)}
          </select>
        </div>;})()}
        <div className="fg g2">
          <Fld label={tr("Company Name")}><input value={doc.supplierCompany||''} onChange={e=>{set('supplierCompany',e.target.value);set('supplierId','');}} className="fi" readOnly={supplierLocked} style={supplierLocked?roStyle:{}}/></Fld>
          <Fld label={tr("Contact Person")}><input value={doc.supplierContact||''} onChange={e=>set('supplierContact',e.target.value)} className="fi" readOnly={supplierLocked} style={supplierLocked?roStyle:{}}/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Email")}><input value={doc.supplierEmail||''} onChange={e=>set('supplierEmail',e.target.value)} className="fi" readOnly={supplierLocked} style={supplierLocked?roStyle:{}}/></Fld>
          <Fld label={tr("Phone")}><input value={doc.supplierPhone||''} onChange={e=>set('supplierPhone',e.target.value)} className="fi" readOnly={supplierLocked} style={supplierLocked?roStyle:{}}/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Address")}><textarea value={doc.supplierAddress||''} onChange={e=>set('supplierAddress',e.target.value)} rows={2} className="fi" readOnly={supplierLocked} style={supplierLocked?roStyle:{}}/></Fld>
          <Fld label={tr("Reference")}><input value={doc.ref||''} onChange={e=>set('ref',e.target.value)} className="fi"/></Fld>
        </div>
      </div>
      {(isPO||isPQ)&&!doc.shipToEnabled&&<div style={{marginTop:12,marginBottom:12}}>
        <button className="bbgh bsm" onClick={()=>set('shipToEnabled',true)} style={{fontSize:12}}><Ico n="plus"/>{tr("Add Ship To")}</button>
      </div>}
      {(isPO||isPQ)&&doc.shipToEnabled&&<div className="fc"><div className="fct">{tr("Ship To")}</div>
        {customers.length>0&&<div style={{marginBottom:12}}>
          <select className="fi" style={{maxWidth:300}} onChange={e=>{const c=customers.find(x=>x.id===e.target.value);if(c){set('shipTo.company',c.company||'');set('shipTo.contact',c.contact||'');set('shipTo.email',c.email||'');set('shipTo.address',c.address||'');set('shipTo.phone',c.phone||'');}}}>
            <option value="">{tr("— Quick fill —")}</option>
            {customers.map(c=><option key={c.id} value={c.id}>{c.company?`${c.company} (${c.contact||''})`:c.contact||''}</option>)}
          </select>
        </div>}
        <div className="fg g2">
          <Fld label={tr("Company Name")}><input value={(doc.shipTo&&doc.shipTo.company)||''} onChange={e=>set('shipTo.company',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Contact Person")}><input value={(doc.shipTo&&doc.shipTo.contact)||''} onChange={e=>set('shipTo.contact',e.target.value)} className="fi"/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Email")}><input value={(doc.shipTo&&doc.shipTo.email)||''} onChange={e=>set('shipTo.email',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Phone")}><input value={(doc.shipTo&&doc.shipTo.phone)||''} onChange={e=>set('shipTo.phone',e.target.value)} className="fi"/></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Address")}><textarea value={(doc.shipTo&&doc.shipTo.address)||''} onChange={e=>set('shipTo.address',e.target.value)} rows={2} className="fi"/></Fld>
          <Fld label={tr("Reference")}><input value={(doc.shipTo&&doc.shipTo.ref)||''} onChange={e=>set('shipTo.ref',e.target.value)} className="fi"/></Fld>
        </div>
        <div style={{marginTop:12}}>
          <button className="bbgh bsm" onClick={()=>{set('shipToEnabled',false);set('shipTo.company','');set('shipTo.contact','');set('shipTo.email','');set('shipTo.phone','');set('shipTo.address','');set('shipTo.ref','');}} style={{fontSize:12,color:'var(--red)'}}><Ico n="x"/>{tr("Remove Ship To")}</button>
        </div>
      </div>}
      <div className="fc"><div className="fct" style={{display:'flex',alignItems:'center',gap:10}}>{tr("Line Items")}<div style={{flex:1}}/>
          {isPQ&&isGroupDoc(doc)&&<Btn v="bgh bsm" onClick={openXfer}><Ico n="convert"/>{tr("Transfer from sub-supplier quotes")}</Btn>}
        </div>
        {!doc.sqBase&&<div style={{fontSize:12,color:'var(--g500)',marginBottom:10}}>{tr("Select the sales quotation above to match each line to the customer's item.")}</div>}
        {xfer&&xferDialog()}
        <ItemsEditor items={items} setItems={setItems} currency={doc.currency||'GBP'} match={doc.sqBase?{options:sqMatchOptions(doc.sqBase)}:undefined} multi
          charge={{cats:chargeCats(),guess:guessCharge}} totals={docTotals(doc,items)} disc={doc.discOn?{def:doc.discRate}:null}
          vat={isPQ&&doc.vatOn?{def:doc.vatRate}:null} reorder={isPQ&&!legacyOrder}/>
        <div className="vat-row">
          <label className="st-check"><input type="checkbox" checked={!!doc.discOn} onChange={e=>set('discOn',e.target.checked)}/><span>{tr("Apply discount")}</span></label>
          {doc.discOn&&<label className="vat-rate"><span>{tr("Default discount rate")}</span><input value={doc.discRate||''} onChange={e=>set('discRate',e.target.value.replace(/[^\d.,]/g,''))} className="fi" inputMode="decimal" placeholder="0"/><span>%</span></label>}
          {/* VAT on received quotes only, per line like the sub-supplier documents; orders and invoices are without */}
          {isPQ&&<label className="st-check"><input type="checkbox" checked={!!doc.vatOn} onChange={e=>set('vatOn',e.target.checked)}/><span>{tr("Apply VAT")}</span></label>}
          {isPQ&&doc.vatOn&&<label className="vat-rate"><span>{tr("Default VAT rate")}</span><input value={doc.vatRate||''} onChange={e=>set('vatRate',e.target.value.replace(/[^\d.,]/g,''))} className="fi" inputMode="decimal" placeholder="0"/><span>%</span></label>}
        </div>
      </div>
      {isGroupDoc(doc)&&(()=>{
        const sc=srcCur(doc),dc=doc.currency||'GBP';
        const setLine=(id,f,v)=>setItems(its=>its.map(i=>i.id===id?{...i,[f]:v}:i));
        const srcNames=customers.filter(c=>c.type==='source').map(c=>c.company||c.contact).filter(Boolean);
        const anyXfer=items.some(i=>i.srcq);
        // The document's rate is for typed lines (and lines transferred before rates were kept per line); it is taken on
        // their sub-supplier documents' date when there is one (the latest), else on this document's
        const lc=it=>lineCur(doc,it);
        const docRateUsed=!anyXfer||items.some(i=>i.srcq?lc(i)===sc&&!(+i.fxRate>0):(i.desc||i.item||+i.srcPrice));
        // Columns: a rate when any line is in another currency than the document; the price header names the currency
        // when all lines share one
        const anyForeign=items.some(i=>lc(i)!==dc);
        const lineCurs=[...new Set(items.map(lc))];
        const srcDates=items.filter(i=>!i.srcq).map(i=>i.srcDocDate).filter(Boolean).sort();
        const rateDate=srcDates.length?srcDates[srcDates.length-1]:doc.date;
        return(<div className="fc"><div className="fct" style={{display:'flex',alignItems:'center',gap:8}}>{tr("Sub-supplier")}<span className="mt-internal">{tr("internal — not printed")}</span></div>
          {/* Lines transferred from source quotes take their source data from there (read-only here); typed lines stay editable */}
          <div style={{fontSize:12,color:'var(--g500)',marginBottom:12}}>{anyXfer
            ?tr("Transferred lines come from the sub-supplier quotes, each at the rate of its quote's date — edit the sub-supplier quote to change them. The rates are used for the margins.")
            :tr("Who sold each item to {0}, at what price.",doc.supplierCompany||tr('the group company'))}</div>
          <div className="fg g3">
            <Fld label={tr("Sub-supplier Currency")}>{anyXfer?<input className="fi" value={lineCurs.map(c=>`${c} (${CURR[c]||''})`).join(', ')} readOnly style={{background:'var(--g50)',color:'var(--g700)'}}/>
              :<select value={sc} onChange={e=>set('srcCurrency',e.target.value)} className="fi">{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select>}</Fld>
            {sc!==dc&&docRateUsed?<Fld label={anyXfer?tr("Rate for typed lines: 1 {0} = ? {1}",dc,sc):tr("Exchange Rate: 1 {0} = ? {1}",dc,sc)}><div className="rate-row">
              <input type="number" min="0" step="0.0001" value={doc.fxRate||''} onChange={e=>{set('fxRate',e.target.value);set('fxSource',null);}} className="fi" placeholder="0.0000"/>
              <TcmbButton date={rateDate} from={dc} to={sc} onRate={r=>{set('fxRate',String(r.rate));set('fxSource',{date:r.date,kind:'banknoteBuying'});}}/>
            </div><TcmbNote src={doc.fxSource}/></Fld>:<div/>}
            {(()=>{const m=[...new Set(items.filter(i=>i.srcq).map(i=>String(i.markup!=null?i.markup:doc.markup||'')))].filter(Boolean);
              return anyXfer&&m.length?<Fld label={tr("Markup % (at transfer)")}><input className="fi" value={m.length===1?m[0]:tr("Varies by line ({0})",m.join(' / '))} readOnly style={{background:'var(--g50)',color:'var(--g700)'}}/></Fld>:<div/>;})()}
          </div>
          <datalist id="src-suppliers">{srcNames.map(n=><option key={n} value={n}/>)}</datalist>
          <div className="iw" style={{marginTop:12}}><table className="ie">
            <thead><tr><th style={{width:'4%'}}>#</th><th style={{width:'23%'}}>{tr("Line")}</th><th style={{width:'19%'}}>{tr("Sub-supplier")}</th><th style={{width:'13%'}}>{tr("Sub-supplier Doc No")}</th><th style={{width:'11%'}}>{tr("Date")}</th><th style={{width:'11%',textAlign:'right'}}>{tr("Unit Price")}{lineCurs.length===1?` (${lineCurs[0]})`:''}</th>{anyForeign&&<th style={{width:'10%',textAlign:'right'}}>{tr("Rate")}</th>}<th style={{width:'9%',textAlign:'right'}}>= {dc}</th></tr></thead>
            <tbody>{items.map((it,i)=>{const conv=srcInDocCur({...doc,srcCurrency:sc},it);return(<tr key={it.id}>
              <td style={{color:'var(--g500)',paddingLeft:8}}>{i+1}</td>
              <td style={{color:'var(--g700)',fontSize:12,padding:'0 8px'}}>{it.desc||it.item||'—'}</td>
              {it.srcq?<>
                <td className="src-ro">{it.srcSupplier||'—'}</td>
                <td className="src-ro">{it.srcDocNo||'—'} <span className="mt-tag ok">{tr("from sub-supplier quote")}</span></td>
                <td className="src-ro">{fmtD(it.srcDocDate)||'—'}</td>
                <td className="src-ro" style={{textAlign:'right'}}>{lineCurs.length>1&&(CURR[lc(it)]||lc(it))}{fmt(+(it.srcPrice||0))}</td>
              </>:<>
              <td><input list="src-suppliers" value={it.srcSupplier||''} onChange={e=>setLine(it.id,'srcSupplier',e.target.value)} placeholder={tr("Sub-supplier...")}/></td>
              <td><input value={it.srcDocNo||''} onChange={e=>setLine(it.id,'srcDocNo',e.target.value)} placeholder={tr("Quote / invoice no")}/></td>
              <td><input type="date" value={it.srcDocDate||''} onChange={e=>setLine(it.id,'srcDocDate',e.target.value)}/></td>
              <td><input type="number" min="0" step=".01" value={it.srcPrice||''} onChange={e=>setLine(it.id,'srcPrice',e.target.value)} placeholder="0.00" style={{textAlign:'right'}}/></td>
              </>}
              {anyForeign&&<td className="src-ro" style={{textAlign:'right'}}>{lc(it)===dc?<span style={{color:'var(--g300)'}}>—</span>:(()=>{const r=lineFx(doc,it),own=+it.fxRate>0,src=own?it.fxSource:doc.fxSource;return r>0?<>{r}<div className="mt-pct">{src&&src.date?'TCMB '+fmtD(src.date):own?tr('Typed'):tr('Document rate')}</div></>:<span style={{color:'var(--g300)'}}>—</span>;})()}</td>}
              <td className="lt" style={{color:conv==null?'var(--g300)':undefined}}>{conv==null?(+it.srcPrice?tr("rate?"):'—'):(CURR[dc]||'')+fmt(conv)}</td>
            </tr>);})}</tbody>
          </table></div>
        </div>);
      })()}
      {isPO&&(()=>{
        const sh=doc.shipment||{};
        const setSh=(k,v)=>setDoc(d=>({...d,shipment:{...(d.shipment||{}),[k]:v}}));
        const q=latestSQ(doc.sqBase);
        const shipToCustomer=()=>{if(!q)return;const t=q.shipToEnabled&&q.shipTo&&(q.shipTo.company||q.shipTo.address)?q.shipTo:q.client||{};
          setDoc(d=>({...d,dropShip:true,shipToEnabled:true,shipTo:{company:t.company||'',contact:t.contact||'',email:t.email||'',phone:t.phone||'',address:t.address||'',ref:t.ref||''}}));};
        return(<div className="fc"><div className="fct" style={{display:'flex',alignItems:'center',gap:8}}>{tr("Shipment")}<span className="mt-internal">{tr("internal — not printed")}</span></div>
          <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap',marginBottom:12}}>
            <label className="mt-check" style={{margin:0}}><input type="checkbox" checked={!!doc.dropShip} onChange={e=>set('dropShip',e.target.checked)}/><span>{tr("Shipped directly to the customer")}</span></label>
            {q&&<Btn v="bgh bsm" onClick={shipToCustomer}><Ico n="send"/>{tr("Fill Ship To from {0}",q.number)}</Btn>}
          </div>
          <div className="fg g3">{SHIP_FIELDS.map(([k,l,t])=><Fld key={k} label={tr(l)}><input type={t||'text'} value={sh[k]||''} onChange={e=>setSh(k,e.target.value)} className="fi" placeholder={k==='incoterm'?'EXW, FCA, CPT, DAP…':''}/></Fld>)}</div>
        </div>);
      })()}
      <div className="fc"><div className="fct">{tr("Notes")}</div>
        <Fld label={tr("Notes")}><textarea value={doc.notes||''} onChange={e=>set('notes',e.target.value)} rows={2} className="fi"/></Fld>
        {isPO&&<div style={{marginTop:12}}>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,cursor:'pointer',userSelect:'none'}}>
            <input 
              type="checkbox" 
              checked={doc.signatureEnabled||false}
              onChange={e=>set('signatureEnabled',e.target.checked)}
            />
            <span>{tr("Add Signature to PDF")}</span>
          </label>
        </div>}
      </div>
      <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={()=>onSave(savedDoc)}>{tr("Save {0}", lbl)}</Btn></div>
    </div></div>);
  }

  // Source quotes (kind 'q') and source invoices (kind 'i'): what the group company's own suppliers quoted / invoiced
  function SourceList({kind}){
    const isQ=kind==='q';
    const docs=isQ?srcQuotes:srcInvoices;
    const[fs,setFs]=useState({q:'',s:'',p:''});
    const{sort,onSort}=useSort();
    const[quickView,setQuickView]=useState(null);
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    const ql=fs.q.trim().toLowerCase();
    const filtered=docs.filter(d=>{
      if(ql&&![d.number,d.supplierCompany,d.srcqNumber,...(d.items||[]).map(i=>i.desc)].some(x=>(x||'').toLowerCase().includes(ql)))return false;
      if(isQ&&fs.s&&srcQuoteState(d)!==fs.s)return false;
      if(fs.p&&d.project!==fs.p)return false;
      return true;
    });
    const sqNum=d=>{const q=latestSQ(d.sqBase);return q?q.number:'';};
    const sorted=sortRows(filtered,sort,{date:d=>d.date,no:d=>d.number,supplier:d=>d.supplierCompany,project:d=>d.project,sq:sqNum,src:d=>d.srcqNumber,total:d=>docTotals(d).total,state:srcQuoteState});
    const lbl=isQ?tr('Sub-supplier Quote'):tr('Sub-supplier Invoice');
    const projNames=[...new Set(docs.map(d=>d.project).filter(Boolean))];
    const inQuote=d=>isQ&&(d.items||[]).some(i=>srcLineState(i)==='quoted');
    const rateCell=r=>r==='mixed'?tr('mixed'):(r||'');
    const money=d=>{const t=docTotals(d);return[t.sub,rateCell(t.discRate),t.disc,rateCell(t.rate),t.vat,t.total];};
    const exportRows=list=>exportExcel([isQ?['Date','Quote No','Sub-supplier','Project','Sales Quotation','Currency','Sub Total','Disc. %','Discount','VAT %','VAT','Total','Status']:['Date','Invoice No','Sub-supplier','Sub-supplier Quote','Project','Currency','Sub Total','Disc. %','Discount','VAT %','VAT','Total'],
      ...list.map(d=>isQ?[d.date,d.number,d.supplierCompany,d.project,sqNum(d),d.currency,...money(d),SRC_STATE[srcQuoteState(d)][0]]:[d.date,d.number,d.supplierCompany,d.srcqNumber||'',d.project,d.currency,...money(d)])],isQ?'source-quotes':'source-invoices');
    const bulk=useBulkSelect(sorted.map(d=>d.id));
    const picked=sorted.filter(d=>bulk.has(d.id));
    // Same rule as deleting one: a quote whose lines are used in a group company quote stays
    const pickedFree=picked.filter(d=>!inQuote(d));
    const bulkDelete=()=>{
      const kept=picked.length-pickedFree.length;
      askGlobalConfirm(tr('Delete {0} selected documents?',pickedFree.length)+(kept?' '+tr('{0} selected quotes are used in a group company quote and will be kept.',kept):''),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
        if(!ok)return;
        const ids=new Set(pickedFree.map(d=>d.id));
        isQ?sSRQ(srcQuotes.filter(x=>!ids.has(x.id))):sSRI(srcInvoices.filter(x=>!ids.has(x.id)));
        showToast(tr('{0} deleted',ids.size));
        bulk.clear();
      });
    };
    const del=d=>{
      if(inQuote(d)){showToast(tr('Used in a group company quote — remove it from that quote first'));return;}
      askConfirm(tr("Delete this {0}?",lbl.toLowerCase()),()=>{isQ?sSRQ(srcQuotes.filter(x=>x.id!==d.id)):sSRI(srcInvoices.filter(x=>x.id!==d.id));showToast(tr('Deleted'));setQuickView(null);});
    };
    const lineNote=d=>it=>{
      const base=sqItemNote(d)(it);
      if(!isQ)return base;
      if(isCharge(it))return base;
      const st=srcLineState(it);
      const s=st==='quoted'?tr('Quoted in {0}',(it.quotedIn&&it.quotedIn.number)||'—'):st==='unused'?tr('Not used ({0})',(it.unusedBy&&it.unusedBy.number)||'—'):tr('To be quoted');
      const inv=srcInvoiceOf(it.id);
      return[base,s,inv&&tr('Invoice {0}',inv.number)].filter(Boolean).join('   ');
    };
    return(<div className="content">
      <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={isQ?tr("Search quote no, supplier or item..."):tr("Search invoice no, supplier or item...")}
        active={[fs.s,fs.p].filter(Boolean).length} onClear={()=>setFs(f=>({...f,s:'',p:''}))}
        onExport={()=>exportRows(sorted)}>
        {isQ&&<FilterField label={tr("Status")}><select value={fs.s} onChange={e=>setFs(f=>({...f,s:e.target.value}))}>
          <option value="">{tr("All")}</option>{Object.entries(SRC_STATE).map(([k,[l]])=><option key={k} value={k}>{tr(l)}</option>)}
        </select></FilterField>}
        <FilterField label={tr("Project")}><select value={fs.p} onChange={e=>setFs(f=>({...f,p:e.target.value}))}>
          <option value="">{tr("All")}</option>{projNames.map(p=><option key={p} value={p}>{p}</option>)}
        </select></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="trash" danger badge={pickedFree.length} disabled={!pickedFree.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
      </BulkBar>
      {filtered.length===0?<div className="tcard"><div className="empty"><Ico n={isQ?'rq':'ri'} size={38}/>
        <div className="empty-t">{docs.length?tr("No items match the filter"):isQ?tr("No sub-supplier quotes yet"):tr("No sub-supplier invoices yet")}</div>
        {!docs.length&&<div className="empty-s">{isQ?tr("Enter each quote the group company collects from its suppliers, linked to the project and the customer's items."):tr("Create a sub-supplier invoice from a sub-supplier quote, or add one with + New.")}</div>}</div></div>:(
        <div className="tcard"><table className="dt dt-fit" data-grow={isQ?"4 5":"4 6"}>
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
            <SortTh k="no" sort={sort} onSort={onSort}>{isQ?tr("Quote No"):tr("Invoice No")}</SortTh>
            <SortTh k="supplier" sort={sort} onSort={onSort}>{tr("Sub-supplier")}</SortTh>
            {!isQ&&<SortTh k="src" sort={sort} onSort={onSort}>{tr("Sub-supplier Quote")}</SortTh>}
            <SortTh k="project" sort={sort} onSort={onSort}>{tr("Project")}</SortTh>
            {isQ&&<SortTh k="sq" sort={sort} onSort={onSort}>{tr("Sales Quotation")}</SortTh>}
            <SortTh k="total" sort={sort} onSort={onSort} className="tar">{tr("Total")}</SortTh>
            {isQ&&<SortTh k="state" sort={sort} onSort={onSort} className="tac">{tr("Status")}</SortTh>}
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(d=>(
            <tr key={d.id} className={bulk.has(d.id)?'is-sel':''} style={{cursor:'pointer'}} onClick={()=>setQuickView(d)}>
              <SelTd bulk={bulk} id={d.id}/>
              <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(d.date)}</td>
              <td><span className="dn">{d.number||'—'}</span></td>
              <td style={{color:'var(--g800)'}}>{d.supplierCompany||'—'}</td>
              {!isQ&&<td>{d.srcqNumber?<span className="mt-chip">{d.srcqNumber}</span>:<span style={{color:'var(--g300)'}}>—</span>}</td>}
              <td style={{color:'var(--g500)',fontSize:12}}>{d.project||'—'}</td>
              {isQ&&<td style={{color:'var(--g500)',fontSize:12}}>{sqNum(d)||'—'}</td>}
              <td className="tar">{CURR[d.currency]||''}{fmt(docTotals(d).total)}</td>
              {isQ&&<td className="tac"><SrcBadge s={srcQuoteState(d)}/></td>}
            </tr>
          ))}</tbody>
        </table><Pagination total={sorted.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
      {quickView&&<DocQuickModal doc={quickView} co={co} docType={isQ?'src_quote':'src_invoice'} noPdf itemNote={lineNote(quickView)} onClose={()=>setQuickView(null)}
        onEdit={()=>{setQuickView(null);setCur(quickView);go(isQ?'source_quotes_form':'source_invoices_form');}}
        onDelete={()=>del(quickView)}
        extraActions={isQ&&SHOW_SRC_INVOICES?[{label:tr('Create Sub-supplier Invoice'),onClick:()=>{setQuickView(null);setCur(mkSrcInvoice(quickView));go('source_invoices_form');}}]:[]}/>}
    </div>);
  }

  function SourceForm({doc:init,kind,onSave,onCancel}){
    const isQ=kind==='q';
    const[doc,setDoc]=useState(init);
    const[items,setItems]=useState(init.items||[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}]);
    // Brand column: off by default, on when a line already has a brand
    const[showBrand,setShowBrand]=useState(()=>(init.items||[]).some(i=>(i.brand||'').trim()));
    const set=(k,v)=>setDoc(d=>({...d,[k]:v}));
    const _initStr=useRef(JSON.stringify({...init,items:init.items||[]}));
    const _isDirty=()=>JSON.stringify({...doc,items})!==_initStr.current;
    const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=_isDirty;
    const lbl=isQ?tr('Sub-supplier Quote'):tr('Sub-supplier Invoice');
    const srcPick=customers.filter(c=>c.type==='source');
    const sqChoices=[...new Set(salesQuotes.filter(q=>!doc.project||q.project===doc.project).map(sqBaseOf))].concat(doc.sqBase?[doc.sqBase]:[])
      .filter((b,i,a)=>a.indexOf(b)===i).map(latestSQ).filter(Boolean);
    const pickSQ=base=>{if(base===(doc.sqBase||''))return;const q=latestSQ(base);
      setDoc(d=>({...d,sqBase:base,...(q&&!d.project&&q.project?{project:q.project,projectNumber:q.projectNumber||''}:{})}));
      setItems(its=>its.map(i=>i.sqKey||i.sqSplit?{...i,sqKey:'',sqSplit:undefined}:i));};
    const pickProject=name=>{const proj=projects.find(p=>p.name===name);const q=latestSQ(doc.sqBase);const keep=!q||!name||q.project===name;
      setDoc(d=>({...d,project:name,projectNumber:proj?proj.number:'',...(keep?{}:{sqBase:''})}));if(!keep)setItems(its=>its.map(i=>i.sqKey||i.sqSplit?{...i,sqKey:'',sqSplit:undefined}:i));};
    const used=isQ&&(init.items||[]).filter(i=>srcLineState(i)==='quoted').map(i=>i.quotedIn&&i.quotedIn.number).filter((v,i,a)=>v&&a.indexOf(v)===i);
    const save=()=>{if(!(doc.number||'').trim()){showToast(isQ?tr('Enter the quote number'):tr('Enter the invoice number'));return;}onSave({...doc,number:doc.number.trim(),items});};
    return(<div className="content"><div className="fw doc-fw">
      <FormHeader parent={isQ?'source_quotes':'source_invoices'} onBack={_handleCancel} title={<>{doc.id?tr("Edit {0}",lbl):tr("New {0}",lbl)}</>}>
        <Btn v="bp bsm" onClick={save}>{tr("Save {0}",lbl)}</Btn>
      </FormHeader>
      {used&&used.length>0&&<div className="mt-banner">{tr("Lines of this quote are used in {0}. Changes here are not copied there.",used.join(', '))}</div>}
      {isQ&&doc.id&&(()=>{const l=projExpenses.filter(e=>e.srcqId===doc.id);return l.length>0&&<div className="mt-banner">{tr("Project expenses tagged with this quote: {0} · {1}",l.length,fmtCurTotals(curTotals(l.map(e=>[e.currency,e.amount]))))}</div>;})()}
      {!isQ&&doc.srcqNumber&&<div className="mt-banner">{tr("From sub-supplier quote {0}",doc.srcqNumber)}</div>}
      <div className="fc"><div className="fct">{tr("Document Details")}</div>
        <div className="fg g4">
          <Fld label={isQ?tr("Their Quote No *"):tr("Invoice No *")}><input value={doc.number||''} onChange={e=>set('number',e.target.value)} className="fi" placeholder={isQ?tr("as on the filed quote"):tr("as on the invoice")}/></Fld>
          <Fld label={tr("Date")}><input type="date" value={doc.date||''} onChange={e=>set('date',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Currency")}><select value={doc.currency||'TRY'} onChange={e=>set('currency',e.target.value)} className="fi">{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select></Fld>
          <div/>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Sub-supplier")}><select value={doc.supplierId||''} onChange={e=>{const c=srcPick.find(x=>x.id===e.target.value);setDoc(d=>({...d,supplierId:c?c.id:'',supplierCompany:c?(c.company||c.contact||''):d.supplierCompany}));}} className="fi">
            <option value="">{tr("— Select —")}</option>{srcPick.map(c=><option key={c.id} value={c.id}>{c.company||c.contact}</option>)}</select></Fld>
          <Fld label={tr("Company Name")}><input value={doc.supplierCompany||''} onChange={e=>setDoc(d=>({...d,supplierCompany:e.target.value,supplierId:''}))} className="fi"/></Fld>
        </div>
        {srcPick.length===0&&<div style={{fontSize:12,color:'var(--g500)',marginTop:6}}>{tr('Tip: add the supplier under Customers with the relationship "Sub-supplier" to pick it here.')}</div>}
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Project")}><select value={doc.project||''} onChange={e=>pickProject(e.target.value)} className="fi"><option value="">{tr("— None —")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.number?(p.number+' - '):''}{p.name}</option>)}</select></Fld>
          <Fld label={tr("Sales Quotation")}><select value={doc.sqBase||''} onChange={e=>pickSQ(e.target.value)} className="fi"><option value="">{tr("— None —")}</option>
            {sqChoices.map(q=><option key={sqBaseOf(q)} value={sqBaseOf(q)}>{q.number} · {(q.client&&(q.client.company||q.client.contact))||'—'}</option>)}</select></Fld>
        </div>
      </div>
      <div className="fc"><div className="st-fct-row"><div className="fct">{tr("Line Items")}</div>
          <div className="col-toggles"><span>{tr("Columns:")}</span>
            <label><input type="checkbox" checked={showBrand} onChange={e=>setShowBrand(e.target.checked)}/><span>{tr("Brand")}</span></label>
          </div>
        </div>
        {!doc.sqBase&&<div style={{fontSize:12,color:'var(--g500)',marginBottom:10}}>{tr("Select the sales quotation above to match each line to the customer's item.")}</div>}
        <ItemsEditor items={items} setItems={setItems} currency={doc.currency||'TRY'} match={doc.sqBase?{options:sqMatchOptions(doc.sqBase)}:undefined} totals={docTotals(doc,items)} vat={doc.vatOn?{def:doc.vatRate}:null} disc={doc.discOn?{def:doc.discRate}:null} brand={showBrand} multi split
          charge={{cats:chargeCats(),guess:guessCharge}}/>
        <div className="vat-row">
          <label className="st-check"><input type="checkbox" checked={!!doc.discOn} onChange={e=>set('discOn',e.target.checked)}/><span>{tr("Apply discount")}</span></label>
          {doc.discOn&&<label className="vat-rate"><span>{tr("Default discount rate")}</span><input value={doc.discRate||''} onChange={e=>set('discRate',e.target.value.replace(/[^\d.,]/g,''))} className="fi" inputMode="decimal" placeholder="0"/><span>%</span></label>}
          <label className="st-check"><input type="checkbox" checked={!!doc.vatOn} onChange={e=>set('vatOn',e.target.checked)}/><span>{tr("Apply VAT")}</span></label>
          {doc.vatOn&&<label className="vat-rate"><span>{tr("Default VAT rate")}</span><input value={doc.vatRate||''} onChange={e=>set('vatRate',e.target.value.replace(/[^\d.,]/g,''))} className="fi" inputMode="decimal" placeholder="0"/><span>%</span></label>}
        </div>
      </div>
      <div className="fc"><div className="fct">{tr("Notes")}</div>
        <Fld label={tr("Notes")}><textarea value={doc.notes||''} onChange={e=>set('notes',e.target.value)} rows={2} className="fi"/></Fld>
      </div>
      <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={save}>{tr("Save {0}",lbl)}</Btn></div>
    </div></div>);
  }

  // ── APPROXIMATE COSTS: list, form, Excel import / export ──
  function CostEstimatesList(){
    const[fs,setFs]=useState({q:'',s:'',p:''});
    const{sort,onSort}=useSort();
    const{pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    const ql=fs.q.trim().toLowerCase();
    const cust=d=>(d.client&&(d.client.company||d.client.contact))||'';
    const sqNo=d=>{const q=ceQuote(d);return q?q.number:'';};
    const filtered=costEsts.filter(d=>{
      if(ql&&![d.number,d.project,cust(d),sqNo(d),...(d.items||[]).map(i=>i.desc)].some(x=>(x||'').toLowerCase().includes(ql)))return false;
      if(fs.s&&ceState(d)!==fs.s)return false;
      if(fs.p&&d.project!==fs.p)return false;
      return true;
    });
    const sorted=sortRows(filtered,sort,{date:d=>d.date,no:d=>d.number,project:d=>d.project,customer:cust,items:d=>(d.items||[]).length,
      cost:d=>ceTotals(d.items).c,offer:d=>ceTotals(d.items).o,sq:sqNo,state:ceState});
    const projNames=[...new Set(costEsts.map(d=>d.project).filter(Boolean))];
    const open=d=>{setCur(d);go('cost_estimates_form');};
    const exportRows=list=>exportExcel([['Date','Number','Project','Customer','Currency','Items','Total Cost','Offer Total','Sales Quotation','Status'],
      ...list.map(d=>{const t=ceTotals(d.items);return[d.date,d.number,d.project||'',cust(d),d.currency,(d.items||[]).length,Math.round(t.c*100)/100,Math.round(t.o*100)/100,sqNo(d),CE_STATE[ceState(d)][0]];})],'approximate-costs');
    const bulk=useBulkSelect(sorted.map(d=>d.id));
    const picked=sorted.filter(d=>bulk.has(d.id));
    const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected documents?',picked.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;
      const ids=new Set(picked.map(d=>d.id));
      sCE(costEsts.filter(x=>!ids.has(x.id)));
      showToast(tr('{0} deleted',ids.size));
      bulk.clear();
    });
    return(<div className="content">
      <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={tr("Search number, project, customer or item...")}
        active={[fs.s,fs.p].filter(Boolean).length} onClear={()=>setFs(f=>({...f,s:'',p:''}))}
        onExport={()=>exportRows(sorted)}>
        <FilterField label={tr("Status")}><select value={fs.s} onChange={e=>setFs(f=>({...f,s:e.target.value}))}>
          <option value="">{tr("All")}</option>{Object.entries(CE_STATE).map(([k,[l]])=><option key={k} value={k}>{tr(l)}</option>)}
        </select></FilterField>
        <FilterField label={tr("Project")}><select value={fs.p} onChange={e=>setFs(f=>({...f,p:e.target.value}))}>
          <option value="">{tr("All")}</option>{projNames.map(p=><option key={p} value={p}>{p}</option>)}
        </select></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
      </BulkBar>
      {filtered.length===0?<div className="tcard"><div className="empty"><Ico n="calc" size={38}/>
        <div className="empty-t">{costEsts.length?tr("No items match the filter"):tr("No approximate costs yet")}</div>
        {!costEsts.length&&<div className="empty-s">{tr("Collect the purchase price of each item, add freight, customs and margin, then transfer the result to a sales quotation.")}</div>}</div></div>:(
        <div className="tcard"><table className="dt dt-fit" data-grow="4 5">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
            <SortTh k="no" sort={sort} onSort={onSort}>{tr("Number")}</SortTh>
            <SortTh k="project" sort={sort} onSort={onSort}>{tr("Project")}</SortTh>
            <SortTh k="customer" sort={sort} onSort={onSort}>{tr("Customer")}</SortTh>
            <SortTh k="items" sort={sort} onSort={onSort} className="tac">{tr("Items")}</SortTh>
            <SortTh k="cost" sort={sort} onSort={onSort} className="tar">{tr("Total Purchase")}</SortTh>
            <SortTh k="offer" sort={sort} onSort={onSort} className="tar">{tr("Offer Total")}</SortTh>
            <SortTh k="sq" sort={sort} onSort={onSort}>{tr("Sales Quotation")}</SortTh>
            <SortTh k="state" sort={sort} onSort={onSort} className="tac">{tr("Status")}</SortTh>
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(d=>{const t=ceTotals(d.items);const sym=CURR[d.currency]||'';return(
            <tr key={d.id} className={bulk.has(d.id)?'is-sel':''} style={{cursor:'pointer'}} tabIndex={0} onClick={()=>open(d)} onKeyDown={e=>{if(e.key==='Enter'&&e.target===e.currentTarget)open(d);}}>
              <SelTd bulk={bulk} id={d.id}/>
              <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(d.date)}</td>
              <td><span className="dn">{d.number||'—'}</span></td>
              <td style={{color:'var(--g500)',fontSize:12}}>{d.project||'—'}</td>
              <td style={{color:'var(--g800)'}}>{cust(d)||'—'}</td>
              <td className="tac">{(d.items||[]).length}</td>
              <td className="tar">{sym}{fmt(t.c)}</td>
              <td className="tar" style={{fontWeight:600}}>{sym}{fmt(t.o)}</td>
              <td>{sqNo(d)?<span className="mt-chip">{sqNo(d)}</span>:<span style={{color:'var(--g300)'}}>—</span>}</td>
              <td className="tac"><CeBadge s={ceState(d)}/></td>
            </tr>);})}</tbody>
        </table><Pagination total={sorted.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
    </div>);
  }

  // Spreadsheet headers for the item import, compared without case or Turkish letters ("Ürün Adı" → "urun adi").
  // Only the product name and quantity are required; the first matching column of each kind is used, except the
  // source, where every matching column (Web, Link…) is joined.
  const CE_IMPORT_MAP={
    desc:['urun adi','urun','adi','ad','urun ismi','malzeme','malzeme adi','description','desc','name','item name','item description','product','product name'],
    qty:['adet','miktar','qty','quantity'],
    unit:['birim','unit','units','uom','olcu birimi'],
    brand:['marka','brand'],
    model:['model'],
    category:['kategori','category','cat','grup','group'],
    cost:['birim fiyat','birim alis fiyati','birim alis','alis fiyati','alis','unit cost','unit price','price','cost','purchase price'],
    source:['kaynak','source','web','link','not','notes','note'],
  };
  const ceHdr=h=>String(h??'').toLocaleLowerCase('tr-TR').replace(/ı/g,'i').replace(/ş/g,'s').replace(/ğ/g,'g').replace(/ü/g,'u').replace(/ö/g,'o').replace(/ç/g,'c')
    .replace(/[*:]/g,'').replace(/\s+/g,' ').trim();
  const ceHdrKey=h=>{const n=ceHdr(h);if(!n)return null;
    for(const k in CE_IMPORT_MAP)if(CE_IMPORT_MAP[k].includes(n))return k;
    return/^(kaynak|source|web|link)\b/.test(n)?'source':null;};
  // Numbers as typed in Turkish or English sheets: 1.392,21 · 1,392.21 · 1392,21
  const ceParseNum=v=>{
    if(typeof v==='number')return v;
    let s=String(v??'').trim().replace(/[^\d.,-]/g,'');if(!s)return NaN;
    if(s.includes(',')&&s.includes('.'))s=s.lastIndexOf(',')>s.lastIndexOf('.')?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');
    else if(s.includes(','))s=s.replace(',','.');
    return parseFloat(s);
  };
  // rows: the sheet as arrays of cells → {rows, skipped, error}. The header row is searched in the first 20 rows,
  // so a title or merged group headers above it (as in the old cost sheets) do not get in the way.
  const ceReadSheet=(rows,rates)=>{
    let hi=-1,map=null;
    for(let r=0;r<Math.min(rows.length,20)&&hi<0;r++){
      const m=(rows[r]||[]).map(ceHdrKey);
      if(m.includes('desc')&&m.includes('qty')){hi=r;map=m;}
    }
    if(hi<0)return{error:tr('Could not find the "Product Name" and "Qty" columns. Use "Download Template" to get the expected headers.')};
    const col=k=>map.indexOf(k);
    const srcCols=map.map((k,i)=>k==='source'?i:-1).filter(i=>i>=0);
    const txt=v=>String(v??'').replace(/\s*\n\s*/g,' ').trim();
    const out=[],skipped=[];
    for(let r=hi+1;r<rows.length;r++){
      const row=rows[r]||[];
      if(row.every(c=>String(c??'').trim()===''))continue;
      const get=k=>col(k)>=0?row[col(k)]:'';
      const desc=txt(get('desc'));const qRaw=get('qty');
      // Rows without a name and quantity are totals or notes under the list
      if(!desc&&String(qRaw??'').trim()==='')continue;
      if(!desc){skipped.push({row:r+1,reason:tr('No product name')});continue;}
      const qty=ceParseNum(qRaw);
      if(!(qty>0)){skipped.push({row:r+1,reason:tr('Invalid quantity'),desc});continue;}
      const cost=ceParseNum(get('cost'));
      out.push({...ceLine(rates),desc,qty:String(qty),cost:isFinite(cost)?String(Math.round(cost*10000)/10000):'',
        unit:txt(get('unit')),brand:txt(get('brand')),model:txt(get('model')),category:txt(get('category')),
        source:srcCols.map(i=>String(row[i]??'').trim()).filter(Boolean).join('\n')});
    }
    return{rows:out,skipped};
  };
  // Report in the layout of the old cost sheet: product cost, freight, customs, margin & offer, then the source
  const exportCostEst=d=>ensureXLSX().then(()=>{
    const r2=v=>Math.round(v*100)/100;
    const rate=v=>ceBlank(v)?'':ceNum(v);
    const items=(d.items||[]).filter(i=>(i.desc||'').trim()||!ceBlank(i.cost));
    const T=ceTotals(items);
    const aoa=[
      ['Approximate Cost',d.number||'','','Date',d.date||'','','Project',d.project||'','','Customer',(d.client&&(d.client.company||d.client.contact))||'','','Currency',d.currency||''],
      [],
      ['PRODUCT COST','','','','','','','','','FREIGHT','','','CUSTOMS','','','MARGIN & OFFER','','','SOURCE'],
      ['No','Category','Product Name','Brand','Model','Unit','Qty','Unit Cost','Total Cost','Freight %','Unit Price','Total','Customs %','Unit Price','Total','Margin %','Offer Unit Price','Offer Total','Source'],
      ...items.map((it,i)=>{const x=ceCalc(it);return[i+1,it.category||'',it.desc||'',it.brand||'',it.model||'',it.unit||'',x.q,r2(x.c),r2(x.tc),rate(it.frt),r2(x.f),r2(x.tf),rate(it.cus),r2(x.g),r2(x.tg),rate(it.mar),x.o,r2(x.to),it.source||''];}),
      ['','','TOTAL','','','','','',r2(T.c),'','',r2(T.f),'','',r2(T.g),'','',r2(T.o),''],
      [],
      ['','','Freight cost',r2(T.f-T.c)],['','','Customs cost',r2(T.g-T.f)],['','','Profit',r2(T.o-T.g)],['','','Offer total',r2(T.o)],
    ];
    const ws=XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges']=[[0,8],[9,11],[12,14],[15,17]].map(([a,b])=>({s:{r:2,c:a},e:{r:2,c:b}}));
    ws['!cols']=[5,18,48,14,14,7,7,11,12,9,11,12,9,11,12,9,13,13,50].map(wch=>({wch}));
    // Money with thousands separators; No, Qty and the rates stay plain
    const plain=new Set([0,6,9,12,15]);
    Object.keys(ws).forEach(a=>{if(a[0]==='!')return;const c=ws[a];const p=XLSX.utils.decode_cell(a);
      if(c.t==='n'&&p.r>3&&!plain.has(p.c))c.z='#,##0.00';});
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Approximate Cost');
    XLSX.writeFile(wb,`approximate-cost-${(d.number||'draft').toLowerCase()}-${td()}.xlsx`);
  },libLoadFailed);
  const ceLinks=t=>(String(t||'').match(/(https?:\/\/[^\s]+|www\.[^\s]+)/gi)||[]);

  function CostEstimateForm({doc:init,onSave,onCancel,onTransfer,onDelete}){
    const[doc,setDoc]=useState(init);
    const[items,setItems]=useState(()=>init.items&&init.items.length?init.items:[ceLine(init.rates)]);
    const _initStr=useRef(JSON.stringify({...init,items}));
    const _isDirty=()=>JSON.stringify({...doc,items})!==_initStr.current;
    const state=ceState(doc);
    const locked=state==='locked';
    const linked=ceQuote(doc);
    const _handleCancel=()=>{if(!locked&&_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=()=>!locked&&_isDirty();
    const set=(k,v)=>setDoc(d=>({...d,[k]:v}));
    // A default rate also goes to lines that are still empty (e.g. the blank first line of a new estimate)
    const setRate=(k,v)=>{
      setDoc(d=>({...d,rates:{...(d.rates||{}),[k]:v}}));
      setItems(its=>its.map(i=>!(i.desc||'').trim()&&ceBlank(i.cost)?{...i,[k]:v}:i));
    };
    const si=(id,f,v)=>setItems(its=>its.map(i=>i.id===id?{...i,[f]:v}:i));
    const bulk=useBulkSelect(locked?[]:items.map(i=>i.id));
    const[rateDlg,setRateDlg]=useState(null); // {frt,cus,mar} for the ticked lines
    const[srcDlg,setSrcDlg]=useState(null);   // {id,text}
    const[imp,setImp]=useState(null);         // {file,rows,skipped}
    useEscape(()=>setRateDlg(null),!!rateDlg);
    useEscape(()=>setSrcDlg(null),!!srcDlg);
    useEscape(()=>setImp(null),!!imp);
    const fileRef=useRef();
    const sym=CURR[doc.currency]||'';
    const T=ceTotals(items);
    const named=items.filter(i=>(i.desc||'').trim());
    const missing=named.filter(ceIncomplete).length;
    const cats=[...new Set(items.map(i=>(i.category||'').trim()).filter(Boolean))];
    const custPick=customers.filter(c=>{const t=c.type||'customer';return t==='customer'||t==='both';});
    const pickCustomer=id=>{const c=custPick.find(x=>x.id===id);if(!c){set('clientId','');return;}
      setDoc(d=>({...d,clientId:c.id,client:{company:c.company||'',contact:c.contact||'',email:c.email||'',phone:c.phone||'',address:c.address||''}}));};
    const pickProject=name=>{const p=projects.find(x=>x.name===name);setDoc(d=>({...d,project:name,projectNumber:p?p.number||'':''}));};
    const addLine=()=>setItems(its=>[...its,ceLine(doc.rates)]);
    const rmLine=id=>setItems(its=>{const n=its.filter(i=>i.id!==id);return n.length?n:[ceLine(doc.rates)];});
    const delSel=()=>askGlobalConfirm(tr('Delete {0} selected lines?',bulk.chosen.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;
      const ids=new Set(bulk.chosen);setItems(its=>{const n=its.filter(i=>!ids.has(i.id));return n.length?n:[ceLine(doc.rates)];});bulk.clear();
    });
    const applyRates=()=>{
      const ids=new Set(bulk.chosen);
      const patch=Object.fromEntries(CE_RATES.filter(([k])=>!ceBlank(rateDlg[k])).map(([k])=>[k,String(rateDlg[k]).trim()]));
      if(!Object.keys(patch).length)return;
      setItems(its=>its.map(i=>ids.has(i.id)?{...i,...patch}:i));
      setRateDlg(null);bulk.clear();
    };
    const transfer=async()=>{
      if(!named.length){showToast(tr('Add at least one item with a product name'));return;}
      if(missing&&!(await askGlobalConfirm(tr('{0} item(s) have no purchase price or a rate left empty. Transfer anyway?',missing),{confirmLabel:tr('Transfer anyway')})))return;
      if(linked&&!(await askGlobalConfirm(tr('The draft quotation {0} will be updated with these items. Changes made to its items there will be replaced.',linked.number),{confirmLabel:tr('Update Quotation')})))return;
      onTransfer({...doc,items});
    };
    const del=async()=>{if(await askGlobalConfirm(tr('Delete this {0}?',tr('Approximate Cost').toLocaleLowerCase(LANG==='tr'?'tr-TR':'en-GB')),{confirmLabel:tr('Yes, Delete')}))onDelete(doc);};
    const handleFile=e=>{
      const file=e.target.files[0];e.target.value='';
      if(!file)return;
      const isCSV=file.name.toLowerCase().endsWith('.csv');
      const reader=new FileReader();
      reader.onload=evt=>{
        try{
          const wb=isCSV?XLSX.read(evt.target.result,{type:'string'}):XLSX.read(new Uint8Array(evt.target.result),{type:'array'});
          const rows=XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]],{header:1,defval:'',raw:true});
          const res=ceReadSheet(rows,doc.rates||{});
          if(res.error){uiAlert(res.error);return;}
          setImp({file:file.name,...res});
        }catch(err){console.error('Import error:',err);uiAlert(tr('Import error: ')+err.message);}
      };
      reader.onerror=()=>uiAlert(tr('Failed to read file'));
      ensureXLSX().then(()=>{if(isCSV)reader.readAsText(file);else reader.readAsArrayBuffer(file);},libLoadFailed);
    };
    const confirmImport=()=>{
      const keep=items.filter(i=>(i.desc||'').trim()||!ceBlank(i.cost));
      setItems([...keep,...imp.rows]);
      showToast(tr('{0} items imported',imp.rows.length));
      setImp(null);
    };
    const downloadTemplate=()=>exportExcel([['Category','Product Name','Brand','Model','Unit','Qty','Unit Cost','Source'],
      ['Microbiology','Vortex Mixer','IKA','Vortex 2','pcs',1,437.31,'https://www.example.com/product']],'approximate-cost-template');
    const lbl=tr('Approximate Cost');
    const colW=[...(locked?[]:[34]),34,280,110,110,100,64,68,104,80,80,80,104,116,150,...(locked?[]:[34])];
    const pin=locked?[0,34]:[34,68]; // left offsets of the pinned # and product name columns
    return(<div className="content"><div className="fw ce-fw">
      <FormHeader parent={'cost_estimates'} onBack={_handleCancel} title={<>{doc.id?tr("Edit {0}",lbl):tr("New {0}",lbl)}{doc.number&&<> — <span style={{color:'var(--gm-500)'}}>{doc.number}</span></>}</>} meta={<><CeBadge s={state}/></>}>
        <Btn v="bgh bsm" onClick={()=>exportCostEst({...doc,items})}><Ico n="export"/>{tr("Export to Excel")}</Btn>
        {doc.id&&!locked&&<Btn v="bgh bsm" onClick={del}><Ico n="trash"/>{tr("Delete")}</Btn>}
        {!locked&&<Btn v="bex bsm" onClick={transfer}><Ico n="convert"/>{linked?tr("Update Quotation {0}",linked.number):tr("Transfer to Quotation")}</Btn>}
        {!locked&&<Btn v="bp bsm" onClick={()=>onSave({...doc,items})}>{tr("Save {0}",lbl)}</Btn>}
      </FormHeader>
      {locked&&<div className="mt-banner">{tr("Transferred to {0}, which has been sent — this approximate cost can no longer be changed. Continue with revisions under Sales Quotations.",linked.number)}</div>}
      {state==='transferred'&&<div className="mt-banner">{tr("Transferred to the draft quotation {0}. After changing rates or items here, use \"Update Quotation\" to carry them over.",linked.number)}</div>}
      <div className="fc"><div className="fct">{tr("Details")}</div>
        <div className="fg g4">
          <Fld label={tr("Number")}><input value={doc.number||''} onChange={e=>set('number',e.target.value)} className="fi" readOnly={locked}/></Fld>
          <Fld label={tr("Date")}><input type="date" value={doc.date||''} onChange={e=>set('date',e.target.value)} className="fi" readOnly={locked}/></Fld>
          <Fld label={tr("Currency")}><select value={doc.currency||'GBP'} onChange={e=>set('currency',e.target.value)} className="fi" disabled={locked}>{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select></Fld>
          <Fld label={tr("Project")}><select value={doc.project||''} onChange={e=>pickProject(e.target.value)} className="fi" disabled={locked}><option value="">{tr("— None —")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.number?(p.number+' - '):''}{p.name}</option>)}</select></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Customer")}><select value={doc.clientId||''} onChange={e=>pickCustomer(e.target.value)} className="fi" disabled={locked}>
            <option value="">{tr("— Select —")}</option>{custPick.map(c=><option key={c.id} value={c.id}>{c.company||c.contact}</option>)}</select></Fld>
          <Fld label={tr("Company Name")}><input value={(doc.client&&doc.client.company)||''} onChange={e=>{const v=e.target.value;setDoc(d=>({...d,clientId:'',client:{...(d.client||{}),company:v}}));}} className="fi" readOnly={locked}/></Fld>
        </div>
      </div>
      {!locked&&<div className="fc"><div className="fct">{tr("Default Rates")}</div>
        <div className="fg g3">
          {CE_RATES.map(([k,l])=><Fld key={k} label={tr(l)}><input type="number" step="any" value={(doc.rates||{})[k]||''} onChange={e=>setRate(k,e.target.value)} className="fi" placeholder="0"/></Fld>)}
        </div>
        <div style={{fontSize:12,color:'var(--g500)',marginTop:8}}>{tr("New and imported lines start with these rates. To change lines already in the list, tick them and use \"Apply Rates\".")}</div>
      </div>}
      <div className="fc"><div className="fct">{tr("Line Items")}</div>
        {!locked&&<div className="lt-row"><div className="lt-left"/>
          <div className="ltools">
            {cats.length>0&&<select className="ce-catsel" value="" onChange={e=>{const c=e.target.value;if(c)bulk.add(items.filter(i=>(i.category||'').trim()===c).map(i=>i.id));}} aria-label={tr("Select by category")}>
              <option value="">{tr("Select by category…")}</option>{cats.map(c=><option key={c} value={c}>{c}</option>)}</select>}
            <button className="lt-btn" onClick={downloadTemplate}><Ico n="dl" size={13}/>{tr("Download Template")}</button>
            <button className="lt-btn" onClick={()=>fileRef.current&&fileRef.current.click()}><Ico n="upload" size={13}/>{tr("Import Excel/CSV")}</button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{display:'none'}} onChange={handleFile}/>
          </div>
        </div>}
        {!locked&&<BulkBar bulk={bulk}>
          <BulkBtn icon="percent" onClick={()=>setRateDlg({frt:'',cus:'',mar:''})}>{tr("Apply Rates")}</BulkBtn>
          <BulkBtn icon="trash" danger onClick={delSel}>{tr("Delete")}</BulkBtn>
        </BulkBar>}
        {missing>0&&<div className="ce-warn"><Ico n="warn" size={13}/>{tr("{0} item(s) have no purchase price or a rate left empty (marked rows).",missing)}</div>}
        <div className="iw ce-scroll">
          {/* Fixed column widths (the table scrolls sideways); tick box, # and product name stay pinned on the left */}
          <table className="ie" style={{width:colW.reduce((a,b)=>a+b,0)}}>
            <colgroup>{colW.map((w,i)=><col key={i} style={{width:w}}/>)}</colgroup>
            <thead><tr>
              {!locked&&<SelTh bulk={bulk}/>}
              <th className="ce-stk" style={{left:pin[0]}}>#</th>
              <th className="ce-stk ce-stk-end" style={{left:pin[1],textAlign:'left'}}>{tr("Product Name")}</th>
              <th style={{textAlign:'left'}}>{tr("Category")}</th>
              <th style={{textAlign:'left'}}>{tr("Brand")}</th>
              <th style={{textAlign:'left'}}>{tr("Model")}</th>
              <th style={{textAlign:'left'}}>{tr("Unit")}</th>
              <th style={{textAlign:'right'}}>{tr("Qty")}</th>
              <th style={{textAlign:'right'}}>{tr("Unit Cost")}</th>
              {CE_RATES.map(([k,l])=><th key={k} style={{textAlign:'right'}}>{tr(l)}</th>)}
              <th style={{textAlign:'right'}}>{tr("Offer Unit Price")}</th>
              <th style={{textAlign:'right'}}>{tr("Offer Total")}</th>
              <th style={{textAlign:'left'}}>{tr("Source")}</th>
              {!locked&&<th></th>}
            </tr></thead>
            <tbody onKeyDown={locked?undefined:onLineEnter(items,setItems,()=>ceLine(doc.rates))}>{items.map((it,idx)=>{
              const x=ceCalc(it);
              const miss=(it.desc||'').trim()&&ceIncomplete(it);
              const empty=k=>miss&&ceBlank(it[k])?'ce-empty':'';
              const sub={frt:x.f,cus:x.g};
              const first=(it.source||'').split('\n').find(s=>s.trim())||'';
              return(<tr key={it.id} data-line={it.id} className={(miss?'ce-miss ':'')+(bulk.has(it.id)?'is-sel':'')}>
                {!locked&&<SelTd bulk={bulk} id={it.id}/>}
                <td className="ce-no ce-stk" style={{left:pin[0]}}>{idx+1}</td>
                <td className="ce-stk ce-stk-end" style={{left:pin[1]}}><LineText value={it.desc||''} onChange={e=>si(it.id,'desc',e.target.value)} placeholder={locked?'':tr("Product name...")} readOnly={locked}/></td>
                <td><input value={it.category||''} onChange={e=>si(it.id,'category',e.target.value)} placeholder={locked?'':tr("Category...")} readOnly={locked}/></td>
                <td><input value={it.brand||''} onChange={e=>si(it.id,'brand',e.target.value)} placeholder={locked?'':tr("Brand...")} readOnly={locked}/></td>
                <td><input value={it.model||''} onChange={e=>si(it.id,'model',e.target.value)} placeholder={locked?'':tr("Model...")} readOnly={locked}/></td>
                <td><input value={it.unit||''} onChange={e=>si(it.id,'unit',e.target.value)} placeholder={locked?'':'pcs'} readOnly={locked}/></td>
                <td><input type="number" value={it.qty||''} onChange={e=>si(it.id,'qty',e.target.value)} min="0" step="any" style={{textAlign:'right'}} readOnly={locked}/></td>
                <td><input type="number" value={it.cost||''} onChange={e=>si(it.id,'cost',e.target.value)} min="0" step="any" placeholder={locked?'':'0.00'} style={{textAlign:'right'}} readOnly={locked} className={empty('cost')}/></td>
                {CE_RATES.map(([k])=><td key={k}>
                  <input type="number" value={it[k]??''} onChange={e=>si(it.id,k,e.target.value)} step="any" placeholder={locked?'':'—'} style={{textAlign:'right'}} readOnly={locked} className={empty(k)} aria-label={tr(CE_RATES.find(r=>r[0]===k)[1])}/>
                  {sub[k]!=null&&!ceBlank(it.cost)&&<div className="ce-sub">{sym}{fmt(sub[k])}</div>}
                </td>)}
                <td className="lt">{sym}{fmt(x.o)}</td>
                <td className="lt">{sym}{fmt(x.to)}</td>
                <td>{locked&&!it.source?<span className="ce-src-add" style={{padding:'0 8px'}}>—</span>:
                  <button className="ce-src" onClick={()=>setSrcDlg({id:it.id,text:it.source||''})} title={it.source||''}>
                    {first?<>{ceLinks(it.source).length>0&&<Ico n="link" size={12}/>}<span>{first}</span></>:<span className="ce-src-add">{tr("+ Add")}</span>}
                  </button>}</td>
                {!locked&&<td style={{textAlign:'center'}}><button className="dlb" onClick={()=>rmLine(it.id)} aria-label={tr("Remove")}>×</button></td>}
              </tr>);})}</tbody>
          </table>
        </div>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:12,flexWrap:'wrap'}}>
          {!locked?<Btn v="bgh bsm" onClick={addLine}><Ico n="plus"/>{tr("Add Line")}</Btn>:<div/>}
          <div className="totbox"><span className="totlbl">{tr("Offer Total")}</span><span className="totamt">{sym}{fmt(T.o)}</span></div>
        </div>
      </div>
      <div className="ce-sum">
        {[[tr('Total Purchase'),T.c],[tr('Freight Cost'),T.f-T.c],[tr('Customs Cost'),T.g-T.f],[tr('Landed Cost'),T.g],[tr('Profit'),T.o-T.g],[tr('Offer Total'),T.o,true]].map(([l,v,hl])=>(
          <div key={l} className={'mt-sum-c'+(hl?' ce-hl':'')}><div className="mt-sum-l">{l}</div><div className="mt-sum-v">{sym}{fmt(v)}</div></div>))}
      </div>
      <div className="fc"><div className="fct">{tr("Notes")}</div>
        <Fld label={tr("Notes")}><textarea value={doc.notes||''} onChange={e=>set('notes',e.target.value)} rows={2} className="fi" readOnly={locked}/></Fld>
      </div>
      {!locked&&<div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={()=>onSave({...doc,items})}>{tr("Save {0}",lbl)}</Btn></div>}

      {rateDlg&&<div className="mt-overlay" onClick={()=>setRateDlg(null)}>
        <div className="mt-dialog" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
          <div className="mt-dialog-h">
            <div><div className="mt-dialog-k">{tr("Apply Rates")}</div><div className="mt-dialog-t">{tr("{0} selected",bulk.chosen.length)}</div></div>
            <button className="ab" onClick={()=>setRateDlg(null)} aria-label={tr("Close")}><Ico n="x"/></button>
          </div>
          <div className="mt-dialog-b">
            <div className="fg g3">
              {CE_RATES.map(([k,l],i)=><Fld key={k} label={tr(l)}><input type="number" step="any" className="fi" value={rateDlg[k]} autoFocus={i===0}
                onChange={e=>{const v=e.target.value;setRateDlg(r=>({...r,[k]:v}));}} onKeyDown={e=>{if(e.key==='Enter')applyRates();}} placeholder={tr("unchanged")}/></Fld>)}
            </div>
            <div style={{fontSize:12,color:'var(--g500)',marginTop:4}}>{tr("Leave a field empty to keep the rate the lines already have.")}</div>
          </div>
          <div className="mt-dialog-f">
            <Btn v="bgh bsm" onClick={()=>setRateDlg(null)}>{tr("Cancel")}</Btn>
            <Btn v="bp bsm" disabled={CE_RATES.every(([k])=>ceBlank(rateDlg[k]))} onClick={applyRates}>{tr("Apply to {0} line(s)",bulk.chosen.length)}</Btn>
          </div>
        </div>
      </div>}

      {srcDlg&&(()=>{const it=items.find(i=>i.id===srcDlg.id);const links=ceLinks(srcDlg.text);return(<div className="mt-overlay" onClick={()=>setSrcDlg(null)}>
        <div className="mt-dialog" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
          <div className="mt-dialog-h">
            <div><div className="mt-dialog-k">{tr("Source")}</div><div className="mt-dialog-t">{(it&&it.desc)||'—'}</div></div>
            <button className="ab" onClick={()=>setSrcDlg(null)} aria-label={tr("Close")}><Ico n="x"/></button>
          </div>
          <div className="mt-dialog-b">
            <textarea className="fi" rows={7} value={srcDlg.text} readOnly={locked} autoFocus={!locked} onChange={e=>{const v=e.target.value;setSrcDlg(s=>({...s,text:v}));}}
              placeholder={tr("Where the price comes from: website, supplier quote, phone call… Paste links, add notes.")}/>
            {links.length>0&&<div className="ce-links">{links.map((u,i)=><a key={i} href={/^www\./i.test(u)?'https://'+u:u} target="_blank" rel="noopener noreferrer"><Ico n="link" size={12}/> {u}</a>)}</div>}
          </div>
          <div className="mt-dialog-f">
            {locked?<Btn v="bgh bsm" onClick={()=>setSrcDlg(null)}>{tr("Close")}</Btn>:<>
              <Btn v="bgh bsm" onClick={()=>setSrcDlg(null)}>{tr("Cancel")}</Btn>
              <Btn v="bp bsm" onClick={()=>{si(srcDlg.id,'source',srcDlg.text.trim());setSrcDlg(null);}}>{tr("Save")}</Btn></>}
          </div>
        </div>
      </div>);})()}

      {imp&&<div className="mt-overlay" onClick={()=>setImp(null)}>
        <div className="mt-dialog mt-dialog-lg" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
          <div className="mt-dialog-h">
            <div><div className="mt-dialog-k">{tr("Import Excel/CSV")}</div><div className="mt-dialog-t">{imp.file}</div></div>
            <button className="ab" onClick={()=>setImp(null)} aria-label={tr("Close")}><Ico n="x"/></button>
          </div>
          <div className="mt-dialog-b">
            <div style={{fontSize:13,color:'var(--g700)'}}>{tr("{0} item(s) read",imp.rows.length)}{imp.skipped.length>0&&<> · <span style={{color:'var(--amber)',fontWeight:600}}>{tr("{0} row(s) skipped",imp.skipped.length)}</span></>}</div>
            {imp.skipped.length>0&&<div className="ce-skip">{imp.skipped.map(s=><div key={s.row}>{tr("Row {0}",s.row)}: {s.reason}{s.desc?' — '+s.desc:''}</div>)}</div>}
            {imp.rows.length>0&&<div className="iw" style={{marginTop:6}}><table className="dt dt-fit" data-grow="2">
              <thead><tr><th>#</th><th>{tr("Product Name")}</th><th className="tar">{tr("Qty")}</th><th>{tr("Unit")}</th><th className="tar">{tr("Unit Cost")}</th></tr></thead>
              <tbody>{imp.rows.map((r,i)=><tr key={r.id}><td style={{color:'var(--g400)'}}>{i+1}</td><td>{r.desc}</td><td className="tar">{r.qty}</td><td>{r.unit||'—'}</td><td className="tar">{r.cost?fmt(+r.cost):'—'}</td></tr>)}</tbody>
            </table></div>}
          </div>
          <div className="mt-dialog-f">
            <Btn v="bgh bsm" onClick={()=>setImp(null)}>{tr("Cancel")}</Btn>
            <Btn v="bp bsm" disabled={!imp.rows.length} onClick={confirmImport}>{tr("Add {0} item(s)",imp.rows.length)}</Btn>
          </div>
        </div>
      </div>}
    </div></div>);
  }

  // Projects with detail view
  function ProjectsList(){
    const[fs,setFs]=useState({q:'',s:''});
    const{sort,onSort}=useSort('number','asc');
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify({fs,sort}));
    const rows=projects.map(p=>{
      const inv=salesInvoices.filter(d=>d.project===p.name);
      return{p,inv:inv.length,revenue:curTotals(inv.map(d=>[d.currency,dt(d.items)])),
        pos:purchaseOrders.filter(d=>d.project===p.name).length,exps:[...expenses,...invoiceCharges,...srcCharges.filter(e=>!e.expected)].filter(d=>d.project===p.name).length};
    });
    const ql=fs.q.toLowerCase();
    const f=rows.filter(({p})=>(!ql||[p.number,p.name,p.client].some(x=>(x||'').toLowerCase().includes(ql)))&&(!fs.s||(p.status||'active')===fs.s));
    const sorted=sortRows(f,sort,{number:r=>r.p.number,name:r=>r.p.name,client:r=>r.p.client,status:r=>r.p.status||'active',inv:r=>r.inv,pos:r=>r.pos,exps:r=>r.exps});
    const open=p=>{setCur(p);go('proj_detail');};
    return(<div className="content">
      <ListTools q={fs.q} onQ={v=>setFs(x=>({...x,q:v}))} placeholder={tr("Search project, customer...")} active={fs.s?1:0} onClear={()=>setFs(x=>({...x,s:''}))}>
        <FilterField label={tr("Status")}><select value={fs.s} onChange={e=>setFs(x=>({...x,s:e.target.value}))}>
          <option value="">{tr("All Statuses")}</option>
          {['active','completed','on-hold','cancelled'].map(s=><option key={s} value={s}>{SM[s].l}</option>)}
        </select></FilterField>
      </ListTools>
      {f.length===0?<div className="tcard"><div className="empty"><Ico n="project" size={38}/><div className="empty-t">{tr("No projects yet")}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit">
          <thead><tr>
            <SortTh k="number" sort={sort} onSort={onSort}>{tr("Project No")}</SortTh>
            <SortTh k="name" sort={sort} onSort={onSort} className="fit-grow">{tr("Project Name")}</SortTh>
            <SortTh k="client" sort={sort} onSort={onSort}>{tr("Client")}</SortTh>
            <SortTh k="status" sort={sort} onSort={onSort}>{tr("Status")}</SortTh>
            <SortTh k="inv" sort={sort} onSort={onSort} className="tar">{tr("Invoices")}</SortTh>
            <SortTh k="pos" sort={sort} onSort={onSort} className="tar">{tr("Orders")}</SortTh>
            <SortTh k="exps" sort={sort} onSort={onSort} className="tar">{tr("Expenses")}</SortTh>
            <th>{tr("Actions")}</th>
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(({p,inv,revenue,pos,exps})=>
            <tr key={p.id} style={{cursor:'pointer'}} onClick={()=>open(p)}>
              <td>{p.number?<span className="dn">{p.number}</span>:'—'}</td>
              <td className="fit-grow" style={{fontWeight:600,color:'var(--g900)'}}>{p.name||'—'}</td>
              <td><div className="fit-box fb-md">{p.client||'—'}</div></td>
              <td><Badge s={p.status||'active'}/></td>
              <td className="tar">{inv?<>{inv} · <span style={{fontWeight:600,color:'var(--g900)'}}>{fmtCurTotals(revenue,'')}</span></>:<span style={{color:'var(--g400)'}}>0</span>}</td>
              <td className="tar" style={{color:pos?'var(--g800)':'var(--g400)'}}>{pos}</td>
              <td className="tar" style={{color:exps?'var(--g800)':'var(--g400)'}}>{exps}</td>
              <td><div className="aw">
                <button className="ab" onClick={e=>{e.stopPropagation();setCur(p);go('proj_form');}} title={tr("Edit")}><Ico n="edit"/></button>
                <button className="ab danger" onClick={e=>{e.stopPropagation();askConfirm(tr("Delete \"{0}\"?", p.name),()=>{sProj(projects.filter(x=>x.id!==p.id));showToast(tr('Deleted'));});}} title={tr("Delete")}><Ico n="trash"/></button>
              </div></td>
            </tr>
          )}</tbody>
        </table><Pagination total={sorted.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
    </div>);
  }

  // Supplies of a project: a received quote, the PO made from it and that PO's received invoice form one chain;
  // its latest document (invoice, else PO, else quote) is the one shown and edited
  const procChains=projName=>{
    const chains=[];
    purchaseQuotes.filter(d=>d.project===projName).forEach(q=>{const o=purchaseOrders.find(p=>p.pqId===q.id)||null;chains.push({pq:q,po:o,ri:(o&&receivedInvoices.find(r=>r.poId===o.id))||null});});
    purchaseOrders.filter(o=>o.project===projName&&!chains.some(c=>c.po&&c.po.id===o.id)).forEach(o=>chains.push({pq:null,po:o,ri:receivedInvoices.find(r=>r.poId===o.id)||null}));
    receivedInvoices.filter(r=>r.project===projName&&!chains.some(c=>c.ri&&c.ri.id===r.id)).forEach(r=>chains.push({pq:null,po:null,ri:r}));
    return chains.map(c=>({...c,lead:c.ri||c.po||c.pq,kind:c.ri?'ri':c.po?'po':'pq'}));
  };
  // Unmatches one supplier line; the other parts matched to its customer line stay
  const unmatchLine=(chain,itemId,base)=>{
    const key=((chain.lead.items||[]).find(x=>x.id===itemId)||{}).sqKey;
    if(key)setCustomerLineMatches([chain],base,key,
      new Set((chain.lead.items||[]).filter(x=>x.id!==itemId&&x.sqKey===key).map(x=>chain.lead.id+'|'+x.id)),'Match removed');
  };
  // Points exactly the chosen supplier lines ('docId|itemId') at one customer line; several lines of a document may
  // point at the same customer line (the parts of a set). Lines left out that pointed at it are unmatched.
  const setCustomerLineMatches=(chains,base,key,chosen,msg)=>{
    let lists={pq:purchaseQuotes,po:purchaseOrders,ri:receivedInvoices};
    chains.forEach(c=>{
      const mine=c.lead.sqBase===base;
      const items=(c.lead.items||[]).map(x=>chosen.has(c.lead.id+'|'+x.id)?{...x,sqKey:key}:(mine&&x.sqKey===key?{...x,sqKey:''}:x));
      if(items.every((x,i)=>x===c.lead.items[i]))return;
      const lead={...c.lead,sqBase:base,items};
      lists={...lists,[c.kind]:upsert(lists[c.kind],lead)};
      lists=syncMatchChain(c.kind,lead,lists);
    });
    commitProc(lists);
    showToast(tr(msg||(chosen.size?'Matched ✓':'Match removed')));
  };
  const chainDocs=c=>[c.pq&&[tr('RQ'),c.pq.number],c.po&&[tr('PO'),c.po.number],c.ri&&[tr('INV'),c.ri.number]].filter(Boolean);
  const DocChips=({c})=><span style={{display:'inline-flex',gap:4,flexWrap:'wrap'}}>{chainDocs(c).map(([k,n])=><span key={k} className="mt-chip">{n?`${k} ${n}`:k}</span>)}</span>;
  // Customer lines of a project's sales quotations (latest revision of each) with the supplier lines matched to them
  const projMatching=projName=>{
    const chains=procChains(projName);
    const linesFor=(base,key)=>chains.filter(c=>c.lead.sqBase===base).flatMap(c=>(c.lead.items||[]).filter(it=>it.sqKey===key).map(it=>({c,it})));
    const groups=[...new Set(salesQuotes.filter(q=>q.project===projName).map(sqBaseOf))].map(latestSQ).filter(Boolean)
      .map(q=>({q,base:sqBaseOf(q),rows:(q.items||[]).map((it,i)=>({it,i,key:sqItemKey(it),lines:linesFor(sqBaseOf(q),sqItemKey(it))}))}));
    // A customer line matched on a received quote more often than on the order / invoice made from it (lines added or
    // split on the quote afterwards): the page reads the latest document, so it is pointed out
    const gapsFor=(base,key)=>chains.filter(c=>c.pq&&c.lead!==c.pq&&c.pq.sqBase===base).filter(c=>(c.pq.items||[]).filter(it=>it.sqKey===key).length>(c.lead.items||[]).filter(it=>it.sqKey===key).length)
      .map(c=>({c,label:(c.kind==='ri'?tr('INV'):tr('PO'))+' '+(c.lead.number||'')}));
    groups.forEach(g=>g.rows.forEach(r=>{r.gaps=gapsFor(g.base,r.key);}));
    const all=groups.flatMap(g=>g.rows);
    return{chains,groups,total:all.length,done:all.filter(r=>r.lines.length).length};
  };
  // Kept outside the page so its search and filter survive the re-render that follows each match
  const matchFilterRef=useRef({q:'',show:'',tab:'match'});
  // Money along one customer line's supply chain, in the quotation currency. A line bought from a group company costs the
  // group its source price; one bought directly costs what Green Med paid. Margins stay null when a needed figure is
  // missing (no match, no source price or rate) or a supplier invoiced in another currency than the quotation.
  const lineEconomics=(q,row)=>{
    const sale=+(row.it.qty||0)*+(row.it.price||0);
    const qc=q.currency||'GBP';
    if(!row.lines.length)return{sale,matched:false};
    if(row.lines.some(({c})=>(c.lead.currency||'GBP')!==qc))return{sale,matched:true,otherCur:true};
    let buy=0,groupCost=0,coMargin=0,hasGroup=false,complete=true;
    row.lines.forEach(({c,it:s})=>{
      const amt=+(s.qty||0)*+(s.price||0);buy+=amt;
      if(isGroupDoc(c.lead)){hasGroup=true;const u=srcInDocCur(c.lead,s);if(u==null){complete=false;return;}const src=+(s.qty||0)*u;groupCost+=src;coMargin+=amt-src;}
      else groupCost+=amt;
    });
    return{sale,matched:true,buy,gm:sale-buy,hasGroup,groupCost:complete?groupCost:null,co:hasGroup&&complete?coMargin:null,group:complete?sale-groupCost:null};
  };

  // Item Matching page of a project (opened from the project detail header)
  function ItemMatching({project}){
    const[pick,setPick]=useState(null); // customer line being matched: {base,key,label}
    const[sel,setSel]=useState(()=>new Set()); // supplier lines ('docId|itemId') ticked in the dialog
    const[f,setF]=useState(matchFilterRef.current);
    const[openBlocks,setOpenBlocks]=useState(()=>new Set()); // supply chain blocks with their lines listed
    const toggleBlock=k=>setOpenBlocks(s=>{const n=new Set(s);if(n.has(k))n.delete(k);else n.add(k);return n;});
    const tab=f.tab||'match';
    const setFilter=p=>{const n={...f,...p};matchFilterRef.current=n;setF(n);};
    useEscape(()=>setPick(null),!!pick);
    const{chains,groups,total,done}=projMatching(project.name);
    const cands=pick?chains.filter(c=>!c.lead.sqBase||c.lead.sqBase===pick.base).flatMap(c=>(c.lead.items||[]).filter(it=>!isCharge(it)).map(it=>({c,it}))):[];
    // The dialog opens with the lines already matched to the customer line ticked
    const matchedNow=p=>new Set(chains.filter(c=>c.lead.sqBase===p.base).flatMap(c=>(c.lead.items||[]).filter(it=>it.sqKey===p.key).map(it=>c.lead.id+'|'+it.id)));
    const openPick=p=>{setSel(matchedNow(p));setPick(p);};
    const toggleSel=v=>setSel(s=>{const n=new Set(s);if(n.has(v))n.delete(v);else n.add(v);return n;});
    const selChanged=pick?(()=>{const was=matchedNow(pick);return was.size!==sel.size||[...sel].some(v=>!was.has(v));})():false;
    const lineNo=(base,key)=>{const q=latestSQ(base);const i=q?(q.items||[]).findIndex(x=>sqItemKey(x)===key):-1;return i<0?null:'#'+(i+1);};
    const ql=f.q.trim().toLowerCase();
    // Excel of the open tab with the current search/filter: one row per supplier line (Matching) or per customer
    // line (Supply Chain & Margins); amounts are written as numbers so they can be summed in Excel
    const exportMatching=()=>{
      const docNo=c=>chainDocs(c).map(([k,n])=>n?k+' '+n:k).join(' · ');
      const slug=(project.number||project.name||'project').toLowerCase().replace(/[^a-z0-9]+/g,'-');
      const num=v=>v==null?'':Math.round(v*100)/100;
      if(tab==='chain'){
        const head=['Quotation','#','Customer Item','Qty','Unit','Sale Currency','Sale','Bought From','Green Med Cost','Sub-supplier','Sub-supplier Doc No','Sub-supplier Invoice No','Sub-supplier Currency','Sub-supplier Cost','Sub-supplier Cost (sale currency)','Green Med Margin','Group Co. Margin','Group Margin','Ship Date','Incoterm','Carrier','AWB / BL No','Customs Declaration (GÇB) No'];
        const rows=groups.flatMap(({q,rows})=>rows.filter(visible).map(r=>{
          const e=lineEconomics(q,r);const L=r.lines;const join=fn=>L.map(fn).filter(Boolean).join('; ');
          const grp=L.filter(({c})=>isGroupDoc(c.lead));
          const srcCurs=[...new Set(grp.map(({c,it})=>lineCur(c.lead,it)))];
          const srcTot=grp.length&&srcCurs.length===1&&grp.every(({c,it})=>+it.srcPrice)?grp.reduce((s,{it})=>s+(+(it.qty||0))*(+it.srcPrice),0):null;
          const srcConv=grp.length?grp.reduce((s,{c,it})=>{const u=srcInDocCur(c.lead,it);return s==null||u==null?null:s+(+(it.qty||0))*u;},0):null;
          const sh=fn=>join(({c})=>c.po&&c.po.shipment&&c.po.shipment[fn]);
          return[q.number,r.i+1,sqLineText(r.it),+(r.it.qty||0),r.it.unit||'',q.currency||'GBP',num(e.sale),join(({c})=>c.lead.supplierCompany),num(e.buy),
            join(({it})=>it.srcSupplier),join(({it})=>it.srcDocNo),join(({it})=>{const inv=it.srcq&&srcInvoiceOf(it.srcq.lineId);return inv&&inv.number;}),srcCurs.join('; '),num(srcTot),num(srcConv),num(e.gm),num(e.co),num(e.group),
            sh('date'),sh('incoterm'),sh('carrier'),sh('awb'),sh('gcb')];
        }));
        exportExcel([head,...rows],`supply-chain-${slug}`);return;
      }
      const head=['Quotation','#','Supplier','Customer Item','Sub-supplier','Supplier Item','Qty','Unit','Sale Price','Sale Currency','Purchase Price','Purchase Currency','Documents'];
      const rows=groups.flatMap(({q,rows})=>rows.filter(visible).flatMap(r=>{
        const base=[q.number,r.i+1];const sale=[+(r.it.qty||0),r.it.unit||'',+(r.it.price||0),q.currency||'GBP'];
        if(!r.lines.length)return[[...base,'Not matched',sqLineText(r.it),'','',...sale,'','','']];
        return r.lines.map(({c,it:s})=>[...base,c.lead.supplierCompany||'',sqLineText(r.it),s.srcSupplier||'',s.desc||s.item||'',...sale,+(s.price||0),c.lead.currency||'GBP',docNo(c)]);
      }));
      exportExcel([head,...rows],`item-matching-${slug}`);
    };
    const money=(cur,v)=>v==null?<span style={{color:'var(--g300)'}}>—</span>:<span style={{color:v<0?'var(--red)':undefined}}>{v<0?'-':''}{CURR[cur]||''}{fmt(Math.abs(v))}</span>;
    // A price in red with the loss on hover, when the link of the chain it closes loses money
    const lossAmt=(cur,v)=>'-'+(CURR[cur]||'')+fmt(Math.abs(v));
    const lossProps=(loss,label)=>loss?{className:'mt-loss',title:label}:{};
    // Supply chain blocks: a customer line's supplier lines grouped by document and, for a group company, by sub-supplier
    // source, so the same supplier, sub-supplier and shipment show once with the amounts summed. Blocks of one order
    // sit together, its shipment cell spanning them
    const chainBlocks=r=>{
      const m=new Map();
      r.lines.forEach(l=>{const{c,it:s}=l;const k=c.lead.id+(isGroupDoc(c.lead)?'|'+[s.srcSupplier||'',s.srcDocNo||'',lineCur(c.lead,s)].join('|'):'');
        if(!m.has(k))m.set(k,{k:r.key+'|'+k,c,ship:c.po?c.po.id:'doc|'+c.lead.id,lines:[]});m.get(k).lines.push(l);});
      const bs=[...m.values()],order=[...new Set(bs.map(b=>b.ship))];
      return bs.sort((a,b)=>order.indexOf(a.ship)-order.indexOf(b.ship));
    };
    // The four supplier cells of a block: supplier, purchase price, sub-supplier, sub-supplier price. The purchase price
    // is red when the customer line as a whole sells below what Green Med paid (e: the line's economics); the
    // sub-supplier price, converted to the document currency, is red when it is above what the group company sold for
    const chainCells=(b,e,qc)=>{const{c,lines}=b;const on=openBlocks.has(b.k),dc=c.lead.currency||'GBP',g=isGroupDoc(c.lead);
      const buy=lines.reduce((t,{it:s})=>t+(+(s.qty||0))*(+(s.price||0)),0);
      const cells={
        sup:<><b>{c.lead.supplierCompany||'—'}</b>{g&&<span className="mt-tag ok" style={{marginLeft:5}}>{tr("Group")}</span>}
          {lines.length>1&&<div><button type="button" className={'mt-more'+(on?' on':'')} aria-expanded={on} onClick={()=>toggleBlock(b.k)}>{tr("{0} items",lines.length)}<Ico n="chevDown" size={12}/></button></div>}</>,
        buy:<span {...lossProps(e.gm!=null&&e.gm<0,tr('Green Med loss: {0}',lossAmt(qc,e.gm)))}>{CURR[dc]||''}{fmt(buy)}</span>,
        src:<span style={{color:'var(--g400)'}}>{tr("direct purchase")}</span>,src$:null};
      if(!g)return cells;
      const s0=lines[0].it,sc=lineCur(c.lead,s0);
      const priced=lines.filter(({it:s})=>+s.srcPrice);
      const tot=priced.reduce((t,{it:s})=>t+(+(s.qty||0))*(+s.srcPrice),0);
      const conv=priced.map(({it:s})=>{const u=srcInDocCur(c.lead,s);return u==null?null:(+(s.qty||0))*u;});
      const noRate=conv.some(v=>v==null),convTot=conv.reduce((a,v)=>a+(v||0),0);
      const loss=priced.length===lines.length&&!noRate&&convTot>buy+0.005;
      const invs=[...new Set(lines.map(({it:s})=>{const inv=s.srcq&&srcInvoiceOf(s.srcq.lineId);return inv&&inv.number;}).filter(Boolean))];
      const refs=[s0.srcDocNo,...invs.map(n=>tr('Invoice {0}',n))].filter(Boolean);
      cells.src=<>{s0.srcSupplier?<b>{s0.srcSupplier}</b>:<span className="mt-none">{tr("Sub-supplier missing")}</span>}
        {refs.length>0&&<div className="mt-ship">{refs.map(x=><span key={x}>{x}</span>)}</div>}</>;
      cells.src$=priced.length?<><span {...lossProps(loss,tr('Group company loss: {0}',lossAmt(dc,buy-convTot)))}>{CURR[sc]||''}{fmt(tot)}</span>
          {!noRate&&sc!==dc&&<div className="mt-line-a">≈ {CURR[dc]||''}{fmt(convTot)}</div>}
          {noRate&&<div className="mt-none">{tr("rate missing")}</div>}
          {priced.length<lines.length&&<div className="mt-none">{tr("no price on {0} items",lines.length-priced.length)}</div>}</>
        :<span style={{color:'var(--g300)'}}>—</span>;
      return cells;
    };
    // The same four cells for one line of an opened block
    const chainLineCells=(b,{c,it:s})=>{const g=isGroupDoc(c.lead),sc=lineCur(c.lead,s),dc=c.lead.currency||'GBP',u=g?srcInDocCur(c.lead,s):null;
      const buy=+(s.qty||0)*+(s.price||0),loss=u!=null&&+(s.qty||0)*u>buy+0.005;
      return{sup:<div className="mt-line-d"><span>{s.desc||s.item||'—'}</span><span className="mt-line-a">{+(s.qty||0)} × {CURR[dc]||''}{fmt(+(s.price||0))}</span></div>,
        buy:<span className="mt-line-a">{CURR[dc]||''}{fmt(buy)}</span>,src:null,
        src$:g&&(+s.srcPrice?<span className="mt-line-a"><span {...lossProps(loss,tr('Group company loss: {0}',lossAmt(dc,buy-+(s.qty||0)*u)))}>{CURR[sc]||''}{fmt(+(s.qty||0)*+s.srcPrice)}</span>{u!=null&&sc!==dc&&<> ≈ {CURR[dc]||''}{fmt(+(s.qty||0)*u)}</>}</span>:<span className="mt-line-a">—</span>)};
    };
    // Ship date only; the rest of the order's shipment shows on hover
    const chainShip=c=>{const sh=(c.po&&c.po.shipment)||{};
      if(!(sh.date||sh.gcb||sh.awb||sh.carrier||sh.incoterm))return<span style={{color:'var(--g300)'}}>{c.po?tr('not shipped yet'):'—'}</span>;
      const info=[sh.incoterm,sh.carrier,sh.awb&&'AWB/BL '+sh.awb,sh.gcb&&'GÇB '+sh.gcb,c.po.dropShip&&tr('Shipped directly to the customer')].filter(Boolean).join('\n');
      return<span title={info||undefined} className={info?'mt-has-tip':undefined}>{sh.date?<b>{fmtD(sh.date)}</b>:<span className="mt-none">{tr('No date entered')}</span>}</span>;
    };
    // Supply chain tab: what each customer line sells for, what it cost Green Med and the group, and how it shipped
    const renderChain=()=>{
      const tot={};
      groups.forEach(({q,rows})=>rows.forEach(r=>{const e=lineEconomics(q,r);const k=q.currency||'GBP';const t=tot[k]||(tot[k]={sale:0,saleDone:0,buy:0,groupCost:0,gm:0,co:0,group:0,open:0});
        t.sale+=e.sale;if(e.gm==null||e.group==null){t.open++;return;}t.saleDone+=e.sale;t.buy+=e.buy;t.groupCost+=e.groupCost;t.gm+=e.gm;t.co+=e.co||0;t.group+=e.group;}));
      return(<>
        {Object.entries(tot).map(([cur,t])=><div key={cur} className="mt-sum">
          {/* Every figure covers the same lines (those with a complete chain); the project's full sales value is noted under Sales */}
          {[[tr('Sales'),t.saleDone,0,t.open?tr('of {0} in total',(CURR[cur]||'')+fmt(t.sale)):''],[tr('Green Med Cost'),t.buy],[tr('Group Cost'),t.groupCost],[tr('Green Med Margin'),t.gm,1],[tr('Group Co. Margin'),t.co,1],[tr('Group Margin'),t.group,1]].map(([l,v,m,sub])=>
            <div key={l} className="mt-sum-c"><div className="mt-sum-l">{l}</div><div className="mt-sum-v" style={{color:m&&v<0?'var(--red)':m?'var(--gm-600)':undefined}}>{v<0?'-':''}{CURR[cur]||''}{fmt(Math.abs(v))}</div>{m?(t.saleDone>0&&<div className="mt-pct">{(v/t.saleDone*100).toFixed(1)}%</div>):(sub&&<div className="mt-pct">{sub}</div>)}</div>)}
          {t.open>0&&<div className="mt-sum-note">{tr("{0} line(s) left out: not matched, missing sub-supplier price/rate or invoiced in another currency",t.open)}</div>}
        </div>)}
        {/* Charges on the supplier documents belong to no customer line, so the margins above leave them out */}
        {(()=>{const t=curTotals(chains.flatMap(c=>(c.lead.items||[]).filter(isCharge).map(i=>[c.lead.currency,lineGross(c.lead,i)])));
          const ind=curTotals(srcCharges.filter(e=>e.project===project.name&&!e.expected).map(e=>[e.currency,e.amount]));
          return(Object.keys(t).length>0||Object.keys(ind).length>0)&&<div className="mt-sum-note" style={{marginBottom:16}}>
            {Object.keys(t).length>0&&<div>{tr("Supplier charges (packing, freight…), not included in the margins: {0}",fmtCurTotals(t))}</div>}
            {Object.keys(ind).length>0&&<div>{tr("Sub-supplier indirect costs (paid by the group company), not included in the margins: {0}",fmtCurTotals(ind))}</div>}</div>;})()}
        {groups.map(({q,base,rows})=>{const qc=q.currency||'GBP';const shown=rows.filter(visible);return(<div key={base} style={{marginBottom:16}}>
          <div className="tcard-hdr" style={{background:'var(--white)',borderRadius:'var(--r) var(--r) 0 0',border:'1px solid var(--g200)',borderBottom:'none'}}>
            <div className="tcard-hdr-t">{q.number} · {(q.client&&(q.client.company||q.client.contact))||'—'}</div>
          </div>
          {/* Content-fit: number, amounts and date hug their content; the supplier keeps its name on one line; the item and the sub-supplier share the rest */}
          <div className="tcard mt-chain"><table className="dt dt-fit mt-tbl">
            <thead><tr><th>#</th><th className="fit-grow">{tr("Customer Item")}</th><th className="tar">{tr("Sale")}</th><th>{tr("Supplier")}</th><th className="tar">{tr("Purchase Price")}</th><th className="fit-grow">{tr("Sub-supplier")}</th><th className="tar">{tr("Sub-supplier Price")}</th><th className="tac">{tr("Ship Date")}</th></tr></thead>
            <tbody>{shown.length===0?<tr><td colSpan={8}><div className="empty" style={{padding:'24px 12px'}}><div className="empty-t">{tr("No items match the filter")}</div></div></td></tr>:
            shown.flatMap(r=>{const e=lineEconomics(q,r);
              const dash=<span style={{color:'var(--g300)'}}>—</span>;
              const lead=[<td key="n" style={{color:'var(--g500)'}}>{r.i+1}</td>,
                <td key="d" className="fit-grow" style={{color:'var(--g900)',fontWeight:500}}>{sqLineText(r.it)}<div className="mt-pct">{r.it.qty} {r.it.unit||''} × {CURR[qc]||''}{fmt(+(r.it.price||0))}</div></td>,
                <td key="s" className="tar">{money(qc,e.sale)}</td>];
              if(!r.lines.length)return[<tr key={r.key}>{lead}<td><span className="mt-none">{tr("Not matched")}</span></td><td/><td className="fit-grow"/><td/><td className="tac">{dash}</td></tr>];
              const blocks=chainBlocks(r);
              // One row per block, plus one per line of an opened block; the customer line's columns span them all
              const subs=blocks.flatMap(b=>[{b},...(b.lines.length>1&&openBlocks.has(b.k)?b.lines.map(l=>({b,l})):[])]);
              const shipSpan=[];for(let i=0;i<subs.length;){let j=i;while(j<subs.length&&subs[j].b.ship===subs[i].b.ship)j++;shipSpan[i]=j-i;i=j;}
              const span=el=>React.cloneElement(el,{rowSpan:subs.length});
              return subs.map(({b,l},j)=>{const x=l?chainLineCells(b,l):chainCells(b,e,qc);return<tr key={b.k+(l?'|'+l.it.id:'')} className={j?(l?'mt-sub mt-line':'mt-sub'):''}>
                {j===0&&lead.map(span)}
                <td>{x.sup}</td><td className="tar">{x.buy}</td><td className="fit-grow">{x.src}</td><td className="tar">{x.src$}</td>
                {shipSpan[j]&&<td className="tac" rowSpan={shipSpan[j]}>{chainShip(b.c)}</td>}
              </tr>;});})}</tbody>
          </table></div>
        </div>);})}
      </>);
    };
    const visible=r=>(f.show!=='open'||!r.lines.length)&&(f.show!=='done'||r.lines.length)
      &&(!ql||[sqLineText(r.it),...r.lines.flatMap(({c,it})=>[c.lead.supplierCompany,it.desc,it.item,it.srcSupplier])].some(x=>(x||'').toLowerCase().includes(ql)));
    return(<div className="content">
      <FormHeader parent={'projects'} onBack={()=>go('proj_detail')} onList={()=>go('projects')} trail={[{label:project.number||project.name,onClick:()=>go('proj_detail')}]} title={<>{tr("Item Matching")} — {project.name}</>} meta={<>{total>0&&<span className={done===total?'mt-count ok':'mt-count'}>{tr("{0} / {1} matched",done,total)}</span>}</>}/>
      {groups.length===0?<div className="tcard"><div className="empty"><Ico n="link" size={36}/><div className="empty-t">{tr("No sales quotations in this project")}</div><div className="empty-s">{tr("Customer items appear here once a sales quotation is saved with this project.")}</div></div></div>:<>
      <div className="st-tabs" role="tablist" style={{marginBottom:14}}>
        {[['match',tr('Matching')],['chain',tr('Supply Chain & Margins')]].map(([k,l])=><button key={k} role="tab" aria-selected={tab===k} className={'st-tab'+(tab===k?' active':'')} onClick={()=>setFilter({tab:k})}>{l}</button>)}
      </div>
      <ListTools q={f.q} onQ={v=>setFilter({q:v})} placeholder={tr("Search customer or supplier item...")} active={[f.show].filter(Boolean).length} onClear={()=>setFilter({show:''})} onExport={exportMatching}>
        <FilterField label={tr("Show")}><select value={f.show} onChange={e=>setFilter({show:e.target.value})}>
          <option value="">{tr("All items")}</option><option value="open">{tr("Not matched")}</option><option value="done">{tr("Matched")}</option>
        </select></FilterField>
      </ListTools>
      {tab==='chain'?renderChain():groups.map(({q,base,rows})=>{
        const sym=CURR[q.currency]||'£';
        const shown=rows.filter(visible);
        const gDone=rows.filter(r=>r.lines.length).length;
        return(<div key={base} style={{marginBottom:16}}>
          <div className="tcard-hdr" style={{background:'var(--white)',borderRadius:'var(--r) var(--r) 0 0',border:'1px solid var(--g200)',borderBottom:'none'}}>
            <div className="tcard-hdr-t">{q.number} · {(q.client&&(q.client.company||q.client.contact))||'—'}</div>
            <span className={gDone===rows.length?'mt-count ok':'mt-count'}>{tr("{0} / {1} matched",gDone,rows.length)}</span>
          </div>
          <div className="tcard"><table className="dt mt-tbl mt-wrap">
            <Cg w={[0.45,1.6,2.1,1.5,2.1,0.8,1,1.05,1.75,0.75]}/>
            <thead><tr><th>#</th><th>{tr("Supplier")}</th><th>{tr("Customer Item")}</th><th>{tr("Sub-supplier")}</th><th>{tr("Supplier Item")}</th><th className="tar">{tr("Qty")}</th><th className="tar">{tr("Sale Price")}</th><th className="tar">{tr("Purchase Price")}</th><th>{tr("Documents")}</th><th/></tr></thead>
            <tbody>{shown.length===0?<tr><td colSpan={10}><div className="empty" style={{padding:'24px 12px'}}><div className="empty-t">{tr("No items match the filter")}</div></div></td></tr>:
            shown.flatMap(({it,i,key,lines,gaps})=>{
              // One row per matched supplier line; the customer's columns (#, item, qty, sale price) span them
              const n=Math.max(1,lines.length);
              const matchBtn=<button className="ab" title={tr("Match")} aria-label={tr("Match")} onClick={()=>openPick({base,key,label:`#${i+1} ${sqLineText(it)}`})}><Ico n="link"/></button>;
              const dash=<span style={{color:'var(--g300)'}}>—</span>;
              const num=<td key="n" rowSpan={n} style={{color:'var(--g500)'}}>{i+1}</td>;
              // Several supplier lines on one customer line are the parts of a set; the set's cost per customer unit
              // is shown when they share a currency
              const setCur=lines.length>1&&lines.every(({c})=>(c.lead.currency||'GBP')===(lines[0].c.lead.currency||'GBP'))?lines[0].c.lead.currency||'GBP':null;
              const setUnit=setCur&&lines.reduce((s,{it:p})=>s+(+p.qty||0)*(+p.price||0),0)/(+it.qty||1);
              const item=<td key="d" rowSpan={n} style={{color:'var(--g900)',fontWeight:500}}>{sqLineText(it)}
                {lines.length>1&&<div className="mt-set"><span className="mt-tag ok">{tr("Set · {0} parts",lines.length)}</span>
                  {setCur&&<span>{tr("Set cost / unit: {0}",(CURR[setCur]||setCur+' ')+fmt(setUnit))}</span>}</div>}
                {(gaps||[]).map(g=><div key={g.c.lead.id} className="mt-set"><span className="mt-tag">{tr("On the quote, not on {0}",g.label)}</span></div>)}</td>;
              const qp=[<td key="q" rowSpan={n} className="tar">{it.qty} {it.unit||''}</td>,<td key="p" rowSpan={n} className="tar">{sym}{fmt(+(it.price||0))}</td>];
              if(!lines.length)return[<tr key={key}>{num}<td><span className="mt-none">{tr("Not matched")}</span></td>{item}<td>{dash}</td><td>{dash}</td>{qp}<td className="tar">{dash}</td><td>{dash}</td><td><div className="aw">{matchBtn}</div></td></tr>];
              return lines.map(({c,it:s},j)=><tr key={key+c.lead.id+s.id} className={j>0?'mt-sub':''}>
                {j===0&&num}
                <td style={{color:'var(--g900)',fontWeight:500}}>{c.lead.supplierCompany||'—'}</td>
                {j===0&&item}
                <td>{s.srcSupplier?<span style={{color:'var(--g800)'}}>{s.srcSupplier}</span>:dash}</td>
                <td>{s.desc||s.item||'—'}</td>
                {j===0&&qp}
                <td className="tar">{CURR[c.lead.currency]||'£'}{fmt(+(s.price||0))}</td>
                <td><DocChips c={c}/></td>
                <td><div className="aw">{j===0&&matchBtn}<button className="ab danger" title={tr("Remove match")} aria-label={tr("Remove match")} onClick={()=>unmatchLine(c,s.id,base)}><Ico n="x"/></button></div></td>
              </tr>);
            })}</tbody>
          </table></div>
        </div>);
      })}</>}
      {pick&&<div className="mt-overlay" onClick={()=>setPick(null)}>
        <div className="mt-dialog" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
          <div className="mt-dialog-h">
            <div><div className="mt-dialog-k">{tr("Match supplier lines to")}</div><div className="mt-dialog-t">{pick.label}</div>
              <div className="mt-dialog-n">{tr("Tick every part when the item is supplied as a set (A = X + Y + Z).")}</div></div>
            <button className="ab" onClick={()=>setPick(null)} aria-label={tr("Close")}><Ico n="x"/></button>
          </div>
          <div className="mt-dialog-b">
            {cands.length===0?<div className="empty"><div className="empty-t">{tr("No supplier documents in this project")}</div><div className="empty-s">{tr("Enter the received quote with this project selected, then match its lines here or in the quote itself.")}</div></div>:
            cands.map(({c,it})=>{const v=c.lead.id+'|'+it.id;const other=it.sqKey&&it.sqKey!==pick.key&&c.lead.sqBase===pick.base?lineNo(pick.base,it.sqKey):null;return(
              <label key={v} className={'mt-cand'+(sel.has(v)?' on':'')}>
                <input type="checkbox" checked={sel.has(v)} onChange={()=>toggleSel(v)}/>
                <div style={{flex:1,minWidth:0}}>
                  <div style={{color:'var(--g900)'}}><b>{c.lead.supplierCompany||'—'}</b> · {it.desc||it.item||'—'}</div>
                  <div style={{display:'flex',gap:8,alignItems:'center',marginTop:3,flexWrap:'wrap'}}><DocChips c={c}/><span style={{fontSize:11,color:'var(--g500)'}}>{it.qty} {it.unit||''} · {CURR[c.lead.currency]||'£'}{fmt(+(it.price||0))}</span>
                    {it.sqKey===pick.key&&c.lead.sqBase===pick.base&&<span className="mt-tag ok">{tr("matched to this item")}</span>}
                    {other&&<span className="mt-tag">{tr("matched to {0}",other)}</span>}</div>
                </div>
              </label>);})}
          </div>
          <div className="mt-dialog-f">
            <Btn v="bgh bsm" onClick={()=>setPick(null)}>{tr("Cancel")}</Btn>
            <Btn v="bp bsm" disabled={!selChanged} onClick={()=>{const p=pick;setPick(null);setCustomerLineMatches([...new Set(cands.map(x=>x.c))],p.base,p.key,sel);}}>{sel.size>1?tr("Match {0} lines",sel.size):tr("Match")}</Btn>
          </div>
        </div>
      </div>}
    </div>);
  }

  // Project Detail
  function ProjectDetail({project}){
    const pQ=salesQuotes.filter(d=>d.project===project.name);
    const pI=salesInvoices.filter(d=>d.project===project.name);
    const pPO=purchaseOrders.filter(d=>d.project===project.name);
    const pRI=receivedInvoices.filter(d=>d.project===project.name);
    const pExp=expenses.filter(d=>d.project===project.name);
    // Everything is also shown in the project currency (its budget currency): each document at the TCMB banknote buying
    // rate of its own date (cross rates through the lira). Revenue is invoiced net of discount and VAT; costs are the
    // received invoices as billed, VAT included (VAT paid to a Turkish supplier is a cost for Green Med); expenses as entered,
    // plus the charge lines of the received invoices (packing, freight…), which leave the costs for the expenses, and the
    // sub-supplier indirect costs (see srcCharges). The group company's markup stays in the costs and is noted under them.
    const pc=project.currency||'GBP';
    const[fx,setFx]=useState({}); // 'date|currency' → {rate,date} or {err}
    const fxKey=(cur,date)=>(date||td())+'|'+(cur||'GBP');
    const indirect=srcCharges.filter(e=>e.project===project.name);
    const docs=[...pQ,...pI,...pPO,...pRI].map(d=>[d.currency,d.date]).concat([...pExp,...indirect].map(e=>[e.currency,e.date]));
    const need=[...new Set(docs.filter(([c])=>(c||'GBP')!==pc).map(([c,d])=>fxKey(c,d)))];
    useEffect(()=>{
      need.filter(k=>!fx[k]).forEach(k=>{const[date,cur]=k.split('|');
        tcmbRate(date,cur,pc).then(r=>setFx(m=>({...m,[k]:r}))).catch(e=>setFx(m=>({...m,[k]:{err:e.message}})));});
    },[need.join(','),pc]);
    // Amount in the project currency: a number, null while the rate is on its way, NaN when it could not be had
    const toPc=(cur,date,v)=>{if((cur||'GBP')===pc)return +v||0;const r=fx[fxKey(cur,date)];return!r?null:r.err?NaN:(+v||0)*r.rate;};
    const sumPc=rows=>rows.reduce((t,[c,d,v])=>{const x=toPc(c,d,v);return{v:t.v+(x>0||x<0?x:0),wait:t.wait||x===null,miss:t.miss+(Number.isNaN(x)?1:0)};},{v:0,wait:false,miss:0});
    const revRows=pI.map(d=>{const t=docTotals(d);return[d.currency,d.date,t.sub-t.disc];});
    const charges=invoiceCharges.filter(e=>e.project===project.name);
    const costRows=pRI.map(d=>[d.currency,d.date,docTotals(d).total-(d.items||[]).filter(isCharge).reduce((t,i)=>t+lineGross(d,i),0)]);
    // Expense rows for the table: the expenses entered, then the invoice charges with the invoice they come from
    const expList=[...pExp.map(e=>({...e,amount:+(e.amount||0),src:''})),...charges];
    const expRows=expList.map(e=>[e.currency,e.date,e.amount]);
    const indRows=indirect.filter(e=>!e.expected).map(e=>[e.currency,e.date,e.amount]);
    const own=sumPc(expRows),ind=sumPc(indRows),indExp=sumPc(indirect.filter(e=>e.expected).map(e=>[e.currency,e.date,e.amount]));
    // The group company's markup inside its invoices: what it billed for the goods less what its suppliers asked
    const markRows=pRI.filter(isGroupDoc).flatMap(d=>(d.items||[]).filter(i=>!isCharge(i)).map(i=>{const u=srcInDocCur(d,i);
      return u==null?null:[d.currency,d.date,lt(i)*(1-(d.discOn?lineRate(i,'discRate',d.discRate):0)/100)-(+i.qty||0)*u];}).filter(Boolean));
    const mark=sumPc(markRows);
    const rev=sumPc(revRows),cost=sumPc(costRows),exp=sumPc([...expRows,...indRows]);
    const net=rev.v-cost.v-exp.v,wait=rev.wait||cost.wait||exp.wait,miss=rev.miss+cost.miss+exp.miss;
    const P=v=>(v<0?'-':'')+(CURR[pc]||pc+' ')+fmt(Math.abs(v));
    const byCur=rows=>Object.keys(curTotals(rows.map(([c,,v])=>[c,v]))).length>1||rows.some(([c])=>(c||'GBP')!==pc)?fmtCurTotals(curTotals(rows.map(([c,,v])=>[c,v]))):null;
    const awaiting=pPO.filter(o=>!receivedInvoices.some(r=>r.poId===o.id)).length;
    // Expenses per category, in the project currency
    const byCat=(()=>{const m={};[...expList,...indirect.filter(e=>!e.expected)].forEach(e=>{const x=toPc(e.currency,e.date,e.amount);if(x>0||x<0){const k=expCatText(expCats,e)||tr('Uncategorised');m[k]=(m[k]||0)+x;}});
      const l=Object.entries(m).sort((a,b)=>b[1]-a[1]);return l.length>1||charges.length||indRows.length?l.map(([k,v])=>[k,P(v)]):null;})();
    const cards=[
      {lbl:tr('Revenue'),s:rev,rows:revRows,sub:tr("{0} invoices",pI.length),cls:'sc-green'},
      {lbl:tr('Costs'),s:cost,rows:costRows,sub:tr("{0} received invoices",pRI.length)+(awaiting?' · '+tr("{0} order(s) awaiting invoice",awaiting):''),
        extra:markRows.length&&!mark.wait?tr("incl. group company markup {0}",P(mark.v)):null,cls:'sc-blue'},
      {lbl:tr('Expenses'),s:exp,rows:[...expRows,...indRows],sub:charges.length?tr("{0} expenses · {1} invoice charges",pExp.length,charges.length):tr("{0} items",pExp.length),
        // Breakdowns listed one per line: who paid (Green Med or the group company's sub-suppliers), then by category
        lists:[indirect.length&&!ind.wait&&!own.wait?[['Green Med',P(own.v)],[tr('Sub-supplier indirect'),P(ind.v)],
          ...(indExp.v&&!indExp.wait?[[tr('Expected'),'('+P(indExp.v)+')']]:[])]:null,byCat],cls:'sc-purple'},
      {lbl:tr('Net'),s:{v:net,wait,miss:0},rows:[],sub:rev.v>0&&!wait?tr("{0}% margin",(net/rev.v*100).toFixed(1)):tr('revenue - costs'),cls:net>=0?'sc-teal':'sc-red'},
    ];
    // "Amount (USD)" next to a document's own total, with the rate used when it was converted
    const pcVal=(cur,date,v)=>{const x=toPc(cur,date,v);return x>0||x<0?x:0;};
    // expected: shown in brackets as a cost still to come (a string replaces the default hint)
    const pcCell=(cur,date,v,expected)=>{
      const own=(cur||'GBP')===pc,x=toPc(cur,date,v),r=fx[fxKey(cur,date)];
      if(x===null)return <span style={{color:'var(--g400)'}}>{tr('Fetching…')}</span>;
      if(Number.isNaN(x))return <span className="mt-none" title={r&&r.err}>{tr("No rate")}</span>;
      return<>{expected?<span className="pd-exp" title={typeof expected==='string'?expected:tr("Expected cost — counted once the invoice arrives")}>({P(x)})</span>:P(x)}
        {!own&&r&&<div className="mt-pct">1 {cur||'GBP'} = {+r.rate.toFixed(r.rate<1?6:4)} {pc} · {fmtD(r.date)}</div>}</>;};
    const pcCol=amt=>({k:'pc',align:'r',l:tr("Amount ({0})",pc),get:d=>pcVal(d.currency,d.date,amt(d)),show:d=>pcCell(d.currency,d.date,amt(d))});
    // Purchases: one row per order with the received invoice made from it, then the invoices entered without an order.
    // The project-currency amount (and the costs) come from the invoice; an order still awaiting one shows its own
    // amount in brackets, as the cost to expect
    const[quick,setQuick]=useState(null); // {doc, type:'po'|'ri'} shown in a quick view
    const buys=[...pPO.map(po=>{const ri=pRI.find(r=>r.poId===po.id)||receivedInvoices.find(r=>r.poId===po.id)||null;return{id:po.id,po,ri,date:po.date};}),
      ...pRI.filter(r=>!r.poId||!pPO.some(po=>po.id===r.poId)).map(ri=>({id:ri.id,po:null,ri,date:ri.date}))];
    const docBtn=(doc,type)=><button type="button" className="ph-doc" onClick={()=>setQuick({doc,type})}>{doc.number||tr('(no number)')}</button>;
    const amtOf=d=>`${CURR[d.currency]||d.currency||'£'}${fmt(docTotals(d).total)}`;
    const diffMark=r=>{if(!r.po||!r.ri||(r.po.currency||'GBP')!==(r.ri.currency||'GBP'))return null;const dlt=docTotals(r.ri).total-docTotals(r.po).total;if(Math.abs(dlt)<0.005)return null;
      const t=(CURR[r.ri.currency]||'')+fmt(Math.abs(dlt));return <span className={'pd-diff'+(dlt>0?' up':'')} title={dlt>0?tr("Invoice is {0} more than the order",t):tr("Invoice is {0} less than the order",t)}>{dlt>0?'▲':'▼'}</span>;};
    return(<div className="content">
      <FormHeader parent={'projects'} onBack={()=>go('projects')} title={<>{project.number?`${project.number} — `:''}  {project.name}</>} meta={<><Badge s={project.status||'active'}/>{project.country&&<span className="pd-country"><Ico n="globe"/>{project.country}</span>}
        {(()=>{const m=projMatching(project.name);return <button className="mt-open" onClick={()=>{setCur(project);go('proj_matching');}}><Ico n="link"/>{tr("Item Matching")}{m.total>0&&<span className={m.done===m.total?'mt-count ok':'mt-count'}>{m.done}/{m.total}</span>}</button>;})()}</>}>
        <Btn v="bgh bsm" onClick={()=>{setCur(project);go('proj_form');}}><Ico n="edit"/>{tr("Edit Project")}</Btn>
      </FormHeader>
      {/* Stats, in the project currency */}
      <div className="stats pd-stats">
        {cards.map(c=><div key={c.lbl} className={`stat-card ${c.cls}`}>
          <div className="stat-val">{c.s.wait?'…':P(c.s.v)}</div>
          <div className="stat-lbl">{c.lbl}</div>
          <div className="stat-sub">{c.sub}</div>
          {byCur(c.rows)&&<div className="stat-sub pd-cur">{byCur(c.rows)}</div>}
          {[].concat(c.extra||[]).filter(Boolean).map((x,i)=><div key={i} className="stat-sub pd-cur">{x}</div>)}
          {(c.lists||[]).filter(Boolean).map((l,i)=><div key={i} className="pd-brk">{l.map(([k,v])=><div key={k}><span>{k}</span><b>{v}</b></div>)}</div>)}
          {c.s.miss>0&&<div className="stat-sub mt-none">{tr("{0} document(s) could not be converted",c.s.miss)}</div>}
        </div>)}
      </div>
      <div className="pd-note">{tr("Amounts in {0}, each document at the TCMB banknote buying rate of its date. Revenue excludes VAT; costs are the received invoices as billed, VAT included; their charge lines (packing, freight…) count as expenses.",pc)}{indirect.length>0&&' '+tr("Expenses also hold the sub-supplier indirect costs (freight, packing… paid by the group company): counted once their quote is quoted, expected while it is still to be quoted.")}{miss>0&&' '+tr("Documents without a rate are left out of the totals.")}</div>
      {/* Sections */}
      {(()=>{
        const dateCol={k:'date',l:tr('Date'),get:d=>d.date,show:d=>fmtD(d.date)};
        const noCol=l=>({k:'no',grow:true,l,get:d=>d.number,show:d=>d.number,strong:true});
        const totalCol={k:'total',align:'r',l:tr('Total'),get:d=>docTotals(d).total,show:d=>`${CURR[d.currency]||'£'}${fmt(docTotals(d).total)}`};
        const statusCol={k:'status',align:'c',l:tr('Status'),get:d=>d.status,show:d=><Badge s={d.status}/>};
        const supCol={k:'supplier',grow:true,l:tr('Supplier'),get:d=>d.supplierCompany||d.supplier,show:d=>d.supplierCompany||d.supplier||'—'};
        const docTotal=d=>docTotals(d).total;
        return[
          {title:tr('Sales Quotations'),items:pQ,w:[0.8,1,0.9,1.1,0.9],cols:[dateCol,noCol(tr('Quote No')),totalCol,pcCol(docTotal),statusCol]},
          {title:tr('Sales Invoices'),items:pI,w:[0.8,1,0.9,1.1,0.9],cols:[dateCol,noCol(tr('Invoice No')),totalCol,pcCol(docTotal),statusCol]},
          {title:tr('Purchases'),items:buys,w:[0.75,0.85,1.5,0.9,0.95,0.95,1.1,0.9],cols:[dateCol,
            {k:'po',l:tr('Order'),get:r=>r.po?r.po.number:'',show:r=>r.po?docBtn(r.po,'po'):'—',strong:true},
            {k:'supplier',grow:true,l:tr('Supplier'),get:r=>(r.po||r.ri).supplierCompany||(r.po||r.ri).supplier,show:r=>(r.po||r.ri).supplierCompany||(r.po||r.ri).supplier||'—'},
            {k:'poAmt',align:'r',l:tr('Order Total'),get:r=>r.po?docTotals(r.po).total:-1,show:r=>r.po?amtOf(r.po):'—'},
            {k:'ri',l:tr('Invoice'),get:r=>r.ri?r.ri.number||'':'',show:r=>r.ri?docBtn(r.ri,'ri'):'—'},
            {k:'riAmt',align:'r',l:tr('Invoice Total'),get:r=>r.ri?docTotals(r.ri).total:-1,show:r=>r.ri?<>{amtOf(r.ri)} {diffMark(r)}</>:'—'},
            {k:'pc',align:'r',l:tr("Amount ({0})",pc),get:r=>{const d=r.ri||r.po;return pcVal(d.currency,d.date,docTotals(d).total);},show:r=>{const d=r.ri||r.po;return pcCell(d.currency,d.date,docTotals(d).total,!r.ri);}},
            {k:'status',align:'c',l:tr('Status'),get:r=>r.ri?r.ri.status||'unpaid':'~',show:r=>r.ri?<Badge s={r.ri.status||'unpaid'}/>:<span className="mt-state">{tr('Awaiting invoice')}</span>}]},
          {title:tr('Expenses'),items:expList,w:[0.8,1,1.7,1.1,0.9,1.1],cols:[dateCol,{k:'category',l:tr('Category'),get:e=>expCatText(expCats,e),show:e=>expCatText(expCats,e)},{k:'desc',grow:true,l:tr('Description'),get:e=>e.description,show:e=>e.description},
            {k:'src',grow:true,l:tr('Source'),get:e=>e.src,show:e=>e.src||'—'},{k:'amount',align:'r',l:tr('Amount'),get:e=>e.amount,show:e=>`${CURR[e.currency]||'£'}${fmt(e.amount)}`},pcCol(e=>e.amount)]},
          ...(indirect.length?[{title:tr('Sub-supplier Indirect Costs'),items:indirect,w:[0.8,1,1.7,1.4,0.9,1.1],cols:[dateCol,{k:'category',l:tr('Category'),get:e=>expCatText(expCats,e),show:e=>expCatText(expCats,e)},
            {k:'desc',grow:true,l:tr('Description'),get:e=>e.description,show:e=>e.description},{k:'src',grow:true,l:tr('Source'),get:e=>e.src,show:e=><>{e.src}{e.expected&&<div className="mt-pct">{tr("To be quoted — expected")}</div>}</>},
            {k:'amount',align:'r',l:tr('Amount'),get:e=>e.amount,show:e=>`${CURR[e.currency]||'₺'}${fmt(e.amount)}`},
            {k:'pc',align:'r',l:tr("Amount ({0})",pc),get:e=>pcVal(e.currency,e.date,e.amount),show:e=>pcCell(e.currency,e.date,e.amount,e.expected&&tr("Expected — counted once its quote is quoted"))}]}]:[]),
        ].map(s=><ProjDocTable key={s.title} {...s}/>);
      })()}
      {quick&&<DocQuickModal doc={quick.doc} co={co} docType={quick.type==='po'?'po':'invoice'} pdfOpts={SALES_PDF} itemNote={sqItemNote(quick.doc)} onClose={()=>setQuick(null)}/>}
    </div>);
  }

  // Project Form
  function ProjectForm({proj:init,onSave,onCancel}){
    const[p,setP]=useState(init);const s=(k,v)=>setP(d=>({...d,[k]:v}));
    const _initStr=useRef(JSON.stringify(init));
    const _isDirty=()=>JSON.stringify(p)!==_initStr.current;
    const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=_isDirty;
    const handleSave=async()=>{
      const norm={...p,name:toTitleCase(p.name),client:toTitleCase(p.client),country:toTitleCase((p.country||'').trim()),desc:toSentenceCase(p.desc)};
      const dup=findCaseInsensitiveDup(projects,'name',norm.name,norm.id);
      if(dup&&!(await askDuplicateOk('project',norm.name)))return;
      onSave(norm);
    };
    const custPick=customers.filter(c=>{const t=c.type||'customer';return t==='customer'||t==='both';});
    return(<div className="content"><div className="fw">
      <FormHeader parent={'projects'} onBack={_handleCancel} title={<>{p.id?tr('Edit Project'):tr('New Project')}</>}>
        <Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn>
      </FormHeader>
      <div className="fc"><div className="fct">{tr("Project Details")}</div>
        <div className="fg g-no-name"><Fld label={tr("Project No")}><input value={p.number||''} onChange={e=>s('number',e.target.value)} className="fi" readOnly={!!p.id&&!!p.number} style={p.id?{fontFamily:'monospace',fontWeight:700}:{}}/></Fld><Fld label={tr("Project Name")}><input value={p.name||''} onChange={e=>s('name',e.target.value)} className="fi"/></Fld></div>
        <div className="fg g-2-1-1-1" style={{marginTop:12}}>
          <Fld label={tr("Client")}><select value={p.clientId||''} onChange={e=>{s('clientId',e.target.value);const c=custPick.find(x=>x.id===e.target.value);if(c)s('client',c.company||c.contact||'');}} className="fi"><option value="">{tr("— Select customer —")}</option>{custPick.map(c=><option key={c.id} value={c.id}>{c.company||c.contact||''}</option>)}</select></Fld>
          <Fld label={tr("Country")}><input value={p.country||''} onChange={e=>s('country',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Start Date")}><input type="date" value={p.startDate||''} onChange={e=>s('startDate',e.target.value)} className="fi"/></Fld>
          <Fld label={tr("Status")}><select value={p.status||'active'} onChange={e=>s('status',e.target.value)} className="fi"><option value="active">{tr("Active")}</option><option value="completed">{tr("Completed")}</option><option value="on-hold">{tr("On Hold")}</option><option value="cancelled">{tr("Cancelled")}</option></select></Fld>
        </div>
        <div className="fg g-budget" style={{marginTop:12}}>
          <Fld label={tr("Budget")}><input type="number" value={p.budget||''} onChange={e=>s('budget',e.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
          <Fld label={tr("Budget Currency")}><select value={p.currency||'GBP'} onChange={e=>s('currency',e.target.value)} className="fi">{Object.entries(CURR).map(([c,v])=><option key={c} value={c}>{c} ({v})</option>)}</select></Fld>
        </div>
        <div style={{marginTop:12}}><Fld label={tr("Description")}><textarea value={p.desc||''} onChange={e=>s('desc',e.target.value)} rows={3} className="fi"/></Fld></div>
      </div>
      <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn></div>
    </div></div>);
  }

  // Product Pool
  const PRICE_KIND={sq:'Sales Quotation',pq:'Received Quote',manual:'Entered by hand'};
  const money=(v,c)=>(CURR[c]||(c?c+' ':''))+fmt(+(v||0));

  // One product's prices from every quotation, oldest to newest; similar products are listed apart and never set a price
  function ProductHistoryModal({row,onClose,onSetPrice}){
    const oldestFirst=l=>[...l].reverse();
    const sales=oldestFirst(row.records.filter(r=>r.side==='sale')),buys=oldestFirst(row.records.filter(r=>r.side==='buy'));
    const similar=oldestFirst(poolSimilar(row));
    const[tab,setTab]=useState(buys.length||!sales.length?'buy':'sale');
    const[docView,setDocView]=useState(null);
    useEscape(onClose,!docView);
    const DOCS={sq:[salesQuotes,'sales_quote',FULL_BANK],pq:[purchaseQuotes,'quote',SALES_PDF]};
    const openDoc=r=>{const[list,docType,pdfOpts]=DOCS[r.kind];const doc=list.find(d=>d.id===r.docId);if(doc)setDocView({doc,docType,pdfOpts,buy:r.side==='buy'});};
    const list=tab==='sale'?sales:tab==='buy'?buys:similar;
    const meta=[row.code,row.brand,row.model,row.unit].filter(Boolean).join(' · ');
    const partyHead=tab==='sale'?tr("Customer"):tab==='buy'?tr("Supplier"):tr("Customer / Supplier");
    return(<>
      <div className="gdlg-bg" style={{zIndex:1900,padding:20}} onClick={onClose}>
        <div className="glass gmodal gq ph" role="dialog" aria-modal="true" aria-label={row.name} onClick={e=>e.stopPropagation()}>
          <div className="gq-b">
            <h3 className="gmodal-t" style={{marginBottom:4}}>{row.name}</h3>
            <div className="ph-meta">{meta||tr("No product code")}</div>
            <div className="st-tabs" role="tablist" style={{marginBottom:12}}>
              {[['buy',tr('Purchase prices'),buys.length],['sale',tr('Sale prices'),sales.length],...(similar.length?[['similar',tr('Similar products'),similar.length]]:[])].map(([k,l,n])=>
                <button key={k} role="tab" aria-selected={tab===k} className={'st-tab'+(tab===k?' active':'')} onClick={()=>setTab(k)}>{l}<span className="ph-count">{n}</span></button>)}
            </div>
            {tab==='similar'&&<div className="ph-note">{tr("Similar descriptions — they may not be the same product, so they never set the pool's purchase price.")}</div>}
            {list.length===0?<div className="ph-empty">{tab==='buy'?tr("No purchase price yet"):tr("No sale price yet")}</div>:(
              <div className="tcard"><table className="dt dt-fit">
                <thead><tr>
                  <th>{tr("Date")}</th>
                  <th>{tr("Document")}</th>
                  {tab==='similar'&&<th className="fit-grow">{tr("Product")}</th>}
                  <th className={tab==='similar'?'':'fit-grow'}>{partyHead}</th>
                  <th className="tar">{tr("Qty")}</th>
                  <th className="tar">{tr("Unit Price")}</th>
                </tr></thead>
                <tbody>{list.map((r,i)=><tr key={i}>
                  <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(r.date)||'—'}</td>
                  <td>
                    <span className="ph-kind">{tab==='similar'&&(r.side==='sale'?tr('Sales'):tr('Purchase'))+' · '}{tr(PRICE_KIND[r.kind])}</span>
                    {r.kind==='manual'?<span style={{color:'var(--g500)'}}>—</span>:<button type="button" className="ph-doc" onClick={()=>openDoc(r)}>{r.number||'—'}</button>}
                    {r.set&&<span className="ph-kind">{tr("Set · {0} parts",r.set)}</span>}
                  </td>
                  {tab==='similar'&&<td className="fit-grow">{r.name}{r.code&&<span className="ph-kind">{r.code}</span>}</td>}
                  <td className={tab==='similar'?'':'fit-grow'}>{r.party||'—'}</td>
                  <td className="tar">{r.qty?`${r.qty} ${r.unit||''}`:'—'}</td>
                  <td className="tar" style={{fontWeight:600}}>
                    {money(r.price,r.currency)}
                    {r.prev&&r.prev.length>0&&<div className="ph-prev">{tr("previous: {0}",r.prev.map(x=>money(x.price,x.currency)).join(' · '))}</div>}
                  </td>
                </tr>)}</tbody>
              </table></div>
            )}
          </div>
          <div className="gq-f">
            <Btn v="bgh bsm" onClick={onSetPrice}>{row.manual?tr("Edit Manual Price"):tr("Set Purchase Price")}</Btn>
            <div style={{flex:1}}/>
            <Btn v="bgh bsm" onClick={onClose}>{tr("Close")}</Btn>
          </div>
        </div>
      </div>
      {docView&&<DocQuickModal doc={docView.doc} co={co} docType={docView.docType} pdfOpts={docView.pdfOpts}
        itemNote={docView.buy?sqItemNote(docView.doc):undefined} onClose={()=>setDocView(null)}/>}
    </>);
  }

  function ProductPoolView(){
    const[trash,setTrash]=useState(false); // Deleted items: products removed from the pool, to restore or delete for good
    const[q,setQ]=useState('');
    const[dateFrom,setDateFrom]=useState('');
    const[dateTo,setDateTo]=useState('');
    const[editingItem,setEditingItem]=useState(null);
    const[historyId,setHistoryId]=useState(null);
    const[temp,setTemp]=useState({price:'',currency:'GBP'});
    const{sort,onSort}=useSort();
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify({q,dateFrom,dateTo,sort,trash}));
    const shown=trash?poolTrash:poolItems;
    const historyRow=historyId&&shown.find(p=>p.id===historyId||p.lineIds.includes(historyId));

    const openPriceModal=(item)=>{setEditingItem(item);setTemp(item.manual?{price:String(item.manual.price),currency:item.manual.currency}:{price:'',currency:item.currency||'GBP'});};
    const closeModal=()=>{setEditingItem(null);};
    useEscape(closeModal,!!editingItem);
    // A price entered by hand is dated the day it is entered (kept when it is saved again unchanged)
    const savePurchasePrice=()=>{
      if(!editingItem)return;
      const m=editingItem.manual,same=m&&+m.price===+temp.price&&m.currency===temp.currency;
      sPP(editingItem.id,+temp.price>0?{price:String(temp.price),currency:temp.currency,date:same&&m.date?m.date:td()}:null);
      setEditingItem(null);showToast(tr('Purchase price saved ✓'));
    };

    // A product is in the date range when any of its quotations is
    const filtered=shown.filter(p=>{
      if(q&&!p.search.includes(q.toLowerCase()))return false;
      if((dateFrom||dateTo)&&!p.dates.some(d=>(!dateFrom||d>=dateFrom)&&(!dateTo||d<=dateTo)))return false;
      return true;
    });
    const sorted=sortRows(filtered,sort,{date:p=>p.date,code:p=>p.code,name:p=>p.name,count:p=>p.quoteCount,
      price:p=>+(p.salePrice||0),purchasePrice:p=>+(p.purchasePrice||0)});
    // Pool rows are built from sent quotations; deleting a product only removes its lines from the pool, the quotations stay
    const bulk=useBulkSelect(sorted.map(p=>p.id));
    const picked=sorted.filter(p=>bulk.has(p.id));
    const toggleTrash=()=>{bulk.clear();setHistoryId(null);setTrash(t=>!t);};
    const bulkAct=(msg,label,act,done)=>askGlobalConfirm(msg,{confirmLabel:label,cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;act(picked.flatMap(p=>p.lineIds));showToast(done);bulk.clear();});
    return(<div className="content">
      <ListTools q={q} onQ={setQ} placeholder={tr("Search item, customer, project...")} active={[dateFrom,dateTo].filter(Boolean).length} onClear={()=>{setDateFrom('');setDateTo('');}} extra={<><span className="lt-note">{tr("{0} products", filtered.length)}</span>
        <button className={'lt-btn'+(trash?' on':'')} onClick={toggleTrash} aria-pressed={trash}><Ico n="trash" size={13}/>{tr('Deleted items')}{poolTrash.length>0&&<span className="cnt-badge">{poolTrash.length}</span>}</button></>}>
        <FilterField label={tr("From")}><input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)}/></FilterField>
        <FilterField label={tr("To")}><input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)}/></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <BulkBtn onClick={()=>exportExcel(poolExport(picked),'product-pool')}>{tr("Export selected")}</BulkBtn>
        {trash?<>
          <BulkBtn badge={picked.length} onClick={()=>bulkAct(tr('Put {0} items back in the Product Pool?',picked.length),tr('Restore'),restorePoolRows,tr('{0} restored',picked.length))}>{tr("Restore")}</BulkBtn>
          <BulkBtn icon="trash" danger badge={picked.length} onClick={()=>bulkAct(tr('Delete {0} items for good? They will no longer appear in Deleted items. The quotations are not changed.',picked.length),tr('Delete'),purgePoolRows,tr('{0} deleted',picked.length))}>{tr("Delete permanently")}</BulkBtn>
        </>:<BulkBtn icon="trash" danger badge={picked.length} onClick={()=>bulkAct(tr('Remove {0} items from the Product Pool? They go to Deleted items, where they can be restored. The quotations are not changed.',picked.length),tr('Delete'),hidePoolRows,tr('{0} deleted',picked.length))}>{tr("Delete")}</BulkBtn>}
      </BulkBar>
      <div style={{fontSize:11,color:'var(--g400)',fontStyle:'italic',padding:'2px 2px 8px'}}>{trash?tr("Items removed from the pool. Select them to restore them or to delete them for good."):<>{tr("Every product from sent quotations appears once.")} {tr("Click a row to see all its sale and purchase prices.")}</>}</div>
      {filtered.length===0?<div className="tcard"><div className="empty"><Ico n={trash?'trash':'pool'} size={38}/><div className="empty-t">{trash?tr("No deleted items"):tr("Pool is empty")}</div><div className="empty-s">{trash?tr("Items deleted from the pool appear here"):tr("Mark quotations as Sent to populate the pool")}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit" data-grow="3">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="code" sort={sort} onSort={onSort}>{tr("Code")}</SortTh>
            <SortTh k="name" sort={sort} onSort={onSort}>{tr("Description")}</SortTh>
            <SortTh k="count" sort={sort} onSort={onSort} className="tar">{tr("Times Quoted")}</SortTh>
            <SortTh k="price" sort={sort} onSort={onSort} className="tar">{tr("Last Sale Price")}</SortTh>
            <SortTh k="purchasePrice" sort={sort} onSort={onSort} className="tar">{tr("Last Purchase Price")}</SortTh>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Last Quoted")}</SortTh>
            <th>{trash?tr("Deleted"):tr("Actions")}</th>
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(p=>
            <tr key={p.id} className={bulk.has(p.id)?'is-sel':''} style={{cursor:'pointer'}} onClick={()=>setHistoryId(p.id)}>
              <SelTd bulk={bulk} id={p.id}/>
              <td style={{fontFamily:'monospace',fontSize:11,whiteSpace:'nowrap'}}>{p.code||'—'}</td>
              <td style={{wordBreak:'break-word',whiteSpace:'normal',lineHeight:1.4}}>{p.name||'—'}</td>
              <td className="tar">{p.quoteCount}</td>
              <td className="tar" style={{fontWeight:p.salePrice?600:400,color:p.salePrice?'var(--g900)':'var(--g400)'}}>{p.salePrice?money(p.salePrice,p.saleCurrency):'—'}</td>
              <td className="tar" style={{color:p.purchasePrice?'var(--g900)':'var(--g400)'}}>{p.purchasePrice?money(p.purchasePrice,p.purchaseCurrency):'—'}</td>
              <td style={{color:'var(--g500)',fontSize:12,whiteSpace:'nowrap'}}>{fmtD(p.date)||'—'}</td>
              <td>{trash?<span style={{fontSize:12,color:'var(--g500)',whiteSpace:'nowrap'}}>{p.deletedOn}</span>:<button className="ab" onClick={e=>{e.stopPropagation();openPriceModal(p);}} title={tr("Set Purchase Price")}><Ico n="edit"/></button>}</td>
            </tr>
          )}</tbody>
        </table><Pagination total={sorted.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}

      {historyRow&&<S.ProductHistoryModal row={historyRow} onClose={()=>setHistoryId(null)} onSetPrice={()=>openPriceModal(historyRow)}/>}

      {editingItem&&<div className="gdlg-bg" style={{zIndex:9999}} onClick={closeModal}>
        <div className="glass gmodal" role="dialog" aria-modal="true" style={{width:'90%',maxWidth:420}} onClick={e=>e.stopPropagation()}>
          <h3 className="gmodal-t">{tr("Set Purchase Price")}</h3>
          <div style={{marginBottom:16}}>
            <div style={{fontSize:13,fontWeight:600,color:'var(--g700)',marginBottom:2}}>{editingItem.name}</div>
            <div style={{fontSize:12,color:'var(--g500)'}}>{tr("{0} · {1} · Sale: {2}", editingItem.code||'—', editingItem.saleRef||'—', editingItem.salePrice?money(editingItem.salePrice,editingItem.saleCurrency):'—')}</div>
          </div>
          <div style={{fontSize:12.5,color:'var(--g600)',marginBottom:12}}>{tr("The pool shows the newest purchase price among the documents and the prices entered by hand; a price entered here is dated today.")}</div>
          <div style={{display:'grid',gridTemplateColumns:'1fr 120px',gap:8,marginBottom:20}}>
            <Fld label={tr("Purchase Price")}><input type="number" className="fi" value={temp.price} onChange={e=>{const v=e.target.value;setTemp(t=>({...t,price:v}));}} placeholder="0.00" min="0" step="0.01" autoFocus onKeyDown={e=>{if(e.key==='Enter')savePurchasePrice();}}/></Fld>
            <Fld label={tr("Currency")}><select className="fi" value={temp.currency} onChange={e=>{const v=e.target.value;setTemp(t=>({...t,currency:v}));}}>{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select></Fld>
          </div>
          <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
            <Btn v="bgh bsm" onClick={closeModal}>{tr("Cancel")}</Btn>
            <Btn v="bp bsm" onClick={savePurchasePrice}>{tr("Save Price")}</Btn>
          </div>
        </div>
      </div>}
    </div>);
  }

  // Expenses
  function ExpensesView(){
    const[fs,setFs]=useState({q:'',cat:'',p:'',dateFrom:'',dateTo:'',src:''});
    const{sort,onSort}=useSort();
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    // Expenses entered by hand and the charge lines of the received invoices (read-only here)
    const filtered=[...expenses,...invoiceCharges].filter(e=>{
      if(fs.src&&(fs.src==='invoice')!==!!e.fromInvoice)return false;
      if(fs.q&&![e.description,e.employee,e.src].some(x=>(x||'').toLowerCase().includes(fs.q.toLowerCase())))return false;
      // A main category also shows the expenses of its sub-categories
      if(fs.cat){const c=expCatOf(expCats,e);if(!c||(c.id!==fs.cat&&c.parentId!==fs.cat))return false;}
      if(fs.p&&e.project!==fs.p)return false;
      if(fs.dateFrom&&e.date<fs.dateFrom)return false;
      if(fs.dateTo&&e.date>fs.dateTo)return false;
      return true;
    });
    // Fed newest-first so expenses with the same date and no reference keep their newest-added-first order
    const sorted=sortRows([...filtered].reverse(),sort,{date:e=>e.date,no:e=>e.reference,employee:e=>e.employee,category:e=>expCatText(expCats,e),desc:e=>e.description,src:e=>e.src||'',project:e=>e.project,amount:e=>+(e.amount||0)});
    const total=curTotals(filtered.map(e=>[e.currency,e.amount])); // per currency
    const bulk=useBulkSelect(sorted.filter(e=>!e.fromInvoice).map(e=>e.id));
    const picked=sorted.filter(e=>bulk.has(e.id));
    // Sets one field (category / project) on every selected expense
    const bulkSet=(field,value)=>{
      if(!value)return;
      const ids=new Set(picked.map(e=>e.id));
      const patch=field==='category'?expCatFields(expCats,value):{[field]:value};
      sExp(expenses.map(x=>ids.has(x.id)?{...x,...patch}:x));
      showToast(tr('{0} updated',ids.size));
      bulk.clear();
    };
    const exportRows=rows=>exportExcel([['Date','Employee','Category','Description','Source','Reference','Amount','Currency','Project'],...rows.map(e=>[e.date,e.employee,expCatText(expCats,e),e.description,e.src||'Entered manually',e.reference,+(e.amount||0),e.currency,e.project])],'expenses');
    const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected expenses?',picked.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;
      const ids=new Set(picked.map(e=>e.id));
      sExp(expenses.filter(x=>!ids.has(x.id)));
      showToast(tr('{0} deleted',ids.size));
      bulk.clear();
    });
    return(<div className="content">
      <ExpTabs/>
      <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={tr("Search...")} active={[fs.cat,fs.p,fs.dateFrom,fs.dateTo,fs.src].filter(Boolean).length} onClear={()=>setFs(f=>({...f,cat:'',p:'',dateFrom:'',dateTo:'',src:''}))} extra={<>{filtered.length>0&&<span className="lt-note">{tr("Total: {0}", fmtCurTotals(total))}</span>} <button className="lt-btn" onClick={()=>go('exp_import')}>{tr("Import Excel")}</button></>}>
        <FilterField label={tr("Category")}><select value={fs.cat} onChange={e=>setFs(f=>({...f,cat:e.target.value}))}>
          <option value="">{tr("All Categories")}</option><ExpCatOptions cats={expCats}/>
        </select></FilterField>
        <FilterField label={tr("Source")}><select value={fs.src} onChange={e=>setFs(f=>({...f,src:e.target.value}))}>
          <option value="">{tr("All sources")}</option><option value="manual">{tr("Entered manually")}</option><option value="invoice">{tr("Invoice charges")}</option>
        </select></FilterField>
        <FilterField label={tr("Project")}><select value={fs.p} onChange={e=>setFs(f=>({...f,p:e.target.value}))}>
          <option value="">{tr("All Projects")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
        </select></FilterField>
        <FilterField label={tr("From")}><input type="date" value={fs.dateFrom} onChange={e=>setFs(f=>({...f,dateFrom:e.target.value}))}/></FilterField>
        <FilterField label={tr("To")}><input type="date" value={fs.dateTo} onChange={e=>setFs(f=>({...f,dateTo:e.target.value}))}/></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <select className="bulk-select" value="" onChange={e=>bulkSet('category',e.target.value)} aria-label={tr("Set category")}>
          <option value="">{tr("Set category…")}</option><ExpCatOptions cats={expCats}/>
        </select>
        <select className="bulk-select" value="" onChange={e=>bulkSet('project',e.target.value)} aria-label={tr("Assign to project")}>
          <option value="">{tr("Assign to project…")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
        </select>
        <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
      </BulkBar>
      {filtered.length===0?<div className="tcard"><div className="empty"><Ico n="expense" size={38}/><div className="empty-t">{tr("No expenses yet")}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
            <SortTh k="employee" sort={sort} onSort={onSort}>{tr("Employee")}</SortTh>
            <SortTh k="category" sort={sort} onSort={onSort} className="fit-grow">{tr("Category")}</SortTh>
            <SortTh k="desc" sort={sort} onSort={onSort}>{tr("Description")}</SortTh>
            <SortTh k="src" sort={sort} onSort={onSort}>{tr("Source")}</SortTh>
            <SortTh k="project" sort={sort} onSort={onSort}>{tr("Project")}</SortTh>
            <SortTh k="amount" sort={sort} onSort={onSort} className="tar">{tr("Amount")}</SortTh>
            <th>{tr("Actions")}</th>
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(e=><tr key={e.id} className={bulk.has(e.id)?'is-sel':''}>
            {e.fromInvoice?<td title={e.srcInvId?tr('Comes from the sub-supplier invoice — change it there'):tr('Comes from the received invoice — change it there')}/>:<SelTd bulk={bulk} id={e.id}/>}
            <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(e.date)}</td>
            <td style={{color:'var(--g700)'}}><div className="fit-box fb-sm">{e.employee||'—'}</div></td>
            <td className="fit-grow" style={{color:'var(--g700)'}}>{expCatText(expCats,e)||'—'}</td>
            <td style={{fontWeight:500,color:'var(--g800)'}}><div className="fit-box fb-md">{e.description||'—'}</div></td>
            <td className="exp-src"><div className="fit-box fb-sm">{e.src||'—'}</div></td>
            <td style={{color:'var(--g500)',fontSize:12}}><div className="fit-box fb-sm">{e.project||'—'}</div></td>
            <td className="tar" style={{fontWeight:700}}>{CURR[e.currency]||'£'}{fmt(+(e.amount||0))}</td>
            <td><div className="aw">{e.fromInvoice
              ?<button className="ab" title={tr('Open the invoice')} aria-label={tr('Open the invoice')} onClick={()=>{if(e.srcInvId){const d=srcInvoices.find(x=>x.id===e.srcInvId);if(d){setCur(d);go('source_invoices_form');}return;}const d=receivedInvoices.find(x=>x.id===e.riId);if(d){setCur(d);go('ri_form');}}}><Ico n="edit"/></button>
              :<>
              <button className="ab" onClick={()=>{setCur(e);go('exp_form');}}><Ico n="edit"/></button>
              <button className="ab danger" onClick={()=>askConfirm(tr('Delete this expense?'),()=>{sExp(expenses.filter(x=>x.id!==e.id));showToast(tr('Deleted'));})}><Ico n="trash"/></button>
              </>}
            </div></td>
          </tr>)}</tbody>
        </table><Pagination total={filtered.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
    </div>);
  }

  // ── PROJECT EXPENSES (paid by the group company) ──
  // Costs the group company pays for a project outside its suppliers' quotes (freight sent collect, translation…),
  // kept apart from Green Med's own expenses (ops_pexp) and never in that list. Each may be tagged with the
  // sub-supplier quote it belongs to (number and supplier kept with it, so the tag survives the quote). The project
  // shows them under Sub-supplier Indirect Costs, counted at once: they are paid.
  const ExpTabs=()=><div className="st-tabs" role="tablist" style={{marginBottom:12}}>
    {[['expenses',tr('Expenses')],['proj_expenses',tr('Project Expenses')]].map(([k,l])=>
      <button key={k} role="tab" aria-selected={view===k} className={'st-tab'+(view===k?' active':'')} onClick={()=>view!==k&&go(k)}>{l}</button>)}
  </div>;
  const mkProjExpense=()=>({id:null,date:td(),project:'',srcqId:'',srcqNumber:'',srcqSupplier:'',categoryId:'',category:'',description:'',amount:'',currency:'TRY',reference:'',notes:''});
  const pexpQuote=e=>e.srcqId?[e.srcqNumber,e.srcqSupplier].filter(Boolean).join(' · '):'';
  const handleSavePExp=e=>{const saved={...e,id:e.id||uid(),description:toSentenceCase(e.description||'')};sPExp(upsert(projExpenses,saved));showToast(tr('Saved ✓'));go('proj_expenses');};
  const handleSavePExpAndNew=e=>{const saved={...e,id:e.id||uid(),description:toSentenceCase(e.description||'')};sPExp(upsert(projExpenses,saved));showToast(tr('Saved ✓ — ready for the next one'));};

  function ProjExpensesView(){
    const[fs,setFs]=useState({q:'',p:'',qt:'',cat:'',dateFrom:'',dateTo:''});
    const{sort,onSort}=useSort();
    const{pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    const filtered=projExpenses.filter(e=>{
      if(fs.q&&![e.description,e.reference,e.srcqNumber,e.srcqSupplier].some(x=>(x||'').toLowerCase().includes(fs.q.toLowerCase())))return false;
      if(fs.p&&e.project!==fs.p)return false;
      if(fs.qt&&e.srcqId!==fs.qt)return false;
      if(fs.cat){const c=expCatOf(expCats,e);if(!c||(c.id!==fs.cat&&c.parentId!==fs.cat))return false;}
      if(fs.dateFrom&&e.date<fs.dateFrom)return false;
      if(fs.dateTo&&e.date>fs.dateTo)return false;
      return true;
    });
    const sorted=sortRows([...filtered].reverse(),sort,{date:e=>e.date,project:e=>e.project,quote:pexpQuote,category:e=>expCatText(expCats,e),desc:e=>e.description,ref:e=>e.reference,amount:e=>+(e.amount||0)});
    const total=curTotals(filtered.map(e=>[e.currency,e.amount]));
    const bulk=useBulkSelect(sorted.map(e=>e.id));
    const picked=sorted.filter(e=>bulk.has(e.id));
    const quotes=srcQuotes.filter(q=>!fs.p||q.project===fs.p);
    const exportRows=rows=>exportExcel([['Date','Project','Sub-supplier Quote','Category','Description','Company / Doc No','Amount','Currency'],
      ...rows.map(e=>[e.date,e.project,pexpQuote(e),expCatText(expCats,e),e.description,e.reference,+(e.amount||0),e.currency])],'project-expenses');
    const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected expenses?',picked.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;const ids=new Set(picked.map(e=>e.id));sPExp(projExpenses.filter(x=>!ids.has(x.id)));showToast(tr('{0} deleted',ids.size));bulk.clear();
    });
    return(<div className="content">
      <ExpTabs/>
      <div className="xf-note" style={{marginBottom:10}}>{tr("Costs the group company pays for a project outside the sub-supplier quotes (freight sent collect, translation…). They show on the project under Sub-supplier Indirect Costs, not in Expenses.")}</div>
      <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={tr("Search...")} active={[fs.p,fs.qt,fs.cat,fs.dateFrom,fs.dateTo].filter(Boolean).length}
        onClear={()=>setFs(f=>({...f,p:'',qt:'',cat:'',dateFrom:'',dateTo:''}))} onExport={()=>exportRows(sorted)}
        extra={filtered.length>0&&<span className="lt-note">{tr("Total: {0}",fmtCurTotals(total))}</span>}>
        <FilterField label={tr("Project")}><select value={fs.p} onChange={e=>setFs(f=>({...f,p:e.target.value,qt:''}))}>
          <option value="">{tr("All Projects")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
        </select></FilterField>
        <FilterField label={tr("Sub-supplier Quote")}><select value={fs.qt} onChange={e=>setFs(f=>({...f,qt:e.target.value}))}>
          <option value="">{tr("All")}</option>{quotes.map(q=><option key={q.id} value={q.id}>{[q.number,q.supplierCompany].filter(Boolean).join(' · ')}</option>)}
        </select></FilterField>
        <FilterField label={tr("Category")}><select value={fs.cat} onChange={e=>setFs(f=>({...f,cat:e.target.value}))}>
          <option value="">{tr("All Categories")}</option><ExpCatOptions cats={expCats}/>
        </select></FilterField>
        <FilterField label={tr("From")}><input type="date" value={fs.dateFrom} onChange={e=>setFs(f=>({...f,dateFrom:e.target.value}))}/></FilterField>
        <FilterField label={tr("To")}><input type="date" value={fs.dateTo} onChange={e=>setFs(f=>({...f,dateTo:e.target.value}))}/></FilterField>
      </ListTools>
      <BulkBar bulk={bulk}>
        <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
      </BulkBar>
      {filtered.length===0?<div className="tcard"><div className="empty"><Ico n="expense" size={38}/><div className="empty-t">{projExpenses.length?tr("No items match the filter"):tr("No project expenses yet")}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
            <SortTh k="project" sort={sort} onSort={onSort}>{tr("Project")}</SortTh>
            <SortTh k="quote" sort={sort} onSort={onSort}>{tr("Sub-supplier Quote")}</SortTh>
            <SortTh k="category" sort={sort} onSort={onSort}>{tr("Category")}</SortTh>
            <SortTh k="desc" sort={sort} onSort={onSort} className="fit-grow">{tr("Description")}</SortTh>
            <SortTh k="ref" sort={sort} onSort={onSort}>{tr("Company / Doc No")}</SortTh>
            <SortTh k="amount" sort={sort} onSort={onSort} className="tar">{tr("Amount")}</SortTh>
            <th>{tr("Actions")}</th>
          </tr></thead>
          <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(e=><tr key={e.id} className={bulk.has(e.id)?'is-sel':''}>
            <SelTd bulk={bulk} id={e.id}/>
            <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(e.date)}</td>
            <td style={{color:'var(--g700)'}}><div className="fit-box fb-sm">{e.project||'—'}</div></td>
            <td>{e.srcqId?<span className="mt-chip">{pexpQuote(e)}</span>:<span style={{color:'var(--g300)'}}>—</span>}</td>
            <td style={{color:'var(--g700)'}}>{expCatText(expCats,e)||'—'}</td>
            <td className="fit-grow" style={{fontWeight:500,color:'var(--g800)'}}><div className="fit-box fb-md">{e.description||'—'}</div></td>
            <td className="exp-src"><div className="fit-box fb-sm">{e.reference||'—'}</div></td>
            <td className="tar" style={{fontWeight:700}}>{CURR[e.currency]||e.currency||''}{fmt(+(e.amount||0))}</td>
            <td><div className="aw">
              <button className="ab" title={tr("Edit")} aria-label={tr("Edit")} onClick={()=>{setCur(e);go('pexp_form');}}><Ico n="edit"/></button>
              <button className="ab danger" title={tr("Delete")} aria-label={tr("Delete")} onClick={()=>askConfirm(tr('Delete this expense?'),()=>{sPExp(projExpenses.filter(x=>x.id!==e.id));showToast(tr('Deleted'));})}><Ico n="trash"/></button>
            </div></td>
          </tr>)}</tbody>
        </table><Pagination total={filtered.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
    </div>);
  }

  function ProjExpenseForm({exp:init,onSave,onSaveAndNew,onCancel}){
    const[e,setE]=useState(init);const s=(k,v)=>setE(d=>({...d,[k]:v}));
    const _initStr=useRef(JSON.stringify(init));
    const _isDirty=()=>JSON.stringify(e)!==_initStr.current;
    const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=_isDirty;
    // The project's sub-supplier quotes; a quote tagged earlier stays listed even if it moved or was deleted
    const quotes=srcQuotes.filter(q=>e.project&&q.project===e.project);
    const pickQuote=id=>{const q=srcQuotes.find(x=>x.id===id);setE(d=>({...d,srcqId:q?q.id:'',srcqNumber:q?q.number||'':'',srcqSupplier:q?q.supplierCompany||'':''}));};
    const check=()=>{if(!e.project){uiAlert(tr('Select the project'));return false;}if(!(+e.amount>0)){uiAlert(tr('Amount is required'));return false;}return true;};
    const saveAndNew=()=>{if(!check())return;onSaveAndNew(e);const fresh={...mkProjExpense(),project:e.project,currency:e.currency};setE(fresh);_initStr.current=JSON.stringify(fresh);};
    return(<div className="content"><div className="fw">
      <FormHeader parent={'expenses'} onBack={_handleCancel} title={<>{e.id?tr('Edit Project Expense'):tr('New Project Expense')}</>}>
        {!e.id&&<Btn v="bgh bsm" onClick={saveAndNew}><Ico n="plus"/>{tr('Save & New')}</Btn>}<Btn v="bp bsm" onClick={()=>check()&&onSave(e)}>{tr("Save")}</Btn>
      </FormHeader>
      <div className="fc"><div className="fct">{tr("Project Expense")}</div>
        <div className="xf-note" style={{marginBottom:12}}>{tr("Paid by the group company; shown on the project under Sub-supplier Indirect Costs.")}</div>
        <div className="fg g3">
          <Fld label={tr("Date")}><input type="date" value={e.date||''} onChange={x=>s('date',x.target.value)} className="fi"/></Fld>
          <Fld label={tr("Project")+' *'}><select value={e.project||''} onChange={x=>{const v=x.target.value;setE(d=>({...d,project:v,...(d.srcqId&&!srcQuotes.some(q=>q.id===d.srcqId&&q.project===v)?{srcqId:'',srcqNumber:'',srcqSupplier:''}:{})}));}} className="fi">
            <option value="">{tr("— Select —")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.number?(p.number+' - '):''}{p.name}</option>)}</select></Fld>
          <Fld label={tr("Sub-supplier Quote")}><select value={e.srcqId||''} onChange={x=>pickQuote(x.target.value)} className="fi" disabled={!e.project}>
            <option value="">{e.project?tr("— None —"):tr("Select the project first")}</option>
            {quotes.map(q=><option key={q.id} value={q.id}>{[q.number,q.supplierCompany].filter(Boolean).join(' · ')}</option>)}
            {e.srcqId&&!quotes.some(q=>q.id===e.srcqId)&&<option value={e.srcqId}>{pexpQuote(e)}</option>}
          </select></Fld>
        </div>
        <div className="fg g3" style={{marginTop:12,gridTemplateColumns:'1fr 2fr 1fr'}}>
          <Fld label={tr("Category")}><select value={(expCatOf(expCats,e)||{}).id||''} onChange={x=>{const v=x.target.value;setE(d=>({...d,...expCatFields(expCats,v)}));}} className="fi"><option value="">{tr("— Select —")}</option><ExpCatOptions cats={expCats}/></select></Fld>
          <Fld label={tr("Description")}><input value={e.description||''} onChange={x=>s('description',x.target.value)} className="fi" placeholder={tr("e.g. freight sent collect for the supplier's shipment")}/></Fld>
          <Fld label={tr("Amount")}><div style={{display:'flex',gap:6}}>
            <input type="number" value={e.amount||''} onChange={x=>s('amount',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01" style={{flex:1,minWidth:0}}/>
            <select value={e.currency||'TRY'} onChange={x=>s('currency',x.target.value)} className="fi" style={{width:96}} aria-label={tr("Currency")}>{Object.entries(CURR).map(([c,v])=><option key={c} value={c}>{c} ({v})</option>)}</select>
          </div></Fld>
        </div>
        <div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Company / Doc No")}><input value={e.reference||''} onChange={x=>s('reference',x.target.value)} className="fi" placeholder={tr("e.g. Yurtiçi Kargo · 123456")}/></Fld>
          <Fld label={tr("Notes")}><input value={e.notes||''} onChange={x=>s('notes',x.target.value)} className="fi"/></Fld>
        </div>
      </div>
      <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn>{!e.id&&<Btn v="bgh bsm" onClick={saveAndNew}><Ico n="plus"/>{tr('Save & New')}</Btn>}<Btn v="bp bsm" onClick={()=>check()&&onSave(e)}>{tr("Save")}</Btn></div>
    </div></div>);
  }

  // Bulk Expense Import — staff (often abroad) send a monthly expense sheet; this previews
  // the parsed rows (category/project matched against existing lists, likely duplicates
  // pre-unchecked) so nothing posts to the ledger without a look, then commits on demand.
  function ExpenseImportView(){
    const[rows,setRows]=useState(null);
    const fileRef=useRef();
    // A category cell may hold the code ("01.02"), the name, "code name", or one of the old English starter names
    const matchCat=v=>{
      const raw=String(v||'').trim(),t=raw.toLowerCase();if(!t)return null;
      const by=f=>expCats.find(c=>f(c).toLowerCase()===t);
      // Spreadsheets turn a code like 01.02 into the number 1.02, so numeric codes also match by value
      const num=raw!==''&&isFinite(+raw)?+raw:null;
      const byNum=num==null?null:expCats.find(c=>c.code&&isFinite(+c.code)&&+c.code===num);
      return by(c=>c.code||'')||byNum||by(c=>c.name)||by(c=>expCatLabel(c))||(EXP_CAT_TR[raw]?expCats.find(c=>c.name===EXP_CAT_TR[raw]):null)||null;
    };
    const allEmployeeNames=(LS.get('gm_users')||[]).map(u=>`${u.firstName||''} ${u.lastName||''}`.trim()||u.username).filter(Boolean);
    dirtyCheckRef.current=()=>!!(rows&&rows.length>0);

    const handleFile=(ev)=>{
      const file=ev.target.files[0];
      if(!file)return;
      const isCSV=file.name.toLowerCase().endsWith('.csv');
      const reader=new FileReader();
      reader.onload=evt=>{
        try{
          const wb=XLSX.read(evt.target.result,{type:isCSV?'string':'binary'});
          const ws=wb.Sheets[wb.SheetNames[0]];
          const raw=XLSX.utils.sheet_to_json(ws,{header:1,defval:''});
          if(!raw||raw.length===0){uiAlert(tr('No data found in file'));return;}
          const headerMap=raw[0].map(h=>IMPORT_HEADER_ALIASES(h));
          if(!headerMap.includes('amount')&&!headerMap.includes('desc')){
            uiAlert(tr('Could not find Amount/Description columns in the first row. Use "Download Template" to get the expected headers.'));
            return;
          }
          const parsed=[];
          for(let i=1;i<raw.length;i++){
            const row=raw[i];
            if(!row||row.every(c=>String(c||'').trim()===''))continue;
            const obj={};
            headerMap.forEach((key,idx)=>{if(key)obj[key]=String(row[idx]??'').trim();});
            if(!obj.amount&&!obj.desc)continue;
            const catMatch=matchCat(obj.category);
            const projMatch=projects.find(p=>p.name.toLowerCase()===(obj.project||'').toLowerCase());
            const empMatch=allEmployeeNames.find(n=>n.toLowerCase()===(obj.employee||'').toLowerCase());
            // "$", "Dolar", "€", "TL"… are recognised; anything else stays empty and must be chosen (never silently GBP)
            const cur=parseCurrency(obj.currency);
            const isDup=expenses.some(x=>x.date===obj.date&&String(+x.amount||0)===String(+obj.amount||0)&&(x.description||'').toLowerCase().trim()===(obj.desc||'').toLowerCase().trim());
            parsed.push({
              _rid:uid(),
              date:obj.date||td(),
              employee:empMatch||'',
              categoryId:catMatch?catMatch.id:'',
              description:obj.desc||'',
              reference:obj.reference||'',
              amount:obj.amount||'',
              currency:cur,
              project:projMatch?projMatch.name:'',
              notes:obj.notes||'',
              _include:!isDup,
              _dup:isDup,
              _catUnmatched:!!obj.category&&!catMatch,
              _projUnmatched:!!obj.project&&!projMatch,
              _empUnmatched:!!obj.employee&&!empMatch,
            });
          }
          if(parsed.length===0){uiAlert(tr('No valid rows found'));return;}
          setRows(parsed);
        }catch(err){
          console.error('Import error:',err);
          uiAlert(tr('Import error: ')+err.message);
        }
      };
      reader.onerror=()=>uiAlert(tr('Failed to read file'));
      ensureXLSX().then(()=>{if(isCSV)reader.readAsText(file);else reader.readAsBinaryString(file);},libLoadFailed);
      ev.target.value='';
    };

    const updateRow=(rid,field,val)=>setRows(rs=>rs.map(r=>r._rid===rid?{...r,[field]:val}:r));
    const toggleInclude=rid=>setRows(rs=>rs.map(r=>r._rid===rid?{...r,_include:!r._include}:r));
    const includedCount=rows?rows.filter(r=>r._include).length:0;

    const handleCommit=()=>{
      const toImport=rows.filter(r=>r._include);
      const invalid=toImport.filter(r=>!r.amount||isNaN(+r.amount)||+r.amount<=0);
      if(invalid.length>0){uiAlert(tr("{0} selected row(s) have a missing/invalid amount. Fix or uncheck them first.", invalid.length));return;}
      const noCur=toImport.filter(r=>!r.currency);
      if(noCur.length>0){uiAlert(tr("{0} selected row(s) have no currency. Choose it or uncheck them first.", noCur.length));return;}
      const newExpenses=toImport.map(r=>({id:uid(),date:r.date||td(),employee:r.employee,...expCatFields(expCats,r.categoryId),description:r.description,reference:r.reference,amount:r.amount,currency:r.currency,project:r.project,notes:r.notes}));
      sExp([...expenses,...newExpenses]);
      showToast(tr("✓ {0} expenses imported", newExpenses.length));
      go('expenses');
    };

    const downloadTemplate=()=>exportExcel([
      ['Date','Employee','Category','Description','Reference','Amount','Currency','Project','Notes'],
      [td(),'Jane Doe','Travel','Taxi to airport','R-1234',24.5,'GBP','','']
    ],'expense-import-template');

    return(<div className="content">
      <FormHeader parent={'expenses'} onBack={()=>go('expenses')} title={<>{tr("Import Expenses")}</>}>
        <Btn v="bgh bsm" onClick={downloadTemplate}><Ico n="dl"/>{tr("Download Template")}</Btn>
        <Btn v="bgh bsm" onClick={()=>fileRef.current&&fileRef.current.click()}><Ico n="upload"/>{tr("Choose File")}</Btn>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{display:'none'}} onChange={handleFile}/>
      </FormHeader>

      {!rows&&<div className="tcard"><div className="empty"><Ico n="expense" size={38}/><div className="empty-t">{tr("No file selected yet")}</div><div className="empty-s">{tr("Download the template, fill it in, then choose the file to preview before importing.")}</div></div></div>}

      {rows&&(<>
        <div style={{display:'flex',gap:14,alignItems:'center',marginBottom:12,fontSize:12.5,color:'var(--g600)',flexWrap:'wrap'}}>
          <span>{tr("{0} rows parsed", rows.length)}</span>
          <span>·</span>
          <span style={{fontWeight:700,color:'var(--gm-500)'}}>{tr("{0} selected to import", includedCount)}</span>
          {rows.some(r=>r._dup)&&<span style={{color:'var(--amber)'}}>{tr("· {0} possible duplicate(s) unchecked automatically", rows.filter(r=>r._dup).length)}</span>}
        </div>
        <div className="tcard" style={{overflowX:'auto'}}>
          <table className="ie" style={{tableLayout:'auto',minWidth:1100}}>
            <thead><tr>
              <th style={{width:'3%'}}></th>
              <th style={{width:'8%',textAlign:'left'}}>{tr("Date")}</th>
              <th style={{width:'12%',textAlign:'left'}}>{tr("Employee")}</th>
              <th style={{width:'11%',textAlign:'left'}}>{tr("Category")}</th>
              <th style={{width:'24%',textAlign:'left'}}>{tr("Description")}</th>
              <th style={{width:'10%',textAlign:'left'}}>{tr("Reference")}</th>
              <th style={{width:'8%',textAlign:'right'}}>{tr("Amount")}</th>
              <th style={{width:'6%',textAlign:'left'}}>{tr("Ccy")}</th>
              <th style={{width:'13%',textAlign:'left'}}>{tr("Project")}</th>
              <th style={{width:'5%'}}></th>
            </tr></thead>
            <tbody>{rows.map(r=>{
              const invalidAmount=!r.amount||isNaN(+r.amount)||+r.amount<=0;
              return(
              <tr key={r._rid} style={{background:r._dup?'#fff7ed':(invalidAmount&&r._include?'#fef2f2':undefined)}}>
                <td style={{textAlign:'center'}}><input type="checkbox" checked={r._include} onChange={()=>toggleInclude(r._rid)}/></td>
                <td><input type="date" value={r.date} onChange={x=>updateRow(r._rid,'date',x.target.value)} style={{width:'100%'}}/></td>
                <td>
                  <select value={r.employee} onChange={x=>updateRow(r._rid,'employee',x.target.value)} style={{width:'100%',...(r._empUnmatched?{border:'1.5px solid var(--amber)'}:{})}}>
                    <option value="">{tr("— Select —")}</option>
                    {allEmployeeNames.map(n=><option key={n} value={n}>{n}</option>)}
                  </select>
                </td>
                <td>
                  <select value={r.categoryId} onChange={x=>updateRow(r._rid,'categoryId',x.target.value)} style={{width:'100%',...(r._catUnmatched?{border:'1.5px solid var(--amber)'}:{})}}>
                    <option value="">{tr("— Select —")}</option>
                    <ExpCatOptions cats={expCats}/>
                  </select>
                </td>
                <td><input value={r.description} onChange={x=>updateRow(r._rid,'description',x.target.value)} style={{width:'100%'}}/></td>
                <td><input value={r.reference} onChange={x=>updateRow(r._rid,'reference',x.target.value)} style={{width:'100%'}}/></td>
                <td><input type="number" value={r.amount} onChange={x=>updateRow(r._rid,'amount',x.target.value)} style={{width:'100%',textAlign:'right',...(invalidAmount?{border:'1.5px solid var(--red)'}:{})}}/></td>
                <td>
                  <select value={r.currency} onChange={x=>updateRow(r._rid,'currency',x.target.value)} style={{width:'100%',...(!r.currency?{border:'1.5px solid var(--amber)'}:{})}} title={!r.currency?tr("Currency not recognised — choose it"):undefined}>
                    {!r.currency&&<option value="">—</option>}
                    {Object.keys(CURR).map(c=><option key={c} value={c}>{c}</option>)}
                  </select>
                </td>
                <td>
                  <select value={r.project} onChange={x=>updateRow(r._rid,'project',x.target.value)} style={{width:'100%',...(r._projUnmatched?{border:'1.5px solid var(--amber)'}:{})}}>
                    <option value="">{tr("— None —")}</option>
                    {projects.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
                  </select>
                </td>
                <td style={{textAlign:'center'}}>{r._dup&&<span title={tr("Looks like it might already exist in Expenses")}>⚠</span>}</td>
              </tr>);
            })}</tbody>
          </table>
        </div>
        <div style={{display:'flex',justifyContent:'flex-end',marginTop:16}}>
          <Btn v="bp bsm" onClick={handleCommit} disabled={includedCount===0}>{tr("Import {0} Expense{1}", includedCount, includedCount===1?'':'s')}</Btn>
        </div>
      </>)}
    </div>);
  }

  // Expense categories: a coded list of main categories and their sub-categories. Codes are typed by the user and
  // must be unique; each change is saved straight away.
  function ExpCatsView(){
    const[dlg,setDlg]=useState(null); // {id?, code, name, parentId}
    useEscape(()=>setDlg(null),!!dlg);
    const tree=expCatTree(expCats);
    const mains=tree.filter(r=>r.depth===0).map(r=>r.c);
    const used=id=>[...expenses,...invoiceCharges,...srcCharges].filter(e=>e.categoryId===id).length;
    const subsOf=id=>expCats.filter(c=>c.parentId===id);
    const save=()=>{
      const code=(dlg.code||'').trim(),name=toTitleCase(dlg.name||'');
      if(!code){uiAlert(tr('Enter the category code'));return;}
      if(!name){uiAlert(tr('Enter the category name'));return;}
      if(expCats.some(c=>c.id!==dlg.id&&(c.code||'').toLowerCase()===code.toLowerCase())){uiAlert(tr('Code {0} is already used',code));return;}
      if(expCats.some(c=>c.id!==dlg.id&&(c.parentId||null)===(dlg.parentId||null)&&c.name.toLowerCase()===name.toLowerCase())){uiAlert(tr('A category named "{0}" already exists here',name));return;}
      const rec={id:dlg.id||uid(),code,name,parentId:dlg.parentId||null};
      sExpCats(dlg.id?expCats.map(c=>c.id===rec.id?{...c,...rec}:c):[...expCats,rec]);
      // Expenses keep the category name too, so a rename is copied to them
      if(dlg.id&&expenses.some(e=>e.categoryId===rec.id&&e.category!==name))sExp(expenses.map(e=>e.categoryId===rec.id?{...e,category:name}:e));
      setDlg(null);showToast(tr('Saved ✓'));
    };
    const del=c=>{
      if(subsOf(c.id).length){uiAlert(tr('Delete or move its sub-categories first'));return;}
      if(used(c.id)){uiAlert(tr('Used by {0} expense(s) — change their category first',used(c.id)));return;}
      askConfirm(tr('Delete "{0}"?',expCatLabel(c)),()=>{sExpCats(expCats.filter(x=>x.id!==c.id));showToast(tr('Deleted'));});
    };
    const exportList=()=>exportExcel([['Code','Category','Main Category Code','Main Category','Expenses'],
      ...tree.map(({c})=>{const m=c.parentId&&expCats.find(x=>x.id===c.parentId);return[c.code||'',c.name,m?m.code||'':'',m?m.name:'',used(c.id)];})],'expense-categories');
    // A main category with sub-categories cannot itself become a sub-category (two levels only)
    const parentChoices=dlg?mains.filter(m=>m.id!==dlg.id):[];
    const canMove=dlg&&!(dlg.id&&subsOf(dlg.id).length);
    return(<div className="content"><div className="fw" style={{maxWidth:820}}>
      <FormHeader parent={'expenses'} onBack={()=>go('expenses')} title={<>{tr("Expense Categories")}</>}>
        {expCats.length>0&&<Btn v="bgh bsm" onClick={exportList}>{tr("Export to Excel")}</Btn>}
        <Btn v="bp bsm" onClick={()=>setDlg({code:'',name:'',parentId:null})}><Ico n="plus"/>{tr("New Main Category")}</Btn>
      </FormHeader>
      {tree.length===0?<div className="tcard"><div className="empty"><Ico n="tag" size={38}/><div className="empty-t">{tr("No categories yet")}</div></div></div>:
      <div className="tcard"><table className="dt dt-fit" data-grow="2">
        <thead><tr><th>{tr("Code")}</th><th>{tr("Category")}</th><th className="tar">{tr("Expenses")}</th><th className="tar">{tr("Actions")}</th></tr></thead>
        <tbody>{tree.map(({c,depth})=><tr key={c.id}>
          <td>{c.code?<span className="dn">{c.code}</span>:<span className="mt-none">{tr("No code")}</span>}</td>
          <td style={depth?{paddingLeft:30,color:'var(--g700)'}:{fontWeight:600,color:'var(--g900)'}}>{depth?<span style={{color:'var(--g300)',marginRight:6}}>└</span>:null}{c.name}</td>
          <td className="tar">{used(c.id)||'—'}</td>
          <td className="tar"><div style={{display:'inline-flex',gap:6}}>
            {!depth&&<button className="ab" onClick={()=>setDlg({code:'',name:'',parentId:c.id})}><Ico n="plus"/>{tr("Sub-category")}</button>}
            <button className="ab" onClick={()=>setDlg({id:c.id,code:c.code||'',name:c.name,parentId:c.parentId||null})} aria-label={tr("Edit")} title={tr("Edit")}><Ico n="edit"/></button>
            <button className="ab danger" onClick={()=>del(c)} aria-label={tr("Delete")} title={tr("Delete")}><Ico n="trash"/></button>
          </div></td>
        </tr>)}</tbody>
      </table></div>}
      {dlg&&<div className="mt-overlay" onClick={()=>setDlg(null)}>
        <div className="mt-dialog" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()} style={{width:480}}>
          <div className="mt-dialog-h">
            <div><div className="mt-dialog-k">{tr("Expense Categories")}</div><div className="mt-dialog-t">{dlg.id?tr("Edit Category"):dlg.parentId?tr("New Sub-category"):tr("New Main Category")}</div></div>
            <button className="ab" onClick={()=>setDlg(null)} aria-label={tr("Close")}><Ico n="x"/></button>
          </div>
          <div className="mt-dialog-b">
            <div className="fg" style={{gridTemplateColumns:'140px 1fr',gap:10}}>
              <Fld label={tr("Code *")}><input className="fi" value={dlg.code} autoFocus onChange={e=>{const v=e.target.value;setDlg(d=>({...d,code:v}));}} onKeyDown={e=>{if(e.key==='Enter')save();}}/></Fld>
              <Fld label={tr("Category Name *")}><input className="fi" value={dlg.name} onChange={e=>{const v=e.target.value;setDlg(d=>({...d,name:v}));}} onKeyDown={e=>{if(e.key==='Enter')save();}}/></Fld>
            </div>
            <Fld label={tr("Main Category")}><select className="fi" value={dlg.parentId||''} disabled={!canMove} onChange={e=>{const v=e.target.value||null;setDlg(d=>({...d,parentId:v}));}}>
              <option value="">{tr("— None (main category) —")}</option>
              {parentChoices.map(m=><option key={m.id} value={m.id}>{expCatLabel(m)}</option>)}
            </select></Fld>
            {!canMove&&<div style={{fontSize:12,color:'var(--g500)'}}>{tr("It has sub-categories, so it stays a main category.")}</div>}
          </div>
          <div className="mt-dialog-f">
            <Btn v="bgh bsm" onClick={()=>setDlg(null)}>{tr("Cancel")}</Btn>
            <Btn v="bp bsm" onClick={save}>{tr("Save")}</Btn>
          </div>
        </div>
      </div>}
    </div></div>);
  }

  function CustomersView(){
    const[q,setQ]=useState('');
    const{sort,onSort}=useSort('company','asc');
    const {pg,ps,setPg,setPs}=usePagination(q+JSON.stringify(sort));
    const typeLabel=obTypeLabel;
    // Contact person, email and phone live on the statement page, but search still finds them
    const ql=q.toLowerCase(),qd=q.replace(/\D/g,'');
    const f=sortRows(customers.filter(c=>[c.contact,c.company,c.email,c.phone].some(x=>(x||'').toLowerCase().includes(ql))||(qd.length>=3&&(c.phone||'').replace(/\D/g,'').includes(qd))),sort,
      {company:c=>c.company||c.contact,type:typeLabel});
    // Debit, credit and balance per currency, the same for every contact (see obContactLedger)
    const pos=c=>{
      const{byCur}=obContactLedger(c,ledgerData);
      const pick=k=>obCurList(Object.fromEntries(Object.entries(byCur).map(([cur,x])=>[cur,x[k]])));
      return{d:pick('debit'),c:pick('credit'),b:pick('balance')};
    };
    const none=<span style={{color:'var(--g300)'}}>—</span>;
    const cell=list=>list.length?list.map(([cur,v])=><div key={cur} className="ct-plain">{obCurFmt(cur,v)}</div>):none;
    const balCell=list=>list.length?list.map(([cur,v])=><div key={cur} className={v>0?'ct-recv':'ct-pay'}>{obCurFmt(cur,Math.abs(v))}<span className="ct-bal-tag">{obBalTag(v)}</span></div>):none;
    const txt=l=>l.map(([cur,v])=>obCurFmt(cur,v)).join(' · ');
    const openStatement=c=>{setSelectedContactId(c.id);go('cust_statement');};
    const bulk=useBulkSelect(f.map(c=>c.id));
    const picked=f.filter(c=>bulk.has(c.id));
    // A contact named on any sales or purchase document or bank transaction is kept by the bulk delete
    const inUse=c=>{
      const n=normName(c.company);
      const named=d=>!!n&&normName(d.client&&d.client.company)===n;
      const supplied=d=>d.supplierId===c.id||(!!n&&normName(d.supplierCompany)===n);
      return salesQuotes.some(named)||salesInvoices.some(named)||[...purchaseQuotes,...purchaseOrders,...receivedInvoices,...srcQuotes,...srcInvoices].some(supplied)||bankTx.some(t=>t.contactId===c.id)||virmans.some(v=>v.debitId===c.id||v.creditId===c.id);
    };
    const pickedFree=picked.filter(c=>!inUse(c));
    const bulkDelete=()=>{
      const kept=picked.length-pickedFree.length;
      askGlobalConfirm(tr('Delete {0} contacts?',pickedFree.length)+(kept?' '+tr('{0} selected contacts appear on documents and will be kept.',kept):''),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
        if(!ok)return;
        const ids=new Set(pickedFree.map(c=>c.id));
        sCust(customers.filter(x=>!ids.has(x.id)));
        showToast(tr('{0} deleted',ids.size));
        bulk.clear();
      });
    };
    return(<div className="content">
      <ListTools q={q} onQ={setQ} placeholder={tr("Search...")}/>
      <BulkBar bulk={bulk}>
        <BulkBtn onClick={()=>exportExcel([['Company','Contact','Email','Phone','Type','Address','Debit','Credit','Balance'],...picked.map(c=>{const p=pos(c);return[c.company||'',c.contact||'',c.email||'',c.phone||'',typeLabel(c),c.address||'',txt(p.d),txt(p.c),p.b.map(([cur,v])=>obCurFmt(cur,Math.abs(v))+' '+obBalTag(v)).join(' · ')];})],'contacts')}>{tr("Export selected")}</BulkBtn>
        <BulkBtn icon="trash" danger badge={pickedFree.length} disabled={!pickedFree.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
      </BulkBar>
      {f.length===0?<div className="tcard"><div className="empty"><Ico n="customers" size={38}/><div className="empty-t">{tr("No customers yet")}</div></div></div>:(
        <div className="tcard"><table className="dt dt-fit">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="company" sort={sort} onSort={onSort} className="fit-grow">{tr("Company")}</SortTh>
            <SortTh k="type" sort={sort} onSort={onSort}>{tr("Type")}</SortTh>
            <th className="tar">{tr("Debit")}</th><th className="tar">{tr("Credit")}</th><th className="tar">{tr("Balance")}</th>
            <th>{tr("Actions")}</th>
          </tr></thead>
          <tbody>{f.slice((pg-1)*ps,pg*ps).map(c=>{const p=pos(c);return(<tr key={c.id} className={'ct-row'+(bulk.has(c.id)?' is-sel':'')} onClick={()=>openStatement(c)}>
            <SelTd bulk={bulk} id={c.id}/>
            <td className="fit-grow" style={{fontWeight:500}}>{c.company||'—'}</td>
            <td style={{color:'var(--g600)',fontSize:12}}>{typeLabel(c)}{c.groupCompany&&(c.type==='supplier'||c.type==='both')&&<div><span className="mt-tag ok">{tr("Group")}</span></div>}</td>
            <td className="tar">{cell(p.d)}</td>
            <td className="tar">{cell(p.c)}</td>
            <td className="tar">{balCell(p.b)}</td>
            <td onClick={e=>e.stopPropagation()}><div className="aw">
              <button className="ab" onClick={()=>openStatement(c)} title={tr("Statement")} aria-label={tr("Statement")}><Ico n="eye"/></button>
              <button className="ab" onClick={()=>{setCur(c);go('cust_form');}} title={tr("Edit")} aria-label={tr("Edit")}><Ico n="edit"/></button>
              <button className="ab danger" onClick={()=>inUse(c)?uiAlert(tr('"{0}" appears on documents or bank transactions, so it cannot be deleted.',c.company||c.contact)):askConfirm(tr("Delete \"{0}\"?", c.company||c.contact),()=>{sCust(customers.filter(x=>x.id!==c.id));showToast(tr('Deleted'));})}><Ico n="trash"/></button>
            </div></td>
          </tr>);})}</tbody>
        </table><Pagination total={f.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}
    </div>);
  }

  function CustomerForm({cust:init,onSave,onCancel}){
    const[c,setC]=useState(init);const s=(k,v)=>setC(d=>({...d,[k]:v}));
    const _initStr=useRef(JSON.stringify(init));
    const _isDirty=()=>JSON.stringify(c)!==_initStr.current;
    const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=_isDirty;
    const handleSave=async()=>{
      const norm={...c,company:toTitleCase(c.company),contact:toTitleCase(c.contact),email:(c.email||'').trim().toLowerCase(),address:addrCase(c.address),notes:toSentenceCase(c.notes)};
      const nameField=norm.company?'company':'contact';
      const nameVal=norm.company||norm.contact;
      const dup=findCaseInsensitiveDup(customers,nameField,nameVal,norm.id);
      if(dup&&!(await askDuplicateOk('customer',nameVal)))return;
      onSave(norm);
    };
    return(<div className="content"><div className="fw">
      <FormHeader parent={'customers'} onBack={_handleCancel} title={<>{c.id?tr('Edit Customer'):tr('New Customer')}</>}>
        <Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn>
      </FormHeader>
      <div className="fc"><div className="fct">{tr("Customer Info")}</div>
        <div className="fg g-2-1"><Fld label={tr("Company Name *")}><input value={c.company||''} onChange={e=>s('company',e.target.value)} className="fi" placeholder={tr("Acme Ltd")} required/></Fld><Fld label={tr("Relationship")}><select value={c.type||'customer'} onChange={e=>s('type',e.target.value)} className="fi"><option value="customer">{tr("Customer")}</option><option value="supplier">{tr("Supplier")}</option><option value="both">{tr("Both")}</option><option value="source">{tr("Sub-supplier")}</option><option value="owner">{tr("Partner")}</option><option value="employee">{tr("Employee")}</option><option value="expense">{tr("Expense")}</option></select></Fld></div>
        {(c.type==='supplier'||c.type==='both')&&<label className="mt-check"><input type="checkbox" checked={!!c.groupCompany} onChange={e=>s('groupCompany',e.target.checked)}/><span><b>{tr("Group company")}</b> — {tr("our own company (e.g. Egefe): its purchase documents also record the sub-supplier, sub-supplier price and shipment")}</span></label>}
        <div className="fg g3" style={{marginTop:12}}><Fld label={tr("Contact Person")}><input value={c.contact||''} onChange={e=>s('contact',e.target.value)} className="fi" placeholder={tr("John Smith")}/></Fld><Fld label={tr("Email")}><input type="email" value={c.email||''} onChange={e=>s('email',e.target.value)} className="fi"/></Fld><Fld label={tr("Phone")}><input value={c.phone||''} onChange={e=>s('phone',e.target.value)} className="fi"/></Fld></div>
        <div className="fg g2" style={{marginTop:12}}><Fld label={tr("Address")}><textarea value={c.address||''} onChange={e=>s('address',e.target.value)} rows={4} className="fi"/></Fld><Fld label={tr("Notes")}><textarea value={c.notes||''} onChange={e=>s('notes',e.target.value)} rows={4} className="fi"/></Fld></div>
      </div>
      <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn></div>
    </div></div>);
  }

  // Documents View
  function DocumentsView(){
    const{sort,onSort}=useSort();
    useEscape(()=>setShowDocForm(false),showDocForm&&!!docToEdit);
    const[q,setQ]=useState('');
    const {pg,ps,setPg,setPs}=usePagination(q+JSON.stringify(sort));
    // Fed newest-first so documents uploaded the same day keep their newest-added-first order
    const ql=q.trim().toLowerCase();
    const rows=sortRows([...documents].reverse().filter(d=>!ql||[d.name,d.category].some(x=>(x||'').toLowerCase().includes(ql))),sort,{date:d=>d.uploadDate,name:d=>d.name,category:d=>d.category,type:d=>d.fileType});
    const bulk=useBulkSelect(rows.map(d=>d.id));
    const picked=rows.filter(d=>bulk.has(d.id));
    const docCats=[...new Set(documents.map(d=>d.category).filter(Boolean))].sort();
    const[zipBusy,setZipBusy]=useState(false);
    const bulkZip=async()=>{
      setZipBusy(true);
      const done=await downloadFilesZip(picked.map(d=>({name:d.name+(d.fileType==='application/pdf'?'.pdf':'.jpg'),dataUrl:d.file})),'documents');
      setZipBusy(false);
      if(done){showToast(tr('{0} files downloaded',picked.length));bulk.clear();}
    };
    const bulkCategory=value=>{
      if(!value)return;
      const ids=new Set(picked.map(d=>d.id));
      sDocs(documents.map(x=>ids.has(x.id)?{...x,category:value}:x));
      showToast(tr('{0} updated',ids.size));
      bulk.clear();
    };
    const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected documents?',picked.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;
      const ids=new Set(picked.map(d=>d.id));
      sDocs(documents.filter(x=>!ids.has(x.id)));
      showToast(tr('{0} deleted',ids.size));
      bulk.clear();
    });

    return(<div className="content">
      {documents.length>0&&<ListTools q={q} onQ={setQ} placeholder={tr("Search name or category...")}/>}
      <BulkBar bulk={bulk}>
        <BulkBtn icon="dl" disabled={zipBusy} onClick={bulkZip}>{zipBusy?tr('Preparing…'):tr('Download')}</BulkBtn>
        {docCats.length>0&&<select className="bulk-select" value="" onChange={e=>bulkCategory(e.target.value)} aria-label={tr("Set category")}>
          <option value="">{tr("Set category…")}</option>{docCats.map(c=><option key={c} value={c}>{c}</option>)}
        </select>}
        <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
      </BulkBar>

      {documents.length===0&&(
        <div style={{padding:80,textAlign:'center',color:'var(--g400)'}}>
          <div style={{fontSize:48,marginBottom:16}}>📄</div>
          <div style={{fontSize:14,fontWeight:600,marginBottom:6}}>{tr("No documents yet")}</div>
          <div style={{fontSize:13}}>{tr("Upload your first document to get started")}</div>
        </div>
      )}

      {documents.length>0&&(
        <div className="tcard"><table className="dt dt-fit" data-grow="3">
          <thead><tr>
            <SelTh bulk={bulk}/>
            <SortTh k="date" sort={sort} onSort={onSort}>{tr("Upload Date")}</SortTh>
            <SortTh k="name" sort={sort} onSort={onSort}>{tr("Document Name")}</SortTh>
            <SortTh k="category" sort={sort} onSort={onSort}>{tr("Category")}</SortTh>
            <SortTh k="type" sort={sort} onSort={onSort}>{tr("Type")}</SortTh>
            <th>{tr("Actions")}</th>
          </tr></thead>
          <tbody>{rows.slice((pg-1)*ps,pg*ps).map(d=><tr key={d.id} className={bulk.has(d.id)?'is-sel':''}>
            <SelTd bulk={bulk} id={d.id}/>
            <td style={{color:'var(--g600)',fontSize:12}}>{fmtD(d.uploadDate)}</td>
            <td style={{fontWeight:500}}>{d.name}</td>
            <td style={{color:'var(--g700)',fontSize:13}}>{d.category||'—'}</td>
            <td><span style={{padding:'2px 8px',borderRadius:4,fontSize:11,fontWeight:600,background:d.fileType==='application/pdf'?'var(--redl)':'var(--bluel)',color:d.fileType==='application/pdf'?'var(--red)':'var(--blue)'}}>{d.fileType==='application/pdf'?tr('PDF'):tr('JPG')}</span></td>
            <td><div className="aw">
              <button className="ab" onClick={()=>{
                const link=document.createElement('a');
                link.href=d.file;
                link.download=d.name+(d.fileType==='application/pdf'?'.pdf':'.jpg');
                link.click();
              }}><Ico n="dl"/>{tr("Download")}</button>
              <button className="ab" onClick={()=>{setDocToEdit(d);setShowDocForm(true);}}><Ico n="edit"/></button>
              <button className="ab danger" onClick={()=>askConfirm(tr("Delete \"{0}\"?", d.name),()=>{sDocs(documents.filter(x=>x.id!==d.id));showToast(tr('Deleted'));})}><Ico n="trash"/></button>
            </div></td>
          </tr>)}</tbody>
        </table><Pagination total={rows.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
      )}

      {/* Upload Form Modal */}
      {showDocForm&&docToEdit&&<div className="gdlg-bg" style={{zIndex:1000}} onClick={()=>setShowDocForm(false)}>
        <div className="glass gmodal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()} style={{width:500,maxWidth:'90vw'}}>
          <div className="gmodal-t">{docToEdit.id?tr('Edit Document'):tr('Upload Document')}</div>
          <S.DocumentForm doc={docToEdit} onSave={(d)=>{
            const doc={...d,id:d.id||uid(),uploadDate:d.uploadDate||td()};
            sDocs(doc.id&&documents.find(x=>x.id===doc.id)?documents.map(x=>x.id===doc.id?doc:x):[...documents,doc]);
            setShowDocForm(false);
            showToast(tr('Document saved'));
          }} onCancel={()=>setShowDocForm(false)}/>
        </div>
      </div>}
    </div>);
  }

  function DocumentForm({doc:init,onSave,onCancel}){
    const[d,setD]=useState(init);
    const s=(k,v)=>setD(x=>({...x,[k]:v}));
    
    const handleFileUpload=(e)=>{
      const f=e.target.files[0];
      if(!f)return;
      if(!f.type.match(/^(application\/pdf|image\/jpeg|image\/jpg)$/)){
        uiAlert(tr('Please select a PDF or JPG file'));
        return;
      }
      const r=new FileReader();
      r.onload=()=>{
        s('file',r.result);
        s('fileType',f.type);
      };
      r.readAsDataURL(f);
    };

    return(<div>
      <div style={{marginBottom:12}}><Fld label={tr("Document Name")}><input value={d.name||''} onChange={e=>s('name',e.target.value)} className="fi" placeholder={tr("Enter document name...")}/></Fld></div>
      <div style={{marginBottom:12}}><Fld label={tr("Category")}><input value={d.category||''} onChange={e=>s('category',e.target.value)} className="fi" placeholder={tr("e.g. Legal, Financial, HR...")}/></Fld></div>
      <div style={{marginBottom:12}}>
        <Fld label={tr("Upload File (PDF or JPG)")}>
          <input type="file" accept="application/pdf,image/jpeg,image/jpg" onChange={handleFileUpload} className="fi" style={{padding:'8px'}}/>
        </Fld>
      </div>
      {d.file&&<div style={{marginBottom:12,padding:12,background:'var(--g50)',borderRadius:8,fontSize:12,color:'var(--g600)'}}>{tr("✓ File uploaded ({0})", d.fileType==='application/pdf'?tr('PDF'):tr('JPG'))}</div>}
      <div style={{display:'flex',gap:8,justifyContent:'flex-end',marginTop:16}}>
        <Btn v="bgh bsm" onClick={onCancel}>{tr("Cancel")}</Btn>
        <Btn v="bp bsm" onClick={()=>onSave(d)} disabled={!d.name||!d.file}>{tr("Save")}</Btn>
      </div>
    </div>);
  }

  function OpsSettings(){
    const fromCo=()=>{
      const merged={...DEF_CO,...co};
      if(!merged.banks||merged.banks.length===0){
        merged.banks=(merged.accountName||merged.accountNumber||merged.iban||merged.bic)
          ?[{id:uid(),accountName:merged.accountName||'',accountNumber:merged.accountNumber||'',iban:merged.iban||'',bic:merged.bic||'',currency:'GBP',isDefault:true}]
          :[];
      }
      return merged;
    };
    // The draft lives in settingsDraftRef so it survives remounts of this nested component.
    const[c,setC]=useState(()=>settingsDraftRef.current||fromCo());
    const draft=()=>settingsDraftRef.current||c;
    const update=next=>{settingsDraftRef.current=next;setC(next);};
    const s=(k,v)=>update({...draft(),[k]:v});
    const[activeMenu,setActiveMenu]=useState(()=>LS.get(ns+'settingsMenu')||'company');
    const[numLocked,setNumLocked]=useState(true);
    const[editingBank,setEditingBank]=useState(null);
    const logoInput=useRef(null);const sigInput=useRef(null);

    // Logo, signature and banks save immediately; everything else waits for Save.
    const unsavedFields=d=>{const{banks,logo,signature,...rest}=d;return JSON.stringify(rest);};
    dirtyCheckRef.current=()=>unsavedFields(c)!==unsavedFields({...DEF_CO,...co});

    const saveAll=()=>{
      const cNorm={...c,name:toTitleCase(c.name),address:addrCase(c.address),email:(c.email||'').trim().toLowerCase()};
      const{logo,signature,...coWithoutLogoAndSig}=cNorm;
      setLogo(logo||'');setSignature(signature||'');
      settingsDraftRef.current=null;
      setCo(cNorm);LS.set(ns+'co',coWithoutLogoAndSig);showToast(tr('Saved ✓'));go('home');
    };

    const readImage=(e,typeRe,typeMsg,apply)=>{
      const f=e.target.files[0];e.target.value='';
      if(!f)return;
      if(!typeRe.test(f.type)){uiAlert(typeMsg);return;}
      const r=new FileReader();r.onload=()=>apply(r.result);r.readAsDataURL(f);
    };

    // Bank changes are written straight to storage, so no separate Save is needed.
    const persistBanks=banks=>{
      update({...draft(),banks});
      LS.set(ns+'co',{...(LS.get(ns+'co')||{}),banks});
      setCo(x=>({...x,banks}));
    };
    const saveBank=b=>{
      const bank={...b,accountName:toTitleCase(b.accountName),bankName:(b.bankName||'').trim(),bankAddress:addrCase(b.bankAddress),iban:(b.iban||'').trim().toUpperCase(),bic:(b.bic||'').trim().toUpperCase(),currency:b.currency||'GBP'};
      const list=draft().banks||[];
      let banks=list.some(x=>x.id===bank.id)?list.map(x=>x.id===bank.id?bank:x):[...list,bank];
      if(bank.isDefault)banks=banks.map(x=>({...x,isDefault:x.id===bank.id}));
      setEditingBank(null);
      persistBanks(banks);
      showToast(tr('Bank account saved'));
    };
    const deleteBank=id=>askGlobalConfirm(tr('Delete this bank account?'),{confirmLabel:tr('Delete')}).then(ok=>{
      if(ok)persistBanks((draft().banks||[]).filter(b=>b.id!==id));
    });
    const setDefaultBank=id=>persistBanks((draft().banks||[]).map(b=>({...b,isDefault:b.id===id})));
    const eb=(k,v)=>setEditingBank(x=>({...x,[k]:v}));
    const isNewBank=editingBank&&!(c.banks||[]).some(b=>b.id===editingBank.id);

    const menuItems=[
      {id:'company',icon:'settings',label:tr('Company')},
      {id:'pdf',icon:'dl',label:tr('PDF Templates')},
      {id:'numbering',icon:'hash',label:tr('Numbering')},
      {id:'bank',icon:'card',label:tr('Bank Details')}
    ];
    const numRows=[['ce','Approximate Cost','YM'],['sq','Sales Quotation','SQ'],['si','Sales Invoice','SI'],['po','Purchase Order','PO'],['prj','Project','PRJ']];

    const assetCard=(label,hint,src,accept,inputRef,onPick,onRemove)=>(
      <div className="st-asset">
        <div className="st-asset-lbl">{label}</div>
        <div className="st-asset-preview">{src?<img src={src} alt={label}/>:<span>{tr("No {0} uploaded", label.toLowerCase())}</span>}</div>
        <div className="st-asset-actions">
          <Btn v="bgh bsm" onClick={()=>inputRef.current.click()}><Ico n="upload" size={13}/>{src?tr('Replace'):tr('Upload')}</Btn>
          {src&&<button className="st-remove" onClick={onRemove}>{tr("Remove")}</button>}
          <input ref={inputRef} type="file" accept={accept} onChange={onPick} hidden/>
        </div>
        <div className="st-asset-hint">{hint}</div>
      </div>
    );

    return(<div className="content"><div className="fw st-wrap">
      <div className="st-sticky">
        <div className="st-head">
          <button className="st-back" onClick={()=>goGuarded('home')}><Ico n="back" size={14}/>{tr("Back to Dashboard")}</button>
          <div style={{flex:1}}/>
          <Btn v="bp bsm" onClick={saveAll}><Ico n="check" size={13}/>{tr("Save")}</Btn>
        </div>
        <div className="st-tabs" role="tablist">
          {menuItems.map(m=>(
            <button key={m.id} role="tab" aria-selected={activeMenu===m.id} className={`st-tab${activeMenu===m.id?' active':''}`} onClick={()=>{setActiveMenu(m.id);LS.set(ns+'settingsMenu',m.id);}}>
              <Ico n={m.icon} size={15}/>{m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Company Information */}
      {activeMenu==='company'&&(<>
        <div className="fc"><div className="fct">{tr("Company Information")}</div>
          <div className="fg g2">
            <div className="fg">
              <Fld label={tr("Company Name")}><input value={c.name||''} onChange={e=>s('name',e.target.value)} className="fi"/></Fld>
              <Fld label={tr("Address")}><textarea value={c.address||''} onChange={e=>s('address',e.target.value)} rows={4} className="fi"/></Fld>
            </div>
            <div className="fg" style={{alignContent:'start'}}>
              <Fld label={tr("Email")}><input type="email" value={c.email||''} onChange={e=>s('email',e.target.value)} className="fi" placeholder="info@company.com"/></Fld>
              <Fld label={tr("Phone")}><input value={c.phone||''} onChange={e=>s('phone',e.target.value)} className="fi" placeholder="+44 20 0000 0000"/></Fld>
              <Fld label="UTR"><input value={c.utr||''} onChange={e=>s('utr',e.target.value)} className="fi" placeholder="12345 67890"/></Fld>
            </div>
          </div>
        </div>
        <div className="fc"><div className="fct">{tr("Branding")}</div>
          <div className="fg g2">
            {assetCard(tr('Logo'),tr('PNG, JPG or SVG. Shown in the sidebar and on documents. Saved immediately.'),c.logo,'image/*',logoInput,
              e=>readImage(e,/^image\//,'Please select an image file',d=>{setLogo(d);s('logo',d);}),
              ()=>{setLogo('');s('logo','');})}
            {assetCard(tr('Signature'),tr('PNG or JPG, ideally with a transparent background. Saved immediately.'),c.signature,'image/png,image/jpeg',sigInput,
              e=>readImage(e,/^image\/(png|jpeg|jpg)$/,'Please select a PNG or JPG file',d=>{setSignature(d);s('signature',d);}),
              ()=>{setSignature('');s('signature','');})}
          </div>
        </div>
      </>)}

      {/* PDF Templates */}
      {activeMenu==='pdf'&&(<div className="fc"><div className="fct">{tr("PDF Templates")}</div>
        <p className="st-note">{tr("Select a template for your invoices and quotations.")}</p>
        <div className="st-tpl-grid">
          {Object.values(TEMPLATES).map(tpl=>(
            <button key={tpl.id} className={`st-tpl${c.selectedTemplate===tpl.id?' active':''}`} onClick={()=>s('selectedTemplate',tpl.id)} aria-pressed={c.selectedTemplate===tpl.id}>
              <span className="st-tpl-top"><span className="st-tpl-name">{tpl.name}</span>{c.selectedTemplate===tpl.id&&<span className="st-tpl-badge"><Ico n="check" size={11}/>{tr("Active")}</span>}</span>
              <span className="st-tpl-desc">{tpl.description}</span>
            </button>
          ))}
        </div>
        <QtyDecimalsField c={c} s={s}/>
      </div>)}

      {/* Document Numbering */}
      {activeMenu==='numbering'&&(<div className="fc">
        <div className="st-fct-row"><div className="fct">{tr("Document Numbering")}</div>
          {numLocked?<Btn v="bgh bsm" onClick={()=>setNumLocked(false)}><Ico n="edit" size={13}/>{tr("Edit")}</Btn>:<Btn v="bp bsm" onClick={()=>setNumLocked(true)}><Ico n="check" size={13}/>{tr("Done")}</Btn>}
        </div>
        <table className="st-num">
          <thead><tr><th>{tr("Document")}</th><th>{tr("Prefix")}</th><th>{tr("Start Number")}</th><th>{tr("Next Number")}</th></tr></thead>
          <tbody>
            {numRows.map(([k,label,def])=>(
              <tr key={k}>
                <td className="st-num-doc">{tr(label)}</td>
                <td><input value={c[k+'Pfx']??def} onChange={e=>s(k+'Pfx',e.target.value.toUpperCase().replace(/\s/g,''))} className="fi" readOnly={numLocked} placeholder={def}/></td>
                <td><input type="number" value={c[k+'Start']||'1'} onChange={e=>s(k+'Start',e.target.value)} className="fi" min="1" readOnly={numLocked}/></td>
                <td className="st-num-next">{nextDocNum((c[k+'Pfx']||'').trim()||def,c[k+'Start'],usedDocNums[k]())}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>)}

      {/* Bank Details */}
      {activeMenu==='bank'&&(<div className="fc">
        <div className="st-fct-row"><div className="fct">{tr("Bank Details")}</div>
          <Btn v="bp bsm" onClick={()=>setEditingBank({id:uid(),accountName:'',bankName:'',bankAddress:'',accountNumber:'',iban:'',bic:'',currency:'GBP',isDefault:!(c.banks||[]).length})}><Ico n="plus" size={13}/>{tr("Add Bank")}</Btn>
        </div>
        {(!c.banks||c.banks.length===0)&&(
          <div className="st-empty">
            <span className="st-empty-ico"><Ico n="bank" size={22}/></span>
            <div className="st-empty-t">{tr("No bank accounts")}</div>
            <div>{tr("Add your first bank account to show it on invoices.")}</div>
          </div>
        )}
        <div className="st-banks">
          {(c.banks||[]).map(bank=>(
            <div key={bank.id} className={`st-bank${bank.isDefault?' default':''}`}>
              <div className="st-bank-head">
                <span className="st-bank-name">{bank.accountName||tr('Unnamed Account')}</span>
                <span className="st-cur">{bank.currency||tr('GBP')}</span>
                {bank.isDefault&&<span className="st-default">{tr("Default")}</span>}
                <div style={{flex:1}}/>
                {!bank.isDefault&&<button className="st-link" onClick={()=>setDefaultBank(bank.id)}>{tr("Set default")}</button>}
                <button onClick={()=>setEditingBank(bank)} className="ab" title={tr("Edit")} aria-label={tr("Edit")}><Ico n="edit"/></button>
                <button onClick={()=>deleteBank(bank.id)} className="ab danger" title={tr("Delete")} aria-label={tr("Delete")}><Ico n="trash"/></button>
              </div>
              <dl className="st-bank-grid">
                <div><dt>{tr("Bank Name")}</dt><dd className="st-plain">{bank.bankName||'—'}</dd></div>
                <div><dt>{tr("Account Number")}</dt><dd>{bank.accountNumber||'—'}</dd></div>
                <div><dt>{tr("IBAN")}</dt><dd>{bank.iban||'—'}</dd></div>
                <div><dt>{tr("SWIFT/BIC")}</dt><dd>{bank.bic||'—'}</dd></div>
                {bank.bankAddress&&<div className="st-bank-addr"><dt>{tr("Bank Address")}</dt><dd className="st-plain">{bank.bankAddress}</dd></div>}
              </dl>
            </div>
          ))}
        </div>
      </div>)}

      {editingBank&&(<div className="st-modal-bg" onClick={()=>setEditingBank(null)}>
        <div className="glass st-modal" onClick={e=>e.stopPropagation()} role="dialog" aria-modal="true">
          <div className="st-modal-t">{isNewBank?tr('New Bank Account'):tr('Edit Bank Account')}</div>
          <div className="fg">
            <div className="fg g2">
              <Fld label={tr("Account Name")}><input value={editingBank.accountName||''} onChange={e=>eb('accountName',e.target.value)} className="fi" autoFocus/></Fld>
              <Fld label={tr("Bank Name")}><input value={editingBank.bankName||''} onChange={e=>eb('bankName',e.target.value)} className="fi" placeholder={tr("e.g. Barclays Bank UK PLC")}/></Fld>
            </div>
            <Fld label={tr("Bank Address")}><textarea value={editingBank.bankAddress||''} onChange={e=>eb('bankAddress',e.target.value)} rows={2} className="fi"/></Fld>
            <div className="fg g-2-1">
              <Fld label={tr("Account Number")}><input value={editingBank.accountNumber||''} onChange={e=>eb('accountNumber',e.target.value)} className="fi"/></Fld>
              <Fld label={tr("Currency")}><select value={editingBank.currency||'GBP'} onChange={e=>eb('currency',e.target.value)} className="fi">{Object.entries(CURR).map(([k,v])=><option key={k} value={k}>{k} ({v})</option>)}</select></Fld>
            </div>
            <div className="fg g-2-1">
              <Fld label={tr("IBAN")}><input value={editingBank.iban||''} onChange={e=>eb('iban',e.target.value)} className="fi"/></Fld>
              <Fld label={tr("SWIFT/BIC")}><input value={editingBank.bic||''} onChange={e=>eb('bic',e.target.value)} className="fi"/></Fld>
            </div>
            <label className="st-check"><input type="checkbox" checked={editingBank.isDefault||false} onChange={e=>eb('isDefault',e.target.checked)}/><span>{tr("Set as default bank account")}</span></label>
          </div>
          <div className="fact" style={{marginTop:18}}>
            <Btn v="bgh bsm" onClick={()=>setEditingBank(null)}>{tr("Cancel")}</Btn>
            <Btn v="bp bsm" onClick={()=>saveBank(editingBank)}>{tr("Save")}</Btn>
          </div>
        </div>
      </div>)}
    </div></div>);
  }

  function Dashboard(){
    const ov=salesInvoices.filter(d=>d.status==='overdue');
    const revenue=dt(salesInvoices.filter(d=>d.status==='sent'||d.status==='paid').flatMap(d=>d.items));
    
    const cards=[
      {k:'sales_quotes',ico:'sq',lbl:tr('Sales Quotes'),val:salesQuotes.filter(d=>d.status!=='passive').length,sub:tr("{0} approved", salesQuotes.filter(d=>d.status==='approved').length)},
      {k:'sales_invoices',ico:'si',lbl:tr('Sales Invoices'),val:salesInvoices.length,sub:tr("{0} draft", salesInvoices.filter(d=>d.status==='draft').length)},
      {k:'purchase_quotes',ico:'rq',lbl:tr('Received Quotes'),val:purchaseQuotes.length,sub:tr('{0} not ordered yet',countWhere(purchaseQuotes,d=>!d.linkedPO))}, // quotes and orders have no status field since the PQ → PO → RI links replaced it
      {k:'purchase_orders',ico:'po',lbl:tr('Purchase Orders'),val:purchaseOrders.length,sub:tr('{0} awaiting invoice',countWhere(purchaseOrders,d=>!d.linkedRI))},
      {k:'received_invoices',ico:'ri',lbl:tr('Received Invoices'),val:receivedInvoices.length,sub:tr('{0} unpaid',countWhere(receivedInvoices,d=>d.status!=='paid'))},
      {k:'projects',ico:'project',lbl:tr('Projects'),val:projects.length,sub:tr("{0} active", projects.filter(d=>d.status==='active').length)},
      {k:'product_pool',ico:'pool',lbl:tr('Product Pool'),val:poolItems.length,sub:tr('products')},
      {k:'customers',ico:'customers',lbl:tr('Customers'),val:customers.length,sub:tr('contacts')},
    ];
    
    return(<div className="content">

      <div className="dash-grid">
        {cards.map(c=>(
          <button key={c.k} className="dash-card" onClick={()=>go(c.k)}>
            <span className="dash-ico"><Ico n={c.ico} size={18}/></span>
            <span className="dash-val">{c.val}</span>
            <span className="dash-lbl">{c.lbl}</span>
            {c.sub&&<span className="dash-sub">{c.sub}</span>}
          </button>
        ))}
      </div>
    </div>);
  }

  const SB=[
    {group:tr('Sales')},
    {k:'cost_estimates',ico:'calc',lbl:tr('Approximate Cost'),cnt:costEsts.length,col:'ops_ce'},
    {k:'sales_quotes',ico:'sq',lbl:tr('Sales Quotations'),cnt:salesQuotes.filter(d=>d.status!=='passive').length,col:'ops_sq'},
    {k:'sales_invoices',ico:'si',lbl:tr('Sales Invoices'),cnt:salesInvoices.length,col:'ops_si'},
    {div:true},
    {group:tr('Procurement')},
    {k:'purchase_quotes',ico:'rq',lbl:tr('Received Quotes'),cnt:purchaseQuotes.length,col:'ops_pq'},
    {k:'purchase_orders',ico:'po',lbl:tr('Purchase Orders'),cnt:purchaseOrders.length,col:'ops_po'},
    {k:'received_invoices',ico:'ri',lbl:tr('Received Invoices'),cnt:receivedInvoices.length,col:'ops_ri'},
    {div:true},
    // The group company's (e.g. Egefe) own purchases from its suppliers, kept apart from Green Med's
    {group:tr('Group Company')},
    {k:'source_quotes',ico:'rq',lbl:tr('Sub-supplier Quotes'),cnt:srcQuotes.length,col:'ops_srcq'},
    ...(SHOW_SRC_INVOICES?[{k:'source_invoices',ico:'ri',lbl:tr('Sub-supplier Invoices'),cnt:srcInvoices.length,col:'ops_srci'}]:[]),
    {div:true},
    {group:tr('Project Management')},
    {k:'projects',ico:'project',lbl:tr('Projects'),cnt:projects.length,col:'ops_proj'},
    {k:'product_pool',ico:'pool',lbl:tr('Product Pool'),cnt:poolItems.length},
    {k:'expenses',ico:'expense',lbl:tr('Expenses'),cnt:expenses.length+invoiceCharges.length,col:'ops_exp'},
    {div:true},
    {group:tr('Finance')},
    {k:'bank',ico:'bank',lbl:tr('Bank'),cnt:(co.banks||[]).length,col:'ops_banktx'},
    {div:true},
    {group:tr('CRM')},
    {k:'customers',ico:'customers',lbl:tr('Customers'),cnt:customers.length,col:'ops_cust'},
    {k:'documents',ico:'file',lbl:tr('Documents'),cnt:documents.length,col:'ops_docs'},
    {k:'settings',ico:'settings',lbl:tr('Settings')},
  ];

  // Sidebar + page header menu: Dashboard first, then the sections above
  const NAV=[{k:'home',ico:'home',lbl:tr('Dashboard')},...SB];
  const isNav=k=>view===k||view===k+'_form'||view===k+'_preview'||(k==='expenses'&&(view==='proj_expenses'||view==='pexp_form'))||(k==='bank'&&view.startsWith('bank_'))||(k==='customers'&&(view==='cust_statement'||view==='virman_form'));

  const selectedBank=(co.banks||[]).find(b=>b.id===selectedBankId)||null;
  const titles={home:tr('Dashboard'),proj_expenses:tr('Expenses'),cost_estimates:tr('Approximate Cost'),sales_quotes:tr('Sales Quotations'),sales_invoices:tr('Sales Invoices'),purchase_quotes:tr('Received Quotes'),purchase_orders:tr('Purchase Orders'),received_invoices:tr('Received Invoices'),source_quotes:tr('Sub-supplier Quotes'),source_invoices:tr('Sub-supplier Invoices'),projects:tr('Projects'),proj_detail:(cur&&cur.name)||tr('Project'),proj_matching:(cur&&cur.name)||tr('Project'),product_pool:tr('Product Pool'),expenses:tr('Expenses'),customers:tr('Customers'),documents:tr('Documents'),settings:tr('Settings'),exp_cats:tr('Expense Categories'),bank:tr('Bank Accounts')};

  dirtyCheckRef.current=null;
  if(view!=='settings')settingsDraftRef.current=null;
  const S=useStableComponents({CostEstimatesList,CostEstimateForm,SourceList,SourceForm,SalesQuotesList,SalesQuoteForm,SalesInvoiceForm,SalesInvoicesList,ProcurementList,ProcurementForm,ProjectsList,ItemMatching,ProjectDetail,ProjectForm,ProductPoolView,ProductHistoryModal,ExpensesView,ProjExpensesView,ProjExpenseForm,ExpenseImportView,ExpCatsView,CustomersView,CustomerForm,DocumentsView,DocumentForm,OpsSettings,Dashboard});
  return(
    <div style={{display:'flex',minHeight:'100vh',width:'100%'}}>
      <PortalSidebar sb={NAV} isActive={isNav} onGo={goGuarded} session={session} onPortalSwitch={guardedPortalSwitch} onOpenProfile={onOpenProfile} onLogout={guardedLogout} onLang={guardedLang}/>
      <div className="main">
        <div className="fh-slot"/>
        <React.Fragment key={navSeq}>
        {!['sales_invoice_edit','received_invoice_form','proj_detail','proj_matching','sales_quote_preview','sales_invoice_preview','pq_preview','po_preview','ri_preview','sales_quote_form','sales_invoice_form','pq_form','po_form','ri_form','source_quotes_form','source_invoices_form','cost_estimates_form','proj_form','exp_form','pexp_form','cust_form','exp_cats','exp_import','bank_detail','bank_tx_form','bank_fx_form','cust_statement','virman_form'].includes(view)&&
          <PageHeader sb={NAV} isActive={isNav} onGo={goGuarded} session={session} title={titles[view]||''}>
            {view==='cost_estimates'&&<Btn v="bp bsm" onClick={()=>{setCur(mkCostEst());go('cost_estimates_form');}}><Ico n="plus"/>{tr("New Approximate Cost")}</Btn>}
            {view==='sales_quotes'&&<Btn v="bp bsm" onClick={()=>{setCur({...mkSalesQuote(null,0),number:docNum('sq')});go('sales_quote_form');}}><Ico n="plus"/>{tr("New Quotation")}</Btn>}
            {view==='sales_invoices'&&<Btn v="bp bsm" onClick={()=>{const num=docNum('si');setCur({id:null,number:num,quoteId:null,quoteNum:null,date:td(),terms:'Due on Receipt',currency:'GBP',status:'draft',project:'',client:{company:'',contact:'',email:'',phone:'',address:''},shipToEnabled:false,shipTo:{company:'',contact:'',email:'',phone:'',address:''},items:[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}],notes:''});go('sales_invoice_form');}}><Ico n="plus"/>{tr("New Invoice")}</Btn>}
            {view==='purchase_quotes'&&<Btn v="bp bsm" onClick={()=>{setCur(mkPurchaseQuote());go('pq_form');}}><Ico n="plus"/>{tr("New Received Quote")}</Btn>}
            {view==='source_quotes'&&<Btn v="bp bsm" onClick={()=>{setCur(mkSrcQuote());go('source_quotes_form');}}><Ico n="plus"/>{tr("New Sub-supplier Quote")}</Btn>}
            {view==='source_invoices'&&<Btn v="bp bsm" onClick={()=>{setCur(mkSrcInvoice(null));go('source_invoices_form');}}><Ico n="plus"/>{tr("New Sub-supplier Invoice")}</Btn>}
            {view==='purchase_orders'&&<Btn v="bp bsm" onClick={()=>{setCur(mkPurchaseOrder());go('po_form');}}><Ico n="plus"/>{tr("New Purchase Order")}</Btn>}
            {view==='received_invoices'&&<Btn v="bp bsm" onClick={()=>{setCur(mkReceivedInvoice());go('ri_form');}}><Ico n="plus"/>{tr("New Received Invoice")}</Btn>}
            {view==='projects'&&<Btn v="bp bsm" onClick={()=>{setCur(mkProject());go('proj_form');}}><Ico n="plus"/>{tr("New Project")}</Btn>}
            {view==='product_pool'&&<Btn v="bex bsm" onClick={()=>exportExcel(poolExport(poolItems),'product-pool')}>{tr("Export Excel")}</Btn>}
            {view==='expenses'&&<div style={{display:'flex',gap:7}}><Btn v="bgh bsm" onClick={()=>go('exp_cats')}><Ico n="tag"/>{tr("Categories")}</Btn><Btn v="bp bsm" onClick={()=>{setCur(mkExpense());go('exp_form');}}><Ico n="plus"/>{tr("New Expense")}</Btn></div>}
            {view==='proj_expenses'&&<div style={{display:'flex',gap:7}}><Btn v="bgh bsm" onClick={()=>go('exp_cats')}><Ico n="tag"/>{tr("Categories")}</Btn><Btn v="bp bsm" onClick={()=>{setCur(mkProjExpense());go('pexp_form');}}><Ico n="plus"/>{tr("New Project Expense")}</Btn></div>}
            {view==='customers'&&<Btn v="bgh bsm" onClick={()=>{setCur(mkVirman());go('virman_form');}}><Ico n="convert"/>{tr("Contact Transfer")}</Btn>}
            {view==='customers'&&<Btn v="bp bsm" onClick={()=>{setCur({id:null,contact:'',email:'',phone:'',address:'',company:'',notes:'',type:'customer'});go('cust_form');}}><Ico n="plus"/>{tr("New Customer")}</Btn>}
            {view==='bank'&&<Btn v="bp bsm" onClick={()=>setEditingBank({id:null,accountName:'',accountNumber:'',iban:'',bic:'',currency:'GBP',openingBalance:'',isDefault:!(co.banks||[]).length})}><Ico n="plus"/>{tr("New Account")}</Btn>}
            {view==='documents'&&<Btn v="bp bsm" onClick={()=>{setDocToEdit({id:null,name:'',category:'',file:'',fileType:'',uploadDate:td()});setShowDocForm(true);}}><Ico n="plus"/>{tr("Upload Document")}</Btn>}
          </PageHeader>
        }
        {view==='home'&&<S.Dashboard/>}
        {view==='cost_estimates'&&<S.CostEstimatesList/>}
        {view==='cost_estimates_form'&&cur&&<S.CostEstimateForm doc={cur} onSave={handleSaveCE} onCancel={()=>go('cost_estimates')} onTransfer={handleTransferCE} onDelete={handleDeleteCE}/>}
        {view==='sales_quotes'&&<S.SalesQuotesList/>}
        {view==='sales_invoices'&&<S.SalesInvoicesList/>}
        {view==='purchase_quotes'&&<S.ProcurementList type="pq" items={purchaseQuotes} title={tr("Received Quotes")}/>}
        {view==='source_quotes'&&<S.SourceList kind="q"/>}
        {view==='source_invoices'&&<S.SourceList kind="i"/>}
        {view==='source_quotes_form'&&cur&&<S.SourceForm doc={cur} kind="q" onSave={handleSaveSrcQ} onCancel={()=>go('source_quotes')}/>}
        {view==='source_invoices_form'&&cur&&<S.SourceForm doc={cur} kind="i" onSave={handleSaveSrcI} onCancel={()=>go('source_invoices')}/>}
        {view==='purchase_orders'&&<S.ProcurementList type="po" items={purchaseOrders} title={tr("Purchase Orders")}/>}
        {view==='received_invoices'&&<S.ProcurementList type="ri" items={receivedInvoices} title={tr("Received Invoices")}/>}
        {view==='projects'&&<S.ProjectsList/>}
        {view==='proj_detail'&&cur&&<S.ProjectDetail project={cur}/>}
        {view==='proj_matching'&&cur&&<S.ItemMatching project={cur}/>}
        {view==='product_pool'&&<S.ProductPoolView/>}
        {view==='expenses'&&<S.ExpensesView/>}
        {view==='proj_expenses'&&<S.ProjExpensesView/>}
        {view==='customers'&&<S.CustomersView/>}
        {view==='cust_statement'&&customers.find(c=>c.id===selectedContactId)&&<OpsContactStatement contact={customers.find(c=>c.id===selectedContactId)} {...ledgerData} onBack={()=>go('customers')} onEdit={c=>{setCur(c);go('cust_form');}}
          onEditVirman={v=>{setCur(v);go('virman_form');}} onDeleteVirman={handleDeleteVirman}/>}
        {view==='virman_form'&&cur&&<OpsVirmanForm virman={cur} contacts={customers} sales={salesInvoices} bills={receivedInvoices} allocSources={[...bankTx,...virmans]}
          onSave={handleSaveVirman} onCancel={()=>go(prev)} onDelete={v=>handleDeleteVirman(v).then(ok=>{if(ok)go(prev);})} dirtyRef={dirtyCheckRef}/>}
        {view==='documents'&&<S.DocumentsView/>}
        {view==='settings'&&<S.OpsSettings/>}
        {view==='bank'&&<OpsBankAccounts banks={co.banks||[]} accountBalance={bank.accountBalance} onOpen={b=>{setSelectedBankId(b.id);go('bank_detail');}} onEdit={b=>setEditingBank(b)} onDelete={bank.deleteBank} onSetDefault={bank.setDefaultBank}/>}
        {view==='bank_detail'&&selectedBank&&<OpsBankLedger account={selectedBank} banks={co.banks||[]} transactions={bankTx.filter(t=>t.accountId===selectedBank.id)} onBack={()=>go('bank')}
          onNew={()=>{setCur({id:null,accountId:selectedBank.id,date:td(),type:'in',amount:'',category:'',description:'',reference:'',linkedDoc:null});go('bank_tx_form');}}
          onExchange={()=>{setCur({id:null,date:td(),fromAccountId:selectedBank.id,toAccountId:((co.banks||[]).find(b=>b.id!==selectedBank.id)||{}).id||'',sold:'',rate:'',fee:'',feeCategory:'',received:'',reference:'',description:''});go('bank_fx_form');}}
          onEdit={bank.editTx} onDelete={bank.handleDeleteBankTx}/>}
        {view==='bank_fx_form'&&cur&&<OpsFxForm fx={cur} banks={co.banks||[]} cats={expCats} accountBalance={bank.accountBalance} onSave={bank.handleSaveFx} onCancel={()=>go(prev)} onList={()=>goGuarded('bank')} dirtyRef={dirtyCheckRef}/>}
        {view==='bank_tx_form'&&cur&&(co.banks||[]).some(b=>b.id===cur.accountId)&&<OpsBankTxForm tx={cur} account={(co.banks||[]).find(b=>b.id===cur.accountId)} cats={expCats} incomeCats={incomeCats} contacts={customers} bankTx={[...bankTx,...virmans]} invoices={bankInvoices} receivedInvoices={bankReceived} onSave={bank.handleSaveBankTx} onCancel={()=>go(prev)} onList={()=>goGuarded('bank')} dirtyRef={dirtyCheckRef}/>}
        {/* FORMS */}
        {view==='sales_quote_form'&&cur&&<S.SalesQuoteForm quote={cur} onSave={handleSaveSQ} onCancel={()=>go('sales_quotes')}/>}
        {view==='sales_invoice_form'&&cur&&<S.SalesInvoiceForm invoice={cur} onSave={handleSaveSI} onCancel={()=>go(cur.quoteId?'sales_quotes':'sales_invoices')}/>}
        {view==='sales_invoice_edit'&&cur&&<S.SalesInvoiceForm invoice={cur} onSave={handleSaveSI} onCancel={()=>go('sales_invoices')}/>}
        {view==='pq_form'&&cur&&<S.ProcurementForm doc={cur} docType="pq" onSave={handleSavePQ} onCancel={()=>go('purchase_quotes')}/>}
        {view==='po_form'&&cur&&<S.ProcurementForm doc={cur} docType="po" onSave={handleSavePO} onCancel={()=>go('purchase_orders')}/>}
        {view==='ri_form'&&cur&&<S.ProcurementForm doc={cur} docType="ri" onSave={handleSaveRI} onCancel={()=>go('received_invoices')}/>}
        {view==='received_invoice_form'&&cur&&<S.ProcurementForm doc={cur} docType="ri" onSave={handleSaveRIFromPO} onCancel={()=>go('purchase_orders')}/>}
        {view==='proj_form'&&cur&&<S.ProjectForm proj={cur} onSave={handleSaveProj} onCancel={()=>go('projects')}/>}
        {view==='exp_form'&&cur&&<ExpenseForm exp={cur} expCats={expCats} projects={projects} mkExpense={mkExpense} onSave={handleSaveExp} onSaveAndNew={handleSaveExpAndNew} onCancel={()=>go('expenses')} dirtyRef={dirtyCheckRef}/>}
        {view==='pexp_form'&&cur&&<S.ProjExpenseForm exp={cur} onSave={handleSavePExp} onSaveAndNew={handleSavePExpAndNew} onCancel={()=>go('proj_expenses')}/>}
        {view==='exp_cats'&&<S.ExpCatsView/>}
        {view==='exp_import'&&<S.ExpenseImportView/>}
        {view==='cust_form'&&cur&&<S.CustomerForm cust={cur} onSave={handleSaveCust} onCancel={()=>go('customers')}/>}
        {/* PREVIEWS */}
        {view==='sales_quote_preview'&&cur&&<Preview doc={cur} co={co} docType="sales_quote" pdfOpts={FULL_BANK} onBack={()=>go(prev)} onEdit={()=>{go('sales_quote_form','sales_quote_preview');}}/>}
        {view==='sales_invoice_preview'&&cur&&<Preview doc={cur} co={co} docType="invoice" pdfOpts={FULL_BANK} onBack={()=>go(prev)}/>}
        {view==='pq_preview'&&cur&&<Preview doc={cur} co={co} docType="quote" pdfOpts={SALES_PDF} onBack={()=>go('purchase_quotes')}/>}
        {view==='po_preview'&&cur&&<Preview doc={cur} co={co} docType="po" pdfOpts={SALES_PDF} onBack={()=>go('purchase_orders')}/>}
        {view==='ri_preview'&&cur&&<Preview doc={cur} co={co} docType="invoice" pdfOpts={SALES_PDF} onBack={()=>go('received_invoices')}/>}
        </React.Fragment>
      </div>
      {toast&&<div className="toast">{toast}</div>}
      {editingBank&&<OpsBankAccountModal bank={editingBank} onSave={b=>{bank.saveBank(b);setEditingBank(null);}} onCancel={()=>setEditingBank(null)}/>}
      {confirmDlg&&<div className="gdlg-bg" style={{zIndex:9999}} onClick={()=>setConfirmDlg(null)}>
        <div className="glass gdlg" role="alertdialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
          <p className="gdlg-msg">{confirmDlg.msg}</p>
          <div className="gdlg-btns">
            <button className="gdlg-cancel" onClick={()=>setConfirmDlg(null)}>{tr("Cancel")}</button>
            <button className="gdlg-ok" onClick={()=>{confirmDlg.onYes();setConfirmDlg(null);}}>{tr("Yes")}</button>
          </div>
        </div>
      </div>}
    </div>
  );
}

// Top-level (not nested in AppOperational) so that saving — which updates the shared expenses
// array and therefore re-renders AppOperational — re-renders this form in place instead of
// remounting it; a nested version would reset its local state (and "Save & New"'s fresh blank
// row) on every save, since AppOperational recreating a nested function component each render
// gives React a new component identity to mount.
// Sales quotations and invoices print the full bank block on their PDF
// Sales & Procurement PDFs use the modern letterhead; sales quotations/invoices also print the full bank block
const SALES_PDF={modern:true};
const FULL_BANK={fullBank:true,modern:true};
// Picks which of the company's accounts in the document's currency is printed on the PDF (stored as doc.bankId)
// allowNone: the document may print no bank at all (stored as bankId 'none')
function BankSelect({doc,banks,onChange,disabled,allowNone}){
  const cur=doc.currency||'GBP';
  const same=(banks||[]).filter(b=>(b.currency||'GBP')===cur);
  const none=allowNone&&doc.bankId==='none';
  const sel=docBank(none?{...doc,bankId:''}:doc,{banks});
  const label=b=>[b.accountName||tr('Account'),b.bankName,b.accountNumber].filter(Boolean).join(' · ');
  const noneOpt=allowNone&&<option value="none">{tr('— No bank account —')}</option>;
  return(<Fld label={tr("Bank Account (PDF)")}>{same.length?
    <select value={none?'none':sel.id||''} onChange={e=>onChange(e.target.value)} className="fi" disabled={disabled}>{noneOpt}{same.map(b=><option key={b.id} value={b.id}>{label(b)}</option>)}</select>:
    allowNone&&sel.id?<select value={none?'none':''} onChange={e=>onChange(e.target.value)} className="fi" disabled={disabled}>{noneOpt}<option value="">{tr('No {0} account — {1} ({2}) will be used',cur,label(sel),sel.currency||'GBP')}</option></select>:
    <input className="fi" readOnly value={sel.id?tr('No {0} account — {1} ({2}) will be used',cur,label(sel),sel.currency||'GBP'):tr('No bank accounts in Settings')}/>}
  </Fld>);
}
// Free text over several lines: Alt+Enter (or Shift+Enter) starts a new line; plain Enter does nothing.
// Grows with its text.
function MultiLineField({value,onChange,className='fi',...rest}){
  const ref=useRef(null),caret=useRef(null);
  // The caret goes after the inserted line break in the same render, before the next key press can land
  React.useLayoutEffect(()=>{
    const t=ref.current;if(!t)return;
    t.style.height='auto';t.style.height=(t.scrollHeight+t.offsetHeight-t.clientHeight)+'px';
    if(caret.current!=null){t.selectionStart=t.selectionEnd=caret.current;caret.current=null;}
  },[value]);
  const onKeyDown=e=>{
    if(e.key!=='Enter'||e.nativeEvent.isComposing)return;
    e.preventDefault();
    if(!(e.altKey||e.shiftKey))return;
    const t=e.target,v=t.value,s=t.selectionStart,en=t.selectionEnd;
    caret.current=s+1;
    onChange(v.slice(0,s)+'\n'+v.slice(en));
  };
  return <textarea ref={ref} rows={1} className={className} style={{resize:'none',overflow:'hidden'}} value={value} onChange={e=>onChange(e.target.value)} onKeyDown={onKeyDown} {...rest}/>;
}
// One linked-documents table on the project detail page; cols: {k,l,get,show,strong}
// Content-fit: a column may say align ('r' amounts, 'c' status) and grow (takes the free width and wraps)
function ProjDocTable({title,items,cols}){
  const cls=c=>[c.align==='r'?'tar':c.align==='c'?'tac':'',c.grow?'fit-grow':''].filter(Boolean).join(' ')||undefined;
  // Several growing columns share the free width evenly
  const grows=cols.filter(c=>c.grow).length,gw=c=>c.grow&&grows>1?{width:(100/grows)+'%'}:null;
  const{sort,onSort}=useSort();
  const rows=sortRows(items,sort,Object.fromEntries(cols.map(c=>[c.k,c.get])));
  return(<div style={{marginBottom:16}}>
    <div className="tcard-hdr" style={{background:'var(--white)',borderRadius:'var(--r) var(--r) 0 0',border:'1px solid var(--g200)',borderBottom:'none'}}><div className="tcard-hdr-t">{title} ({items.length})</div></div>
    <div className="tcard">
      {items.length===0?<div style={{padding:'16px 18px',color:'var(--g400)',fontSize:13}}>{tr("None")}</div>:
      <table className="dt dt-fit"><thead><tr>{cols.map(c=><SortTh key={c.k} k={c.k} sort={sort} onSort={onSort} className={cls(c)} style={gw(c)||undefined}>{c.l}</SortTh>)}</tr></thead>
      <tbody>{rows.map((d,i)=><tr key={d.id||i}>{cols.map(c=><td key={c.k} className={cls(c)} style={{...gw(c),fontWeight:c.strong?600:400,color:c.strong?'var(--g900)':'var(--g600)'}}>{c.show(d)}</td>)}</tr>)}</tbody></table>}
    </div>
  </div>);
}
function ExpenseForm({exp:init,expCats,projects,mkExpense,onSave,onSaveAndNew,onCancel,dirtyRef}){
  const[e,setE]=useState(init);const s=(k,v)=>setE(d=>({...d,[k]:v}));
  const _initStr=useRef(JSON.stringify(init));
  const _isDirty=()=>JSON.stringify(e)!==_initStr.current;
  const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
  if(dirtyRef)dirtyRef.current=_isDirty;
  const dateRef=useRef(null);
  const normExp=x=>({...x,description:toSentenceCase(x.description)});
  const handleSaveAndNew=()=>{
    if(!e.amount){uiAlert(tr('Amount is required'));return;}
    onSaveAndNew(normExp(e));
    const fresh=mkExpense();
    setE(fresh);
    _initStr.current=JSON.stringify(fresh);
    dateRef.current&&dateRef.current.focus();
  };
  const userNames=(LS.get('gm_users')||[]).map(u=>`${u.firstName||''} ${u.lastName||''}`.trim()||u.username).filter(Boolean);
  const employeeOptions=Array.from(new Set([...userNames,...(e.employee?[e.employee]:[])]));
  return(<div className="content"><div className="fw">
    <FormHeader parent={'expenses'} onBack={_handleCancel} title={<>{e.id?tr('Edit Expense'):tr('New Expense')}</>}>
      {!e.id&&<Btn v="bgh bsm" onClick={handleSaveAndNew}><Ico n="plus"/>{tr('Save & New')}</Btn>}<Btn v="bp bsm" onClick={()=>onSave(normExp(e))}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="fc"><div className="fct">{tr("Expense Details")}</div>
      <div className="fg g3"><Fld label={tr("Date")}><input ref={dateRef} type="date" value={e.date||''} onChange={x=>s('date',x.target.value)} className="fi"/></Fld><Fld label={tr("Amount")}><input type="number" value={e.amount||''} onChange={x=>s('amount',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld><Fld label={tr("Currency")}><select value={e.currency||'GBP'} onChange={x=>s('currency',x.target.value)} className="fi">{Object.entries(CURR).map(([c,v])=><option key={c} value={c}>{c} ({v})</option>)}</select></Fld></div>
      <div className="fg g3" style={{marginTop:12,gridTemplateColumns:'1fr 2fr 1fr'}}>
        <Fld label={tr("Category")}><select value={(expCatOf(expCats,e)||{}).id||''} onChange={x=>{const v=x.target.value;setE(d=>({...d,...expCatFields(expCats,v)}));}} className="fi"><option value="">{tr("— Select —")}</option><ExpCatOptions cats={expCats}/></select></Fld>
        <Fld label={tr("Description")}><input value={e.description||''} onChange={x=>s('description',x.target.value)} className="fi" placeholder={tr("What was this for?")}/></Fld>
        <Fld label={tr("Employee")}><select value={e.employee||''} onChange={x=>s('employee',x.target.value)} className="fi"><option value="">{tr("— Select —")}</option>{employeeOptions.map(n=><option key={n} value={n}>{n}</option>)}</select></Fld>
      </div>
      <div className="fg g2" style={{marginTop:12}}>
        <Fld label={tr("Reference")}><input value={e.reference||''} onChange={x=>s('reference',x.target.value)} className="fi" placeholder={tr("Receipt No")}/></Fld>
        <Fld label={tr("Project")}><select value={e.project||''} onChange={x=>s('project',x.target.value)} className="fi"><option value="">{tr("— None —")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}</select></Fld>
      </div>
      <div style={{marginTop:12}}><Fld label={tr("Notes")}><textarea value={e.notes||''} onChange={x=>s('notes',x.target.value)} rows={2} className="fi"/></Fld></div>
    </div>
    <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn>{!e.id&&<Btn v="bgh bsm" onClick={handleSaveAndNew}><Ico n="plus"/>{tr('Save & New')}</Btn>}<Btn v="bp bsm" onClick={()=>onSave(normExp(e))}>{tr("Save")}</Btn></div>
  </div></div>);
}

// ==========================
// BANK (Sales & Procurement)
// ==========================
// The Sales & Procurement portal's own bank module: accounts are co.banks (also printed on the PDFs), transactions
// are ops_banktx, payments settle sales invoices (ops_si) and received invoices (ops_ri). It started as a copy of the
// Official portal's bank module and is kept separate on purpose: a change to one does not touch the other.
// Transaction / allocation shapes are the same as there (tx.allocations=[{type:'invoice'|'received',id,number,amount}]).
const OB_CONTACT_TYPES=[['customer','Customer'],['supplier','Supplier'],['both','Customer & Supplier'],['employee','Employee'],['owner','Owner'],['expense','Expense']];
const obContactTypeLabel=(t,en)=>{const l=(OB_CONTACT_TYPES.find(([k])=>k===(t||'customer'))||[])[1]||'Customer';return en?l:tr(l);}; // en: for Excel exports
const obContactName=c=>c.company||c.contact||'';
const obR2=n=>Math.round(n*100)/100;
const obDocTotal=d=>docTotals(d).total; // with discount and VAT
const obDocKey=(type,id)=>type+':'+id;
const obTxAllocs=t=>t.allocations||(t.linkedDoc&&t.linkedDoc.id?[{type:t.linkedDoc.type,id:t.linkedDoc.id,number:t.linkedDoc.number,amount:+t.amount}]:[]);
const obAllocatedByDoc=(txs,excludeTxId)=>{
  const m={};
  txs.forEach(t=>{if(t.id===excludeTxId)return;obTxAllocs(t).forEach(a=>{const k=obDocKey(a.type,a.id);m[k]=(m[k]||0)+(+a.amount||0);});});
  return m;
};
const obCurFmt=(cur,n)=>`${n<0?'-':''}${CURR[cur]||''}${fmt(Math.abs(n))}`;

// Account, transaction and exchange actions; docs={invoice:{list,set,unpaid},received:{list,set,unpaid}}, where unpaid is
// the status a document goes back to when its payments are removed. txView / fxView: the form views.
function makeOpsBankActions({banks,setBanks,bankTx,sBankTx,extraAllocs=[],docs,showToast,go,prev,setCur,txView,fxView}){
  const saveBank=bank=>{
    const idx=banks.findIndex(b=>b.id===bank.id);
    let next=idx>=0?banks.map((b,i)=>i===idx?bank:b):[...banks,bank];
    if(bank.isDefault)next=next.map(b=>({...b,isDefault:b.id===bank.id}));
    setBanks(next);
  };
  // Paid / Partially Paid follow the payments allocated to a document. Only documents touched by the
  // change are updated, so statuses set by hand on other documents (e.g. old records) are left alone.
  // Contact transfers (extraAllocs) settle documents too; a transfer save passes the new list of them as others.
  const syncDocStatuses=(nextTx,refs,others=extraAllocs)=>{
    if(!refs.length)return;
    const alloc=obAllocatedByDoc([...nextTx,...others]);
    const keys=new Set(refs.map(r=>obDocKey(r.type,r.id)));
    ['invoice','received'].forEach(type=>{
      const g=docs[type];
      if(!g||!refs.some(r=>r.type===type))return;
      const next=g.list.map(d=>{
        if(!keys.has(obDocKey(type,d.id)))return d;
        const paid=alloc[obDocKey(type,d.id)]||0;
        const status=paid>0.005&&paid>=obDocTotal(d)-0.005?'paid':paid>0.005?'partial':(d.status==='paid'||d.status==='partial'?g.unpaid:d.status);
        return status===d.status?d:{...d,status};
      });
      if(next.some((d,i)=>d!==g.list[i]))g.set(next);
    });
  };
  const deleteBank=async(id)=>{
    // A currency exchange goes as a whole, so the other account is not left with half of it; the payments
    // that go with the account give their documents back their unpaid amount
    const fxIds=new Set(bankTx.filter(t=>t.fx&&(t.accountId===id||t.fx.fromAccountId===id||t.fx.toAccountId===id)).map(t=>t.fx.id));
    const gone=t=>t.accountId===id||(t.fx&&fxIds.has(t.fx.id));
    const removed=bankTx.filter(gone);
    const refs=removed.flatMap(obTxAllocs).filter(a=>a.type==='invoice'||a.type==='received');
    const paidDocs=new Set(refs.map(a=>obDocKey(a.type,a.id))).size;
    const otherFx=new Set(removed.filter(t=>t.fx&&t.accountId!==id).map(t=>t.fx.id)).size;
    const msg=[tr('Delete this bank account? Its transactions will also be deleted.'),
      paidDocs&&tr('{0} invoice(s) paid through this account will show as unpaid again.',paidDocs),
      otherFx&&tr('{0} currency exchange(s) with other accounts will also be removed from those accounts.',otherFx)].filter(Boolean).join('\n\n');
    if(!(await askGlobalConfirm(msg,{confirmLabel:tr('Delete')})))return;
    setBanks(banks.filter(b=>b.id!==id));
    const next=bankTx.filter(t=>!gone(t));
    sBankTx(next);
    syncDocStatuses(next,refs);
    showToast(tr('Deleted'));
  };
  const setDefaultBank=id=>setBanks(banks.map(b=>({...b,isDefault:b.id===id})));
  const accountBalance=bank=>+(bank.openingBalance||0)+bankTx.filter(t=>t.accountId===bank.id).reduce((s,t)=>s+(t.type==='in'?+t.amount:-t.amount),0);
  // A cross-currency payment (tx.xpay) is one figure on the statement (xpay.total). The bank fee is split
  // into its own expense row (xpayLeg 'fee'), the payment row (xpayLeg 'pay') carries the rest; together
  // they still net to the statement figure. Out: £1,287.09 = £1,265.50 payment + £21.59 fee.
  const handleSaveBankTx=txIn=>{
    const fresh=!txIn.id;
    const{xpayLeg,...base}=txIn;
    const saved=fresh?{...base,id:uid()}:base;
    const prevTx=fresh?null:bankTx.find(t=>t.id===saved.id);
    const prevFee=prevTx&&prevTx.xpay?bankTx.find(t=>t.xpayLeg==='fee'&&t.xpay&&t.xpay.id===prevTx.xpay.id):null;
    const legs=[saved];
    if(saved.xpay){
      const x=saved.xpay;
      const accC=(banks.find(b=>b.id===saved.accountId)||{}).currency||'GBP';
      saved.amount=obR2(saved.type==='out'?x.total-x.fee:x.total+x.fee);saved.xpayLeg='pay';
      if(x.fee)legs.push({id:(prevFee&&prevFee.id)||uid(),accountId:saved.accountId,date:saved.date,kind:'expense',type:'out',amount:x.fee,category:x.feeCategory,
        description:x.feeKind==='fx'?`Exchange difference${saved.contactName?' · '+saved.contactName:''}`:x.currency===accC?`Transfer fee${saved.contactName?' · '+saved.contactName:''}`:`Payment fee · ${saved.type==='out'?accC+' → '+x.currency:x.currency+' → '+accC}${saved.contactName?' · '+saved.contactName:''}`,reference:saved.reference||'',contactId:'',contactName:'',linkedDoc:null,allocations:[],xpay:x,xpayLeg:'fee'});
    }else delete saved.xpay;
    const drop=new Set([saved.id,prevFee&&prevFee.id].filter(Boolean));
    const next=[...bankTx.filter(t=>!drop.has(t.id)),...legs];
    sBankTx(next);
    syncDocStatuses(next,[...(prevTx?obTxAllocs(prevTx):[]),...txAllocs(saved)]);
    showToast(tr('Saved ✓'));
    go(prev);
  };
  const handleDeleteBankTx=async(t)=>{
    if(t.fx){
      // Both legs of a currency exchange go together, so balances never end up one-sided
      if(!(await askGlobalConfirm(tr('Delete this currency exchange? It is removed from both accounts.'),{confirmLabel:tr('Delete')})))return;
      sBankTx(bankTx.filter(x=>!(x.fx&&x.fx.id===t.fx.id)));
      showToast(tr('Deleted'));
      return;
    }
    if(t.xpay){
      if(!(await askGlobalConfirm(tr('Delete this payment? Its fee row is removed too.'),{confirmLabel:tr('Delete')})))return;
      const pay=bankTx.find(x=>x.xpay&&x.xpay.id===t.xpay.id&&x.xpayLeg==='pay');
      const next=bankTx.filter(x=>!(x.xpay&&x.xpay.id===t.xpay.id));
      sBankTx(next);syncDocStatuses(next,pay?obTxAllocs(pay):[]);showToast(tr('Deleted'));
      return;
    }
    if(!(await askGlobalConfirm(tr('Delete this transaction?'),{confirmLabel:tr('Delete')})))return;
    const next=bankTx.filter(x=>x.id!==t.id);
    sBankTx(next);
    syncDocStatuses(next,obTxAllocs(t));
    showToast(tr('Deleted'));
  };
  // Currency exchange (e.g. USD → EUR) is stored as linked transactions sharing fx.id (fxLeg marks the role):
  //  out: money out of the source account (sold)
  //  in:  gross amount into the target account (received + fee)
  //  fee: the fee out of the target account, as an expense in its category (e.g. Bank Fee)
  // The statement shows the net figure (EUR 75.00 × 0.834676 − £0.38 fee = £62.22); in − fee nets to it,
  // so balances still match. The conversion itself is neither income nor expense, so out/in carry no category.
  const handleSaveFx=f=>{
    const from=banks.find(b=>b.id===f.fromAccountId);
    const to=banks.find(b=>b.id===f.toAccountId);
    const fee=Math.round(+(f.fee||0)*100)/100;
    const fx={id:f.id||uid(),fromAccountId:f.fromAccountId,toAccountId:f.toAccountId,
      fromCurrency:(from&&from.currency)||'GBP',toCurrency:(to&&to.currency)||'GBP',
      sold:+f.sold,rate:+f.rate,fee,feeCategory:fee?f.feeCategory:'',received:+f.received,note:(f.description||'').trim()};
    const prevLegs=bankTx.filter(t=>t.fx&&t.fx.id===fx.id);
    const legId=leg=>((prevLegs.find(t=>t.fxLeg===leg)||{}).id)||uid();
    const common={date:f.date,reference:(f.reference||'').trim(),linkedDoc:null,fx};
    const legs=[
      {...common,id:legId('out'),fxLeg:'out',accountId:fx.fromAccountId,type:'out',amount:fx.sold,description:fx.note,category:''},
      {...common,id:legId('in'),fxLeg:'in',accountId:fx.toAccountId,type:'in',amount:Math.round((fx.received+fee)*100)/100,description:fx.note,category:''},
    ];
    if(fee)legs.push({...common,id:legId('fee'),fxLeg:'fee',accountId:fx.toAccountId,type:'out',amount:fee,
      description:`Exchange fee · ${fx.fromCurrency} → ${fx.toCurrency}`,category:fx.feeCategory});
    sBankTx([...bankTx.filter(t=>!(t.fx&&t.fx.id===fx.id)),...legs]);
    showToast(tr('Exchange saved'));
    go(prev);
  };
  const fxFormState=t=>({id:t.fx.id,date:t.date,fromAccountId:t.fx.fromAccountId,toAccountId:t.fx.toAccountId,
    sold:String(t.fx.sold),rate:String(t.fx.rate),fee:t.fx.fee?String(t.fx.fee):'',feeCategory:t.fx.feeCategory||'',received:String(t.fx.received),
    reference:t.reference||'',description:t.fx.note!=null?t.fx.note:(t.description||'')});
  // Rows of linked groups open the form of the whole group
  const editTx=t=>{
    if(t.fx){setCur(fxFormState(t));go(fxView);return;}
    if(t.xpayLeg==='fee'){const pay=bankTx.find(x=>x.xpay&&x.xpay.id===t.xpay.id&&x.xpayLeg==='pay');if(pay){setCur(pay);go(txView);}return;}
    setCur(t);go(txView);
  };
  return{saveBank,deleteBank,setDefaultBank,accountBalance,handleSaveBankTx,handleDeleteBankTx,handleSaveFx,editTx,syncDocStatuses};
}

function OpsBankAccountModal({bank,onSave,onCancel}){
  const[b,setB]=useState(bank);
  useEscape(onCancel);
  const s=(k,v)=>setB(d=>({...d,[k]:v}));
  return(<div className="gdlg-bg" style={{zIndex:1000}} onClick={onCancel}>
    <div className="glass gmodal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()} style={{width:500,maxWidth:'90vw'}}>
      <div className="gmodal-t">{b.id?tr('Edit Bank Account'):tr('New Bank Account')}</div>
      <div style={{marginBottom:12}}><Fld label={tr("Account Name")}><input value={b.accountName||''} onChange={e=>s('accountName',e.target.value)} className="fi"/></Fld></div>
      <div className="fg g2" style={{marginBottom:12}}>
        <Fld label={tr("Account Number")}><input value={b.accountNumber||''} onChange={e=>s('accountNumber',e.target.value)} className="fi"/></Fld>
        <Fld label={tr("BIC")}><input value={b.bic||''} onChange={e=>s('bic',e.target.value)} className="fi"/></Fld>
      </div>
      <div style={{marginBottom:12}}><Fld label={tr("IBAN")}><input value={b.iban||''} onChange={e=>s('iban',e.target.value)} className="fi"/></Fld></div>
      <div className="fg g2" style={{marginBottom:12}}>
        <Fld label={tr("Currency")}><select value={b.currency||'GBP'} onChange={e=>s('currency',e.target.value)} className="fi">{Object.entries(CURR).map(([c,v])=><option key={c} value={c}>{c} ({v})</option>)}</select></Fld>
        <Fld label={tr("Opening Balance")}><input type="number" value={b.openingBalance||''} onChange={e=>s('openingBalance',e.target.value)} className="fi" placeholder="0.00" step=".01"/></Fld>
      </div>
      <div style={{marginBottom:16}}>
        <Fld label={tr("Opening Balance Date")}><input type="date" value={b.openingBalanceDate||''} onChange={e=>s('openingBalanceDate',e.target.value)} className="fi"/></Fld>
      </div>
      <div style={{marginBottom:16}}>
        <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,cursor:'pointer'}}>
          <input type="checkbox" checked={b.isDefault||false} onChange={e=>s('isDefault',e.target.checked)}/>
          <span>{tr("Set as default bank account")}</span>
        </label>
      </div>
      <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
        <Btn v="bgh bsm" onClick={onCancel}>{tr("Cancel")}</Btn>
        <Btn v="bp bsm" onClick={()=>onSave({...b,id:b.id||uid(),accountName:toTitleCase(b.accountName),iban:(b.iban||'').trim().toUpperCase(),bic:(b.bic||'').trim().toUpperCase()})}>{tr("Save")}</Btn>
      </div>
    </div>
  </div>);
}

function OpsBankAccounts({banks,accountBalance,onOpen,onEdit,onDelete,onSetDefault}){
  return(<div className="content">
    <ListTools onExport={()=>exportExcel([['Account Name','Account Number','IBAN','BIC','Currency','Balance','Default'],...banks.map(b=>[b.accountName||'',b.accountNumber||'',b.iban||'',b.bic||'',b.currency||'',accountBalance(b),b.isDefault?'Yes':'No'])],'bank-accounts')}/>
    {banks.length===0?(
      <div className="tcard"><div className="empty"><Ico n="bank" size={40}/><div className="empty-t">{tr("No bank accounts yet")}</div><div className="empty-s">{tr("Add a bank account to start tracking transactions")}</div></div></div>
    ):(
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(280px,1fr))',gap:14}}>
        {banks.map(bank=>{
          const bal=accountBalance(bank);
          return(<div key={bank.id} style={{background:'var(--white)',border:'1px solid var(--g200)',borderRadius:10,padding:20,cursor:'pointer'}} onClick={()=>onOpen(bank)}>
            <div style={{display:'flex',alignItems:'center',marginBottom:10}}>
              <Ico n="bank" size={16} style={{color:'var(--gm-500)'}}/>
              <div style={{fontSize:14,fontWeight:700,color:'var(--g900)',marginLeft:8}}>{bank.accountName||tr('Unnamed Account')}</div>
              {bank.isDefault&&<span style={{marginLeft:8,fontSize:10,fontWeight:700,padding:'2px 8px',borderRadius:10,background:'var(--greenl)',color:'var(--green)'}}>{tr("DEFAULT")}</span>}
            </div>
            <div style={{fontSize:22,fontWeight:800,color:bal<0?'var(--red)':'var(--g900)',marginBottom:4}}>{CURR[bank.currency]||'£'}{fmt(bal)}</div>
            {(bank.accountNumber||bank.iban||bank.bic)?(
              <dl style={{display:'grid',gridTemplateColumns:'auto 1fr',columnGap:10,rowGap:3,margin:'0 0 14px',fontSize:12}}>
                {[['Account Number',bank.accountNumber],['IBAN',bank.iban],['BIC',bank.bic]].filter(([,v])=>v).map(([k,v])=>(<React.Fragment key={k}>
                  <dt style={{color:'var(--g500)'}}>{tr(k)}</dt>
                  <dd style={{margin:0,color:'var(--g700)',fontWeight:500,fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere'}}>{v}</dd>
                </React.Fragment>))}
              </dl>
            ):<div style={{fontSize:12,color:'var(--g500)',marginBottom:14}}>{tr('No account number')}</div>}
            <div style={{display:'flex',alignItems:'center',gap:6}} onClick={e=>e.stopPropagation()}>
              {!bank.isDefault&&<button onClick={()=>onSetDefault(bank.id)} style={{padding:'4px 10px',fontSize:11,fontWeight:600,background:'var(--g100)',border:'none',borderRadius:6,cursor:'pointer',color:'var(--g700)'}}>{tr("Set Default")}</button>}
              <div style={{flex:1}}/>
              <button onClick={()=>onEdit(bank)} className="ab"><Ico n="edit"/></button>
              <button onClick={()=>onDelete(bank.id)} className="ab danger"><Ico n="trash"/></button>
            </div>
          </div>);
        })}
      </div>
    )}
  </div>);
}

const obFxRateStr=r=>(+r).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:6});
// Statement-style detail line for a currency exchange leg: "FX Rate EUR 1 = GBP 0.834676, Fee: £0.38"
const obFxDetail=fx=>`FX Rate ${fx.fromCurrency} 1 = ${fx.toCurrency} ${obFxRateStr(fx.rate)}${fx.fee?`, Fee: ${CURR[fx.toCurrency]||''}${fmt(+fx.fee)}`:''}`;

function OpsBankLedger({account,banks,transactions,onBack,onNew,onExchange,onEdit,onDelete}){
  const[q,setQ]=useState('');
  const[dateFrom,setDateFrom]=useState('');
  const[dateTo,setDateTo]=useState('');
  const{sort,onSort}=useSort();
  const {pg,ps,setPg,setPs}=usePagination(JSON.stringify({q,dateFrom,dateTo,sort}));

  const openingEntry={id:'__opening__',date:account.openingBalanceDate||'',description:'Opening Balance',category:null,reference:'',linkedDoc:null,type:'in',amount:+(account.openingBalance||0),isOpening:true};
  // Same date + reference order as the default table view, so the running balance reads cleanly top to bottom
  const sorted=[openingEntry,...transactions].sort((a,b)=>{
    if(a.date!==b.date)return a.date<b.date?-1:1;
    if(a.isOpening)return -1;
    if(b.isOpening)return 1;
    return natCmp(a.reference,b.reference);
  });
  let running=0;
  const withBalance=sorted.map(t=>{
    running+=t.type==='in'?+t.amount:-t.amount;
    return{...t,balance:running};
  });

  // The exchange's own legs (out/in); its fee leg is shown as an ordinary expense row
  const isFx=t=>t.fx&&t.fxLeg!=='fee';
  const fxTitle=t=>isFx(t)?`${t.fx.fromCurrency} → ${t.fx.toCurrency}${t.description?' · '+t.description:''}`:t.description;
  // The other side of an exchange, shown under the amount like a bank statement does
  const fxCounter=t=>t.type==='out'?`${CURR[t.fx.toCurrency]||''}${fmt(+t.fx.received)}`:`${CURR[t.fx.fromCurrency]||''}${fmt(+t.fx.sold)}`;
  const fxOther=t=>(banks||[]).find(b=>b.id===(t.type==='out'?t.fx.toAccountId:t.fx.fromAccountId));
  // Cross-currency payment row: rate/fee line and the amount in the contact's currency, as on the statement
  const isXpay=t=>t.xpay&&t.xpayLeg==='pay';
  const isXcur=t=>isXpay(t)&&t.xpay.currency!==(account.currency||'GBP'); // paid in another currency
  const xpayDetail=t=>!isXcur(t)?tr(t.xpay.feeKind==='fx'?'Exchange difference: {0}':'Transfer fee: {0}',curSym+fmt(t.xpay.fee)):`FX Rate ${account.currency||'GBP'} 1 = ${t.xpay.currency} ${obFxRateStr(t.xpay.rate)}${t.xpay.fee?`, Fee: ${curSym}${fmt(t.xpay.fee)}`:''}`;
  const xpayAmt=t=>`${CURR[t.xpay.currency]||''}${fmt(t.xpay.amount)}`;

  const filtered=withBalance.filter(t=>{
    if(q&&![fxTitle(t),t.reference,t.category,t.contactName].some(x=>(x||'').toLowerCase().includes(q.toLowerCase())))return false;
    if(dateFrom&&t.date<dateFrom)return false;
    if(dateTo&&t.date>dateTo)return false;
    return true;
  });
  const totalIn=filtered.filter(t=>!t.isOpening).reduce((s,t)=>s+(t.type==='in'?+t.amount:0),0);
  const totalOut=filtered.filter(t=>!t.isOpening).reduce((s,t)=>s+(t.type==='out'?+t.amount:0),0);
  const curSym=CURR[account.currency]||'£';

  const linkLabel=t=>{
    if(t.xpayLeg==='fee'&&t.xpay.feeKind==='fx')return tr('Exchange difference');
    if(t.xpayLeg==='fee'&&t.xpay.currency===(account.currency||'GBP'))return tr('Transfer fee');
    if(t.fxLeg==='fee'||t.xpayLeg==='fee')return 'FX fee';
    if(t.fx){const o=fxOther(t);return `${t.type==='out'?'To':'From'} ${(o&&o.accountName)||t.fx[t.type==='out'?'toCurrency':'fromCurrency']}`;}
    const al=obTxAllocs(t);
    return al.length?al.map(x=>x.number).filter(Boolean).join(', ')||null:null; // document numbers alone are enough
  };
  // Fed newest-first so rows with equal keys keep the reverse-chronological order the balances were built in
  const shown=sortRows([...filtered].reverse(),sort,{date:t=>t.date,no:t=>t.reference,contact:t=>t.contactName,desc:fxTitle,
    category:t=>isFx(t)?'Currency Exchange':t.category,linked:linkLabel,in:t=>t.type==='in'?+t.amount:0,out:t=>t.type==='out'?+t.amount:0,balance:t=>t.balance});

  return(<div className="content">
    <FormHeader parent={'bank'} onBack={onBack} title={<>{account.accountName||tr('Bank Account')}</>} meta={<><span style={{fontSize:13,fontWeight:700,color:'var(--g600)'}}>{tr("Current: {0}{1}", curSym, fmt(running))}</span></>}>
      {(banks||[]).length>1&&<Btn v="bgh bsm" onClick={onExchange}><Ico n="convert"/>{tr("Exchange")}</Btn>}
      <Btn v="bp bsm" onClick={onNew}><Ico n="plus"/>{tr("New Transaction")}</Btn>
    </FormHeader>
    <ListTools q={q} onQ={setQ} placeholder={tr("Search description, reference...")} active={[dateFrom,dateTo].filter(Boolean).length} onClear={()=>{setDateFrom('');setDateTo('');}}
      extra={filtered.length>0&&<span className="lt-note">{tr("In: {0}{1} · Out: {2}{3}", curSym, fmt(totalIn), curSym, fmt(totalOut))}</span>}
      onExport={()=>exportExcel([['Date','Contact','Description','Category','Linked','In','Out','Balance'],...filtered.map(t=>[t.date||'',t.contactName||'',isFx(t)?`${fxTitle(t)} (${obFxDetail(t.fx)}; ${t.type==='out'?'received':'sold'} ${fxCounter(t)})`:isXpay(t)?`${t.description||''} (${xpayAmt(t)}; ${xpayDetail(t)})`:(t.description||''),isFx(t)?'Currency Exchange':(t.category||''),linkLabel(t)||'',t.type==='in'?+t.amount:'',t.type==='out'?+t.amount:'',t.balance])],`bank-${(account.accountName||'account').toLowerCase().replace(/[^a-z0-9]+/g,'-')}`)}>
      <FilterField label={tr("From")}><input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)}/></FilterField>
      <FilterField label={tr("To")}><input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)}/></FilterField>
    </ListTools>
    <div className="tcard"><table className="dt dt-fit" data-grow="3">
      <thead><tr>
        <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
        <SortTh k="contact" sort={sort} onSort={onSort}>{tr("Contact")}</SortTh>
        <SortTh k="desc" sort={sort} onSort={onSort}>{tr("Description")}</SortTh>
        <SortTh k="category" sort={sort} onSort={onSort}>{tr("Category")}</SortTh>
        <SortTh k="linked" sort={sort} onSort={onSort}>{tr("Linked")}</SortTh>
        <SortTh k="in" sort={sort} onSort={onSort} className="tar">{tr("In")}</SortTh>
        <SortTh k="out" sort={sort} onSort={onSort} className="tar">{tr("Out")}</SortTh>
        <SortTh k="balance" sort={sort} onSort={onSort} className="tar">{tr("Balance")}</SortTh>
        <th>{tr("Actions")}</th>
      </tr></thead>
      <tbody>{filtered.length===0?<tr><td colSpan={9}><div className="empty"><div className="empty-t">{tr("No transactions yet")}</div></div></td></tr>:shown.slice((pg-1)*ps,pg*ps).map(t=>(
        <tr key={t.id}>
          <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(t.date)||'—'}</td>
          <td style={{fontWeight:500,color:'var(--g800)'}}>{t.contactName||<span style={{color:'var(--g300)'}}>—</span>}</td>
          <td style={t.isOpening?{fontWeight:600,color:'var(--g700)'}:undefined}>{fxTitle(t)||'—'}{isFx(t)&&<div className="fx-sub">{obFxDetail(t.fx)}</div>}{isXpay(t)&&<div className="fx-sub">{xpayDetail(t)}</div>}</td>
          <td>{isFx(t)?<span className="fx-badge">{tr("FX")}</span>:t.category?<span style={{background:'var(--purplel)',color:'var(--purple)',padding:'2px 7px',borderRadius:10,fontSize:11,fontWeight:600}}>{t.category}</span>:'—'}</td>
          <td>{linkLabel(t)?<span style={{display:'inline-flex',alignItems:'center',gap:3,fontSize:10,fontWeight:600,padding:'2px 7px',borderRadius:5,background:'rgba(61,105,22,.09)',color:'#3D6916',border:'1px solid rgba(61,105,22,.18)'}}>{linkLabel(t)}</span>:<span style={{fontSize:11,color:'var(--g300)'}}>—</span>}</td>
          <td className="tar" style={{color:'var(--green)'}}>{t.type==='in'&&<>{curSym+fmt(+t.amount)}{isFx(t)&&<div className="fx-sub">{fxCounter(t)}</div>}{isXcur(t)&&<div className="fx-sub">{xpayAmt(t)}</div>}</>}</td>
          <td className="tar" style={{color:'var(--red)'}}>{t.type==='out'&&<>{curSym+fmt(+t.amount)}{isFx(t)&&<div className="fx-sub">{fxCounter(t)}</div>}{isXcur(t)&&<div className="fx-sub">{xpayAmt(t)}</div>}</>}</td>
          <td className="tar" style={{fontWeight:600}}>{curSym}{fmt(t.balance)}</td>
          <td>{!t.isOpening&&<div className="aw"><button className="ab" onClick={()=>{const{balance,...raw}=t;onEdit(raw);}}><Ico n="edit"/></button><button className="ab danger" onClick={()=>onDelete(t)}><Ico n="trash"/></button></div>}</td>
        </tr>
      ))}</tbody>
    </table><Pagination total={filtered.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
  </div>);
}

// Transaction kinds: money in / money out are payments with a contact (optionally settling an invoice);
// expense is a categorised cost with an optional payee. kind drives the form; type (in/out) drives balances.
const obTxKindOf=t=>t.kind||(t.type==='out'&&t.category&&!t.linkedDoc&&!t.contactId?'expense':(t.type||'in'));
// Which contact relationships to list first for each kind
const OB_TX_CONTACT_ORDER={in:['customer','both','owner','supplier','employee','expense'],out:['supplier','both','employee','owner','customer','expense'],expense:['expense']};

function OpsBankTxForm({tx:init,account,cats,incomeCats,contacts,invoices,receivedInvoices,bankTx,onSave,onCancel,onList,dirtyRef}){
  // Cross-currency payment (e.g. GBP account → supplier paid in USD) is entered as on the statement:
  // amount the contact paid/received in their currency, FX rate (1 account currency = ? payment currency)
  // and the bank fee in the account currency. Saved as tx.xpay (see handleSaveBankTx).
  const defaultFeeCat=((cats||[]).find(c=>/bank\s*(fee|charge)/i.test(c.name||''))||{}).name||'';
  const start=()=>{
    const x=init.xpay;
    // Same-currency payment with a transfer fee (xpay in the account currency): the amount is the payment itself
    const same=!!x&&x.currency===(account.currency||'GBP');
    return{...init,kind:obTxKindOf(init),allocations:obTxAllocs(init),linkedDoc:null,
      payCur:x?x.currency:(account.currency||'GBP'),payAmount:x&&!same?String(x.amount):'',rate:x&&!same?String(x.rate):'',fee:x&&x.fee?String(x.fee):'',
      feeCategory:(x&&x.feeCategory)||defaultFeeCat,feeKind:(x&&x.feeKind)||'fee',amount:x?String(same?x.amount:x.total):init.amount};
  };
  const[t,setT]=useState(start);
  // Payment-currency amount follows the ticked invoices until typed in
  const[payTouched,setPayTouched]=useState(!!init.xpay);
  const s=(k,v)=>setT(d=>({...d,[k]:v}));
  // Amount follows the allocated total until it is typed in (always the case when editing)
  const[amountTouched,setAmountTouched]=useState(!!init.id||!!init.amount);
  const _initStr=useRef(JSON.stringify(start()));
  const _isDirty=()=>JSON.stringify(t)!==_initStr.current;
  const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
  if(dirtyRef)dirtyRef.current=_isDirty;
  const isNew=!init.id;
  const kind=t.kind;
  const curSym=CURR[account.currency]||'£';
  const catList=kind==='in'?incomeCats:cats;
  const docType=kind==='in'?'invoice':kind==='out'?'received':'';

  const setKind=k=>setT(d=>{
    const next={...d,kind:k,type:k==='in'?'in':'out'};
    // Categories and documents differ between money in and money out
    if((d.kind==='in')!==(k==='in'))next.category='';
    if(k==='expense'||(d.kind==='in')!==(k==='in'))next.allocations=[];
    if(k==='expense')next.payCur=account.currency||'GBP';
    if(k==='expense'&&d.contactId&&!(contacts.find(c=>c.id===d.contactId&&c.type==='expense'))){next.contactId='';next.contactName='';}
    return next;
  });

  // Contacts grouped by relationship, most relevant groups first for this kind
  const contactGroups=(OB_TX_CONTACT_ORDER[kind]||[]).map(type=>({type,label:obContactTypeLabel(type),
    list:contacts.filter(c=>(c.type||'customer')===type).sort((a,b)=>obContactName(a).localeCompare(obContactName(b)))})).filter(g=>g.list.length);
  const setContact=id=>{
    const c=contacts.find(x=>x.id===id);
    setT(d=>({...d,contactId:id,contactName:c?obContactName(c):'',allocations:[]}));
  };

  // Open documents of the chosen contact in this account's currency (drafts included: paying one issues it).
  // Older transactions without a contact only list the documents they already settle.
  const accCur=account.currency||'GBP';
  const xmode=kind!=='expense'&&!!t.payCur&&t.payCur!==accCur;
  const docCur=xmode?t.payCur:accCur;
  // Account amount = payment ÷ rate, plus the fee going out (or minus it coming in)
  const xcalc=v=>{const a=+v.payAmount,r=+v.rate,f=+(v.fee||0);if(!(a>0&&r>0))return null;return obR2(v.kind==='out'?a/r+f:a/r-f);};
  const sx=(k,v)=>setT(d=>{const n={...d,[k]:v};if(!amountTouched){const c=xcalc(n);n.amount=c!=null?c.toFixed(2):'';}return n;});
  // The bank's extra amount is a transfer fee or an exchange (rounding) difference; both are booked as their own expense row
  const fxDiffCat=((cats||[]).find(c=>/kur\s*fark|exchange|\bfx\b/i.test(c.name||''))||{}).name||'';
  const setFeeKind=k=>setT(d=>({...d,feeKind:k,feeCategory:k==='fx'?(fxDiffCat||d.feeCategory):(defaultFeeCat||d.feeCategory)}));
  const setPayCur=c=>{setPayTouched(false);setT(d=>({...d,payCur:c,allocations:[],payAmount:'',rate:'',fee:'',amount:amountTouched?d.amount:''}));};
  const allocs=t.allocations||[];
  const allocOthers=obAllocatedByDoc(bankTx||[],init.id);
  const openDocs=!docType?[]:(docType==='invoice'?invoices:receivedInvoices).filter(d=>{
      const mine=allocs.some(x=>x.type===docType&&x.id===d.id);
      if(mine)return true;
      if(!t.contactName||d.status==='cancelled'||(d.currency||'GBP')!==docCur)return false;
      // The same match as the contact statement: received invoices by supplierId, names regardless of case and spacing
      // (the contact form title-cases company names, documents keep the supplier's own spelling)
      return docType==='invoice'?obNorm(d.client&&d.client.name)===obNorm(t.contactName):(!!t.contactId&&d.supplierId===t.contactId)||obNorm(d.supplier)===obNorm(t.contactName);
    }).map(d=>{const total=obDocTotal(d);const mine=allocs.find(x=>x.type===docType&&x.id===d.id);
      return{d,total,remaining:obR2(total-(allocOthers[obDocKey(docType,d.id)]||0)),mine};})
    .filter(x=>x.mine||x.remaining>0.005).sort((x,y)=>(x.d.date||'')<(y.d.date||'')?-1:1);
  const allocTotal=obR2(allocs.reduce((sum,x)=>sum+(+x.amount||0),0));
  const payTarget=xmode?(+t.payAmount||0):(+t.amount||0);
  const xc=xmode?xcalc(t):null;
  const applyAllocs=fn=>setT(d=>{
    const allocations=fn(d.allocations||[]);
    const n={...d,allocations};
    const sum=allocations.length?String(obR2(allocations.reduce((acc,x)=>acc+(+x.amount||0),0))):'';
    if(xmode){if(!payTouched){n.payAmount=sum;if(!amountTouched){const c=xcalc(n);n.amount=c!=null?c.toFixed(2):'';}}}
    else if(!amountTouched)n.amount=sum;
    return n;
  });
  const toggleDoc=o=>applyAllocs(list=>{
    if(list.some(x=>x.type===docType&&x.id===o.d.id))return list.filter(x=>!(x.type===docType&&x.id===o.d.id));
    // With an amount typed in, fill up to what is left of it; otherwise take the full outstanding
    const base=xmode?(payTouched?(+t.payAmount||0):null):(amountTouched?(+t.amount||0):null);
    const left=base==null?o.remaining:obR2(base-list.reduce((sum,x)=>sum+(+x.amount||0),0));
    return[...list,{type:docType,id:o.d.id,number:o.d.number,amount:String(obR2(Math.min(o.remaining,left>0.005?left:o.remaining)))}];
  });
  const setAllocAmt=(o,v)=>applyAllocs(list=>list.map(x=>x.type===docType&&x.id===o.d.id?{...x,amount:v}:x));

  const trySave=()=>{
    if(!t.date){uiAlert(tr('Enter a valid date.'));return;}
    if(!(+t.amount>0)){uiAlert(tr('Enter an amount.'));return;}
    if(isNew&&kind!=='expense'&&!t.contactId){uiAlert(tr("Select who the money {0}.", kind==='in'?tr('came from'):tr('went to')));return;}
    if(kind==='expense'&&!t.category){uiAlert(tr('Select an expense category.'));return;}
    if(xmode){
      if(!(+t.payAmount>0)||!(+t.rate>0)||+(t.fee||0)<0){uiAlert(tr("Enter the amount in {0} and the FX rate (fee cannot be negative).", t.payCur));return;}
      if(+(t.fee||0)>0&&!t.feeCategory){uiAlert(tr('Select an expense category for the fee.'));return;}
    }
    if(!xmode&&kind!=='expense'){
      if(+(t.fee||0)<0){uiAlert(tr('The fee cannot be negative.'));return;}
      if(+(t.fee||0)>0&&!t.feeCategory){uiAlert(tr('Select an expense category for the fee.'));return;}
      if(kind==='in'&&+(t.fee||0)>=+t.amount){uiAlert(tr('The fee must be less than the amount received.'));return;}
    }
    for(const o of openDocs){if(o.mine&&(!(+o.mine.amount>0)||+o.mine.amount>o.remaining+0.005)){uiAlert(tr("Amount for {0} must be between 0 and its outstanding {1}.", o.d.number, obCurFmt(docCur,o.remaining)));return;}}
    if(allocTotal>payTarget+0.005){uiAlert(tr("The invoices total {0}, more than the payment of {1}.", obCurFmt(docCur,allocTotal), obCurFmt(docCur,payTarget)));return;}
    if(account.openingBalanceDate&&t.date<account.openingBalanceDate){
      uiAlert(tr("This transaction is dated before the account's Opening Balance date ({0}). Pick a later date.", account.openingBalanceDate));
      return;
    }
    const allocations=kind==='expense'?[]:allocs.map(x=>({...x,amount:obR2(+x.amount)}));
    const{payCur,payAmount,rate,fee,feeCategory,feeKind,...rest}=t;
    // Same currency with a transfer fee: kept as an xpay at rate 1, so the fee gets its own expense row like a cross-currency one
    const sameFee=!xmode&&kind!=='expense'&&+fee>0;
    const xpay=xmode?{id:(init.xpay&&init.xpay.id)||uid(),currency:payCur,amount:obR2(+payAmount),rate:+rate,fee:obR2(+fee||0),feeCategory:+fee>0?feeCategory:'',feeKind:+fee>0?(feeKind||'fee'):'',total:obR2(+t.amount)}:sameFee?{id:(init.xpay&&init.xpay.id)||uid(),currency:accCur,amount:obR2(+t.amount),feeKind:feeKind||'fee',rate:1,fee:obR2(+fee),feeCategory,total:obR2(kind==='out'?+t.amount+(+fee):+t.amount-(+fee))}:null;
    onSave({...rest,type:kind==='in'?'in':'out',allocations,linkedDoc:null,xpay,description:toSentenceCase(t.description)});
  };

  const kinds=[['in','Money In','Payment received from a contact'],['out','Money Out','Payment made to a contact'],['expense','Expense','A cost booked to an expense category']];
  const catSelect=(<select value={t.category||''} onChange={x=>s('category',x.target.value)} className="fi"><option value="">{kind==='expense'?tr('— Select —'):tr('— None —')}</option>{groupCats(catList).map(({main,children})=>children.length===0?<option key={main.id} value={main.name}>{main.name}</option>:<optgroup key={main.id} label={main.name}>{children.map(ch=><option key={ch.id} value={ch.name}>{ch.name}</option>)}</optgroup>)}</select>);

  return(<div className="content"><div className="fw">
    <FormHeader parent={'bank'} onBack={_handleCancel} onList={onList} trail={account?[{label:account.accountName||tr('Bank Account'),onClick:_handleCancel}]:[]} title={<>{t.id?tr('Edit Transaction'):tr('New Transaction')}</>} meta={<><span style={{fontSize:13,color:'var(--g500)'}}>{account.accountName||tr('Account')} · {curSym}</span></>}>
      <Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="tx-kinds" role="radiogroup" aria-label={tr("Transaction type")}>
      {kinds.map(([k,label,hint])=>(
        <button key={k} type="button" role="radio" aria-checked={kind===k} className={`tx-kind tx-${k}${kind===k?' active':''}`} onClick={()=>setKind(k)}>
          <span className="tx-kind-l">{label}</span><span className="tx-kind-h">{hint}</span>
        </button>
      ))}
    </div>
    <div className="fc"><div className="fct">{tr("Details")}</div>
      <div className="fg g3">
        <Fld label={tr("Date")}><input type="date" value={t.date||''} onChange={x=>s('date',x.target.value)} className="fi"/></Fld>
        <Fld label={xmode?tr("Amount {0} Account ({1})", kind==='out'?tr('Out of'):tr('Into'), accCur):tr("Amount ({0})", accCur)}><input type="number" value={t.amount||''} onChange={x=>{setAmountTouched(true);s('amount',x.target.value);}} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
        <Fld label={tr("Reference")}><input value={t.reference||''} onChange={x=>s('reference',x.target.value)} className="fi" placeholder={tr("Ref No")}/></Fld>
      </div>
      <div className="fg g2" style={{marginTop:12}}>
        <Fld label={kind==='in'?tr('Received From *'):kind==='out'?tr('Paid To *'):tr('Payee (optional)')}>
          <select value={t.contactId||''} onChange={x=>setContact(x.target.value)} className="fi">
            <option value="">{kind==='expense'?tr('— None —'):tr('— Select contact —')}</option>
            {contactGroups.map(g=><optgroup key={g.type} label={g.label}>{g.list.map(c=><option key={c.id} value={c.id}>{obContactName(c)}</option>)}</optgroup>)}
            {t.contactId&&!contacts.some(c=>c.id===t.contactId)&&<option value={t.contactId}>{tr("{0} (deleted)", t.contactName)}</option>}
          </select>
          {contactGroups.length===0&&<span className="fx-hint">{kind==='expense'?tr('Add contacts with the Expense relationship under Contacts.'):tr('No contacts yet. Add them under Contacts.')}</span>}
        </Fld>
        <Fld label={kind==='expense'?tr('Expense Category *'):tr("{0} Category (optional)", kind==='in'?tr('Income'):tr('Expense'))}>{catSelect}</Fld>
      </div>
      {kind!=='expense'&&<div className={xmode?'tx-xpay':''} style={{marginTop:12}}>
        <div className="fg g4">
          <Fld label={tr("Payment Currency")}><select value={t.payCur||accCur} onChange={x=>setPayCur(x.target.value)} className="fi">{Object.keys(CURR).map(k=><option key={k} value={k}>{k}{k===accCur?tr(' (account)'):''}</option>)}</select></Fld>
          {xmode&&<>
            <Fld label={`${kind==='out'?'Received by Payee':'Paid by Contact'} (${t.payCur})`}><input type="number" value={t.payAmount} onChange={x=>{setPayTouched(true);sx('payAmount',x.target.value);}} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
            <Fld label={tr("FX Rate (1 {0} = ? {1})", accCur, t.payCur)}><input type="number" value={t.rate} onChange={x=>sx('rate',x.target.value)} className="fi" placeholder="0.000000" min="0" step="any"/></Fld>
            <Fld label={tr("Fee ({0})", accCur)}><input type="number" value={t.fee} onChange={x=>sx('fee',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
          </>}
          {!xmode&&<Fld label={t.feeKind==='fx'?tr("Exchange Difference ({0})", accCur):tr("Transfer Fee ({0})", accCur)}><input type="number" value={t.fee||''} onChange={x=>s('fee',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>}
        </div>
        {xmode&&xc!=null&&<div className="fx-calc">{obCurFmt(t.payCur,+t.payAmount)} ÷ {obFxRateStr(t.rate)}{+t.fee?tr(" {0} {1} fee", kind==='out'?'+':'−', obCurFmt(accCur,+t.fee)):''} = <strong>{obCurFmt(accCur,xc)}</strong> {kind==='out'?tr('out of the account'):tr('into the account')}
          {Math.abs(xc-(+t.amount||0))>0.005&&<span className="fx-warn"> {tr("· the amount above differs — check it against the statement")}</span>}
        </div>}
        {!xmode&&+t.fee>0&&+t.amount>0&&<div className="fx-calc">{obCurFmt(accCur,+t.amount)} {kind==='out'?'+':'−'} {obCurFmt(accCur,+t.fee)} {t.feeKind==='fx'?tr("exchange difference"):tr("transfer fee")} = <strong>{obCurFmt(accCur,obR2(kind==='out'?+t.amount+(+t.fee):+t.amount-(+t.fee)))}</strong> {kind==='out'?tr('out of the account'):tr('into the account')}</div>}
        {+t.fee>0&&<div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Difference Type")}><select value={t.feeKind||'fee'} onChange={x=>setFeeKind(x.target.value)} className="fi"><option value="fee">{tr("Transfer Fee")}</option><option value="fx">{tr("Exchange Difference")}</option></select></Fld>
          <Fld label={tr("Fee Expense Category")}><select value={t.feeCategory||''} onChange={x=>s('feeCategory',x.target.value)} className="fi"><option value="">{tr("— Select —")}</option>{groupCats(cats||[]).map(({main,children})=>children.length===0?<option key={main.id} value={main.name}>{main.name}</option>:<optgroup key={main.id} label={main.name}>{children.map(ch=><option key={ch.id} value={ch.name}>{ch.name}</option>)}</optgroup>)}</select>
            <span className="fx-hint">{tr("The fee is booked as a separate expense row.")}</span></Fld>
        </div>}
      </div>}
      {docType&&(t.contactId||allocs.length>0)&&<div className="tx-alloc">
        <div className="tx-alloc-t">{kind==='in'?tr('Invoices settled by this payment'):tr('Received invoices settled by this payment')} <span>{tr("(optional · {0})", docCur)}</span></div>
        {openDocs.length===0?<div className="fx-hint">{tr("No open {0} in {1} for this contact.", kind==='in'?tr('invoices'):tr('received invoices'), docCur)}</div>:(
        <table className="tx-alloc-tbl">
          <thead><tr><th/><th>{tr("Document")}</th><th>{tr("Date")}</th><th className="tar">{tr("Total")}</th><th className="tar">{tr("Outstanding")}</th><th className="tar">{tr("This payment")}</th></tr></thead>
          <tbody>{openDocs.map(o=>(
            <tr key={o.d.id} className={o.mine?'on':''}>
              <td><input type="checkbox" checked={!!o.mine} onChange={()=>toggleDoc(o)} aria-label={tr('Settle ')+o.d.number}/></td>
              <td style={{fontWeight:600}}>{o.d.number||'—'}{o.d.status==='draft'&&<span className="tx-draft">{tr("Draft")}</span>}</td>
              <td style={{color:'var(--g500)'}}>{fmtD(o.d.date)||'—'}</td>
              <td className="tar">{obCurFmt(docCur,o.total)}</td>
              <td className="tar">{obCurFmt(docCur,o.remaining)}</td>
              <td className="tar">{o.mine?<input type="number" value={o.mine.amount} onChange={x=>setAllocAmt(o,x.target.value)} className="fi tx-alloc-in" min="0" step=".01"/>:<span style={{color:'var(--g300)'}}>—</span>}</td>
            </tr>))}</tbody>
        </table>)}
        {allocs.length>0&&<div className={`tx-alloc-sum${allocTotal>payTarget+0.005?' over':''}`}>
          {tr("Allocated")} <strong>{obCurFmt(docCur,allocTotal)}</strong> {tr("of")} {obCurFmt(docCur,payTarget)}
          {allocTotal>payTarget+0.005?tr(' — more than the payment'):payTarget-allocTotal>0.005?tr(" · {0} on account", obCurFmt(docCur,obR2(payTarget-allocTotal))):''}
        </div>}
      </div>}
      <div className="fg g1" style={{marginTop:12}}>
        <Fld label={tr("Description")}><input value={t.description||''} onChange={x=>s('description',x.target.value)} className="fi" placeholder={tr("What was this for?")}/></Fld>
      </div>
    </div>
    <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn></div>
  </div></div>);
}

// Currency exchange between two bank accounts, entered from the bank statement:
// amount out (source currency), FX rate, fee (target currency) and amount in (target currency).
function OpsFxForm({fx:init,banks,cats,accountBalance,onSave,onCancel,onList,dirtyRef}){
  // The fee is booked as an expense; preselect a "Bank Fee"/"Bank Charges" category when there is one
  const defaultFeeCat=((cats||[]).find(c=>/bank\s*(fee|charge)/i.test(c.name||''))||{}).name||'';
  const[f,setF]=useState(()=>({...init,feeCategory:init.feeCategory||defaultFeeCat}));
  // Amount In follows out × rate − fee until it is typed in by hand (always the case when editing)
  const[receivedTouched,setReceivedTouched]=useState(!!init.id);
  const _initStr=useRef(JSON.stringify(f));
  const _isDirty=()=>JSON.stringify(f)!==_initStr.current;
  const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
  if(dirtyRef)dirtyRef.current=_isDirty;

  const calc=v=>{const sold=+v.sold,rate=+v.rate,fee=+(v.fee||0);return sold>0&&rate>0?Math.round((sold*rate-fee)*100)/100:null;};
  const s=(k,v)=>setF(d=>{
    const n={...d,[k]:v};
    if(!receivedTouched&&['sold','rate','fee'].includes(k)){const c=calc(n);n.received=c==null?'':c.toFixed(2);}
    return n;
  });
  const from=banks.find(b=>b.id===f.fromAccountId);
  const to=banks.find(b=>b.id===f.toAccountId);
  const fromCur=(from&&from.currency)||'GBP',toCur=(to&&to.currency)||'GBP';
  const fromSym=CURR[fromCur]||'',toSym=CURR[toCur]||'';
  const calculated=calc(f);
  const mismatch=calculated!=null&&f.received!==''&&Math.abs(calculated-+f.received)>0.005;
  // When editing, this exchange's own outflow is already in the balance
  const available=from?accountBalance(from)+(init.id&&init.fromAccountId===from.id?+init.sold:0):0;
  const accOpt=b=><option key={b.id} value={b.id}>{b.accountName||tr('Unnamed')} ({b.currency||tr('GBP')})</option>;

  const trySave=()=>{
    if(!f.date){uiAlert(tr('Enter a valid date.'));return;}
    if(!from||!to){uiAlert(tr('Select both accounts.'));return;}
    if(from.id===to.id){uiAlert(tr('Choose two different accounts.'));return;}
    if(!(+f.sold>0)||!(+f.rate>0)||!(+f.received>0)||+(f.fee||0)<0){uiAlert(tr('Enter the amount out, FX rate and amount in (fee cannot be negative).'));return;}
    if(+(f.fee||0)>0&&!f.feeCategory){uiAlert(tr('Select an expense category for the fee.'));return;}
    const early=[from,to].find(b=>b.openingBalanceDate&&f.date<b.openingBalanceDate);
    if(early){uiAlert(tr("This exchange is dated before the Opening Balance date of {0} ({1}). Pick a later date.", early.accountName, fmtD(early.openingBalanceDate)));return;}
    onSave(f);
  };

  return(<div className="content"><div className="fw">
    <FormHeader parent={'bank'} onBack={_handleCancel} onList={onList} title={<>{init.id?tr('Edit Currency Exchange'):tr('Currency Exchange')}</>}>
      <Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="fc"><div className="fct">{tr("Accounts")}</div>
      <div className="fx-accounts">
        <Fld label={tr("From Account (money out)")}>
          <select value={f.fromAccountId||''} onChange={x=>s('fromAccountId',x.target.value)} className="fi"><option value="">{tr("— Select —")}</option>{banks.map(accOpt)}</select>
          {from&&<span className={`fx-hint${+f.sold>available?' fx-warn':''}`}>{tr("Balance: {0}{1}{2}", fromSym, fmt(available), +f.sold>available?tr(' — lower than the amount out'):'')}</span>}
        </Fld>
        <button type="button" className="fx-swap" title={tr("Swap accounts")} aria-label={tr("Swap accounts")} onClick={()=>setF(d=>({...d,fromAccountId:d.toAccountId,toAccountId:d.fromAccountId}))}><Ico n="convert" size={15}/></button>
        <Fld label={tr("To Account (money in)")}>
          <select value={f.toAccountId||''} onChange={x=>s('toAccountId',x.target.value)} className="fi"><option value="">{tr("— Select —")}</option>{banks.map(accOpt)}</select>
        </Fld>
      </div>
      <div className="fg g2" style={{marginTop:12}}>
        <Fld label={tr("Date")}><input type="date" value={f.date||''} onChange={x=>s('date',x.target.value)} className="fi"/></Fld>
        <Fld label={tr("Reference")}><input value={f.reference||''} onChange={x=>s('reference',x.target.value)} className="fi" placeholder={tr("Statement reference")}/></Fld>
      </div>
    </div>
    <div className="fc"><div className="fct">{tr("Amounts (as on the bank statement)")}</div>
      <div className="fg g4">
        <Fld label={tr("Amount Out ({0})", fromCur)}><input type="number" value={f.sold} onChange={x=>s('sold',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
        <Fld label={tr("FX Rate (1 {0} = ? {1})", fromCur, toCur)}><input type="number" value={f.rate} onChange={x=>s('rate',x.target.value)} className="fi" placeholder="0.000000" min="0" step="any"/></Fld>
        <Fld label={tr("Fee ({0})", toCur)}><input type="number" value={f.fee} onChange={x=>s('fee',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
        <Fld label={tr("Amount In ({0})", toCur)}><input type="number" value={f.received} onChange={x=>{setReceivedTouched(true);s('received',x.target.value);}} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
      </div>
      {calculated!=null&&<div className="fx-calc">{fromSym}{fmt(+f.sold)} × {obFxRateStr(f.rate)}{+f.fee?tr(" − {0}{1} fee", toSym, fmt(+f.fee)):''} = <strong>{toSym}{fmt(calculated)}</strong>
        {mismatch&&<span className="fx-warn"> {tr("· Amount In differs from this — check it against the statement")}</span>}
      </div>}
      <div className="fg g2" style={{marginTop:12}}>
        {+f.fee>0&&<Fld label={tr("Fee Expense Category")}>
          <select value={f.feeCategory||''} onChange={x=>s('feeCategory',x.target.value)} className="fi"><option value="">{tr("— Select —")}</option>{groupCats(cats||[]).map(({main,children})=>children.length===0?<option key={main.id} value={main.name}>{main.name}</option>:<optgroup key={main.id} label={main.name}>{children.map(ch=><option key={ch.id} value={ch.name}>{ch.name}</option>)}</optgroup>)}</select>
          <span className="fx-hint">{tr("The fee is booked as a separate expense: {0}{1} in, {2}{3} fee out.", toSym, fmt(+f.received+ +f.fee), toSym, fmt(+f.fee))}</span>
        </Fld>}
        <Fld label={tr("Description (optional)")}><input value={f.description||''} onChange={x=>s('description',x.target.value)} className="fi" placeholder={tr("e.g. Supplier payment funding")}/></Fld>
      </div>
    </div>
    <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn></div>
  </div></div>);
}

// ── Contact balances and statement (Sales & Procurement) ──
// Started as a copy of the Official portal's contact statement, reading this portal's documents: sales invoices name
// their customer in client.company (or client.contact), received invoices their supplier in supplierId / supplierCompany.
// Every contact is followed the same way, whatever its relationship: debits and credits, and the difference is the balance.
// Debit (+, owed to us): sales invoices (not draft/cancelled), money out, the debit side of a contact transfer.
// Credit (−, owed by us or paid to us): received invoices (not cancelled), money in, the credit side of a contact transfer.
const obNorm=v=>(v||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('tr');
const obContactLedger=(c,{sales:allSales,bills:allBills,bankTx,virmans=[],banks})=>{
  const name=obContactName(c),key=obNorm(name);
  const accCur=id=>((banks.find(b=>b.id===id)||{}).currency)||'GBP';
  const sales=allSales.filter(d=>!!key&&obNorm(d.client&&(d.client.company||d.client.contact))===key);
  const bills=allBills.filter(d=>d.supplierId===c.id||(!!key&&obNorm(d.supplierCompany)===key));
  const own=new Set([...sales.map(d=>obDocKey('invoice',d.id)),...bills.map(d=>obDocKey('received',d.id))]);
  const paidTo=obAllocatedByDoc([...bankTx,...virmans]);
  const entries=[];
  sales.filter(d=>d.status!=='draft'&&d.status!=='cancelled').forEach(d=>entries.push({id:'d'+d.id,date:d.date||'',kind:'invoice',ref:d.number,desc:'Sales invoice',cur:d.currency||'GBP',amount:obDocTotal(d),doc:d}));
  bills.filter(d=>d.status!=='cancelled').forEach(d=>entries.push({id:'d'+d.id,date:d.date||'',kind:'bill',ref:d.number,desc:'Received invoice',cur:d.currency||'GBP',amount:-obDocTotal(d),doc:d}));
  bankTx.forEach(t=>{
    if(t.fx||t.xpayLeg==='fee')return;
    let amt;
    if(t.contactId===c.id)amt=t.xpay?+t.xpay.amount:+t.amount;
    // payments without a contact still count for the documents they settle
    else if(!t.contactId)amt=obTxAllocs(t).filter(a=>own.has(obDocKey(a.type,a.id))).reduce((s,a)=>s+(+a.amount||0),0);
    if(!amt)return;
    const al=obTxAllocs(t);
    entries.push({id:'t'+t.id,date:t.date||'',kind:t.type==='in'?'in':'out',ref:al.map(a=>a.number).filter(Boolean).join(', ')||t.reference||'',
      desc:(t.description||(t.type==='in'?'Payment received':'Payment made'))+(t.xpay&&t.xpay.currency!==accCur(t.accountId)?` · ${obCurFmt(accCur(t.accountId),t.xpay.total)} via ${accCur(t.accountId)} account`:''),
      cur:t.xpay?t.xpay.currency:accCur(t.accountId),amount:t.type==='in'?-amt:amt,tx:t});
  });
  // A contact transfer moves an amount from one contact's account to another's: debit on one side, credit on the other
  virmans.forEach(v=>{
    const side=v.debitId===c.id?1:v.creditId===c.id?-1:0;
    if(!side)return;
    const other=side>0?v.creditName:v.debitName;
    entries.push({id:'v'+v.id,date:v.date||'',kind:'virman',ref:(v.allocations||[]).map(a=>a.number).filter(Boolean).join(', ')||v.reference||'',
      desc:(v.description?v.description+' · ':'')+`${side>0?'from':'to'} ${other||'—'}`,cur:v.currency||'GBP',amount:side*(+v.amount||0),virman:v});
  });
  // Chronological, then by document number, so the running balance matches the table read bottom-up
  entries.sort((a,b)=>natCmp(a.date,b.date)||natCmp(a.ref,b.ref));
  const byCur={};
  entries.forEach(e=>{
    const s=byCur[e.cur]||(byCur[e.cur]={debit:0,credit:0,balance:0});
    if(e.amount>0)s.debit+=e.amount;else s.credit-=e.amount;
    s.balance+=e.amount;
  });
  Object.values(byCur).forEach(s=>Object.keys(s).forEach(k=>{s[k]=obR2(s[k]);}));
  // Open documents with what is still outstanding on each
  const today=td();
  const open=[...sales.filter(d=>d.status!=='draft'&&d.status!=='cancelled').map(d=>({type:'invoice',d})),...bills.filter(d=>d.status!=='cancelled').map(d=>({type:'received',d}))]
    .map(({type,d})=>{const total=obDocTotal(d),paid=obR2(paidTo[obDocKey(type,d.id)]||0);return{type,d,total,paid,outstanding:obR2(total-paid),overdue:!!d.dueDate&&d.dueDate<today}})
    .filter(x=>x.outstanding>0.005).sort((a,b)=>(a.d.dueDate||a.d.date||'')<(b.d.dueDate||b.d.date||'')?-1:1);
  return{entries,byCur,open};
};
const obTypeLabel=c=>({supplier:tr('Supplier'),both:tr('Customer & Supplier'),source:tr('Sub-supplier'),owner:tr('Partner'),employee:tr('Employee'),expense:tr('Expense')})[c.type]||tr('Customer');
const obCurList=m=>Object.entries(m).filter(([,v])=>Math.abs(v)>0.005);
// A balance as on a statement: the amount with D (debit: they owe us) or C (credit: we owe them)
const obBalTag=v=>v>0.005?tr('D'):v<-0.005?tr('C'):'';

function OpsContactStatement({contact:c,sales,bills,bankTx,virmans,banks,onBack,onEdit,onEditVirman,onDeleteVirman}){
  const{entries,byCur,open}=obContactLedger(c,{sales,bills,bankTx,virmans,banks});
  const curs=Object.keys(byCur);
  const[cur,setCur]=useState(curs[0]||'GBP');
  const s=byCur[cur]||{debit:0,credit:0,balance:0};
  let running=0;
  const rows=entries.filter(e=>e.cur===cur).map(e=>{running=obR2(running+e.amount);return{...e,balance:running};});
  const{sort:oSort,onSort:onOSort}=useSort();
  const{sort:stSort,onSort:onStSort}=useSort();
  const openRows=sortRows(open.filter(o=>(o.d.currency||'GBP')===cur),oSort,{date:o=>o.d.date,no:o=>o.d.number,type:o=>o.type,due:o=>o.d.dueDate,total:o=>o.total,paid:o=>o.paid,outstanding:o=>o.outstanding});
  // Fed newest-first so equal keys keep the reverse-chronological order the balances were built in
  const stRows=sortRows([...rows].reverse(),stSort,{date:e=>e.date,no:e=>e.ref,type:e=>e.kind,desc:e=>e.desc,debit:e=>e.amount>0?e.amount:0,credit:e=>e.amount<0?-e.amount:0,balance:e=>e.balance});
  const name=obContactName(c);
  const kindLabel={invoice:'Invoice',bill:'Received Invoice',in:'Money In',out:'Money Out',virman:'Contact Transfer'};
  const balNote=b=>Math.abs(b)<0.005?tr('Settled'):b>0?tr("{0} owes us", name):tr('We owe ')+name;
  const exportRows=()=>exportExcel([['Date','Reference','Type','Description','Debit','Credit','Balance'],...rows.map(e=>[e.date,e.ref,kindLabel[e.kind],e.desc,e.amount>0?e.amount:'',e.amount<0?-e.amount:'',e.balance])],`statement-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${cur.toLowerCase()}`);

  return(<div className="content">
    <FormHeader parent={'customers'} onBack={onBack} title={<>{name}</>} meta={<><span className="ct-type">{obTypeLabel(c)}</span></>}>
      {rows.length>0&&<Btn v="bex bsm" onClick={exportRows}><Ico n="export"/>{tr("Export Statement")}</Btn>}
      <Btn v="bgh bsm" onClick={()=>onEdit(c)}><Ico n="edit"/>{tr("Edit Contact")}</Btn>
    </FormHeader>
    {(c.contact||c.email||c.phone||c.address)&&<div className="ct-info" aria-label={tr("Contact Info")}>
      {c.contact&&<div className="ct-info-i"><div className="ct-info-l">{tr("Contact Person")}</div><div className="ct-info-v">{c.contact}</div></div>}
      {c.email&&<div className="ct-info-i"><div className="ct-info-l">{tr("Email")}</div><div className="ct-info-v"><a href={`mailto:${c.email}`} className="ct-info-a">{c.email}</a></div></div>}
      {c.phone&&<div className="ct-info-i"><div className="ct-info-l">{tr("Phone")}</div><div className="ct-info-v"><a href={`tel:${c.phone.replace(/[^\d+]/g,'')}`} className="ct-info-a">{c.phone}</a></div></div>}
      {c.address&&<div className="ct-info-i ct-info-wide"><div className="ct-info-l">{tr("Address")}</div><div className="ct-info-v">{c.address}</div></div>}
    </div>}
    {curs.length>1&&<div className="st-tabs" style={{marginBottom:14}}>{curs.map(k=><button key={k} className={`st-tab${k===cur?' active':''}`} onClick={()=>setCur(k)}>{k}</button>)}</div>}
    {entries.length===0?<div className="tcard"><div className="empty"><Ico n="customers" size={36}/><div className="empty-t">{tr("No invoices or payments yet")}</div><div className="empty-s">{tr("Invoices in this name and bank transactions with this contact appear here")}</div></div></div>:(<>
      <div className="ct-cards">
        <div className="ct-card"><div className="ct-card-l">{tr('Debit')}</div><div className="ct-card-v">{obCurFmt(cur,s.debit)}</div></div>
        <div className="ct-card"><div className="ct-card-l">{tr('Credit')}</div><div className="ct-card-v">{obCurFmt(cur,s.credit)}</div></div>
        <div className={`ct-card ct-bal${s.balance>0.005?' pos':s.balance<-0.005?' neg':''}`}>
          <div className="ct-card-l">{tr('Balance')}</div>
          <div className="ct-card-v">{obCurFmt(cur,Math.abs(s.balance))}{obBalTag(s.balance)&&<span className="ct-bal-tag">{obBalTag(s.balance)}</span>}</div>
          <div className="ct-card-n">{balNote(s.balance)}</div>
        </div>
      </div>
      {openRows.length>0&&<div className="tcard" style={{marginBottom:16}}>
        <div className="tcard-hdr"><span className="tcard-hdr-t">{tr("Open Documents")}</span></div>
        <table className="dt dt-fit" data-grow="3">
          <thead><tr>
            <SortTh k="date" sort={oSort} onSort={onOSort}>{tr("Date")}</SortTh>
            <SortTh k="no" sort={oSort} onSort={onOSort}>{tr("Number")}</SortTh>
            <SortTh k="type" sort={oSort} onSort={onOSort}>{tr("Type")}</SortTh>
            <SortTh k="due" sort={oSort} onSort={onOSort}>{tr("Due")}</SortTh>
            <SortTh k="total" sort={oSort} onSort={onOSort} className="tar">{tr("Total")}</SortTh>
            <SortTh k="paid" sort={oSort} onSort={onOSort} className="tar">{tr("Paid")}</SortTh>
            <SortTh k="outstanding" sort={oSort} onSort={onOSort} className="tar">{tr("Outstanding")}</SortTh>
          </tr></thead>
          <tbody>{openRows.map(o=><tr key={o.type+o.d.id}>
            <td style={{fontSize:12,color:'var(--g500)'}}>{fmtD(o.d.date)||'—'}</td>
            <td style={{fontWeight:600}}>{o.d.number||'—'}</td>
            <td style={{fontSize:12,color:'var(--g600)'}}>{o.type==='invoice'?tr('Sales Invoice'):tr('Received Invoice')}</td>
            <td style={{fontSize:12,color:o.overdue?'var(--red)':'var(--g500)',fontWeight:o.overdue?600:400}}>{fmtD(o.d.dueDate)||'—'}{o.overdue&&tr(' · overdue')}</td>
            <td className="tar">{obCurFmt(cur,o.total)}</td>
            <td className="tar" style={{color:'var(--g500)'}}>{o.paid?obCurFmt(cur,o.paid):'—'}</td>
            <td className="tar" style={{fontWeight:700}}>{obCurFmt(cur,o.outstanding)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      <div className="tcard">
        <div className="tcard-hdr"><span className="tcard-hdr-t">{tr("Statement ({0})", cur)}</span><span style={{fontSize:11.5,color:'var(--g400)'}}>{tr("Debit = owed to us · Credit = owed by us or paid to us")}</span></div>
        <table className="dt dt-fit" data-grow="4">
          <thead><tr>
            <SortTh k="date" sort={stSort} onSort={onStSort}>{tr("Date")}</SortTh>
            <SortTh k="no" sort={stSort} onSort={onStSort}>{tr("Reference")}</SortTh>
            <SortTh k="type" sort={stSort} onSort={onStSort}>{tr("Type")}</SortTh>
            <SortTh k="desc" sort={stSort} onSort={onStSort}>{tr("Description")}</SortTh>
            <SortTh k="debit" sort={stSort} onSort={onStSort} className="tar">{tr("Debit")}</SortTh>
            <SortTh k="credit" sort={stSort} onSort={onStSort} className="tar">{tr("Credit")}</SortTh>
            <SortTh k="balance" sort={stSort} onSort={onStSort} className="tar">{tr("Balance")}</SortTh>
            <th/>
          </tr></thead>
          <tbody>{stRows.map(e=><tr key={e.id}>
            <td style={{fontSize:12,color:'var(--g500)'}}>{fmtD(e.date)||'—'}</td>
            <td style={{fontWeight:500}}>{e.ref||'—'}</td>
            <td><span className={`ct-kind ct-k-${e.kind}`}>{tr(kindLabel[e.kind])}</span></td>
            <td style={{color:'var(--g600)'}}>{e.desc}</td>
            <td className="tar">{e.amount>0?obCurFmt(cur,e.amount):''}</td>
            <td className="tar">{e.amount<0?obCurFmt(cur,-e.amount):''}</td>
            <td className="tar" style={{fontWeight:600,color:e.balance<-0.005?'var(--red)':'var(--g900)'}}>{obCurFmt(cur,Math.abs(e.balance))}{obBalTag(e.balance)&&<span className="ct-bal-tag">{obBalTag(e.balance)}</span>}</td>
            <td>{e.virman&&<div className="aw">
              <button className="ab" onClick={()=>onEditVirman(e.virman)} title={tr("Edit")} aria-label={tr("Edit")}><Ico n="edit"/></button>
              <button className="ab danger" onClick={()=>onDeleteVirman(e.virman)} title={tr("Delete")} aria-label={tr("Delete")}><Ico n="trash"/></button>
            </div>}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>)}
  </div>);
}

// ── Contact transfer (virman) ──
// Moves an amount from one contact's account to another's, without touching a bank account:
// {id, date, amount, currency, debitId/debitName (the contact debited), creditId/creditName (the contact credited),
//  reference, description, allocations:[{type:'received'|'invoice', id, number, amount}]}.
// Example: the bank paid the owner, who paid a supplier's invoice with it → debit the supplier, credit the owner, and tick
// the supplier's invoice. It can settle received invoices of the debited contact and sales invoices of the credited one;
// those count as paid like bank payments do.
function OpsVirmanForm({virman:init,contacts,sales,bills,allocSources,onSave,onCancel,onDelete,dirtyRef}){
  const[v,setV]=useState(()=>({...init,allocations:init.allocations||[]}));
  const[amountTouched,setAmountTouched]=useState(!!init.id||!!init.amount);
  const _initStr=useRef(JSON.stringify(v));
  const _isDirty=()=>JSON.stringify(v)!==_initStr.current;
  const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
  if(dirtyRef)dirtyRef.current=_isDirty;
  const s=(k,val)=>setV(d=>({...d,[k]:val}));
  const cur=v.currency||'GBP';
  const sorted=[...contacts].sort((a,b)=>obContactName(a).localeCompare(obContactName(b),'tr'));
  const debit=contacts.find(c=>c.id===v.debitId),credit=contacts.find(c=>c.id===v.creditId);
  // Changing a contact or the currency clears the ticked invoices
  const setParty=(k,id)=>setV(d=>({...d,[k]:id,allocations:d.allocations.filter(a=>k==='debitId'?a.type!=='received':a.type!=='invoice')}));
  const setCurrency=c=>setV(d=>({...d,currency:c,allocations:[]}));
  const allocs=v.allocations||[];
  const others=obAllocatedByDoc(allocSources||[],init.id);
  const openOf=(type,list,party)=>!party?[]:list.filter(d=>{
      if(allocs.some(a=>a.type===type&&a.id===d.id))return true;
      if(d.status==='cancelled'||(type==='invoice'&&d.status==='draft')||(d.currency||'GBP')!==cur)return false;
      return type==='received'?d.supplierId===party.id||obNorm(d.supplierCompany)===obNorm(obContactName(party)):obNorm(d.client&&(d.client.company||d.client.contact))===obNorm(obContactName(party));
    }).map(d=>{const total=obDocTotal(d);return{type,d,total,remaining:obR2(total-(others[obDocKey(type,d.id)]||0)),mine:allocs.find(a=>a.type===type&&a.id===d.id)};})
    .filter(o=>o.mine||o.remaining>0.005);
  const openDocs=[...openOf('received',bills,debit),...openOf('invoice',sales,credit)].sort((a,b)=>(a.d.date||'')<(b.d.date||'')?-1:1);
  const allocTotal=obR2(allocs.reduce((t,a)=>t+(+a.amount||0),0));
  const applyAllocs=fn=>setV(d=>{const allocations=fn(d.allocations||[]);const n={...d,allocations};if(!amountTouched)n.amount=allocations.length?String(obR2(allocations.reduce((t,a)=>t+(+a.amount||0),0))):'';return n;});
  const toggleDoc=o=>applyAllocs(list=>{
    if(list.some(a=>a.type===o.type&&a.id===o.d.id))return list.filter(a=>!(a.type===o.type&&a.id===o.d.id));
    const left=amountTouched?obR2((+v.amount||0)-list.reduce((t,a)=>t+(+a.amount||0),0)):o.remaining;
    return[...list,{type:o.type,id:o.d.id,number:o.d.number,amount:String(obR2(Math.min(o.remaining,left>0.005?left:o.remaining)))}];
  });
  const setAllocAmt=(o,val)=>applyAllocs(list=>list.map(a=>a.type===o.type&&a.id===o.d.id?{...a,amount:val}:a));
  const trySave=()=>{
    if(!v.date){uiAlert(tr('Enter a valid date.'));return;}
    if(!(+v.amount>0)){uiAlert(tr('Enter an amount.'));return;}
    if(!debit||!credit){uiAlert(tr('Select both contacts.'));return;}
    if(debit.id===credit.id){uiAlert(tr('Choose two different contacts.'));return;}
    for(const o of openDocs){if(o.mine&&(!(+o.mine.amount>0)||+o.mine.amount>o.remaining+0.005)){uiAlert(tr("Amount for {0} must be between 0 and its outstanding {1}.", o.d.number, obCurFmt(cur,o.remaining)));return;}}
    if(allocTotal>+v.amount+0.005){uiAlert(tr("The invoices total {0}, more than the transfer of {1}.", obCurFmt(cur,allocTotal), obCurFmt(cur,+v.amount)));return;}
    onSave({...v,id:v.id||uid(),amount:obR2(+v.amount),currency:cur,debitName:obContactName(debit),creditName:obContactName(credit),
      description:toSentenceCase(v.description||''),reference:(v.reference||'').trim(),allocations:allocs.map(a=>({...a,amount:obR2(+a.amount)}))});
  };
  const contactSelect=(k,val)=>(<select value={val||''} onChange={e=>setParty(k,e.target.value)} className="fi">
    <option value="">{tr('— Select contact —')}</option>
    {sorted.map(c=><option key={c.id} value={c.id}>{obContactName(c)} · {obTypeLabel(c)}</option>)}
  </select>);

  return(<div className="content"><div className="fw">
    <FormHeader parent={'customers'} onBack={_handleCancel} title={<>{init.id?tr('Edit Contact Transfer'):tr('New Contact Transfer')}</>}>
      {init.id&&onDelete&&<Btn v="bgh bsm" onClick={()=>onDelete(init)}><Ico n="trash"/>{tr('Delete')}</Btn>}
      <Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="fc"><div className="fct">{tr("Details")}</div>
      <div className="fg g4">
        <Fld label={tr("Date")}><input type="date" value={v.date||''} onChange={e=>s('date',e.target.value)} className="fi"/></Fld>
        <Fld label={tr("Amount")}><input type="number" value={v.amount||''} onChange={e=>{setAmountTouched(true);s('amount',e.target.value);}} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
        <Fld label={tr("Currency")}><select value={cur} onChange={e=>setCurrency(e.target.value)} className="fi">{Object.keys(CURR).map(k=><option key={k} value={k}>{k} ({CURR[k]})</option>)}</select></Fld>
        <Fld label={tr("Reference")}><input value={v.reference||''} onChange={e=>s('reference',e.target.value)} className="fi" placeholder={tr("Ref No")}/></Fld>
      </div>
      <div className="fg g2" style={{marginTop:12}}>
        <Fld label={tr("Debit (contact debited) *")}>{contactSelect('debitId',v.debitId)}<span className="fx-hint">{tr("Who is treated as paid, e.g. the supplier whose invoice was paid")}</span></Fld>
        <Fld label={tr("Credit (contact credited) *")}>{contactSelect('creditId',v.creditId)}<span className="fx-hint">{tr("Who the money went through, e.g. the partner who made the payment")}</span></Fld>
      </div>
      {debit&&credit&&+v.amount>0&&<div className="fx-calc">{tr("{0} is debited and {1} is credited with {2}.", obContactName(debit), obContactName(credit), obCurFmt(cur,+v.amount))}</div>}
      {(debit||credit)&&<div className="tx-alloc">
        <div className="tx-alloc-t">{tr('Invoices settled by this transfer')} <span>{tr("(optional · {0})", cur)}</span></div>
        {openDocs.length===0?<div className="fx-hint">{tr("No open invoices in {0}: received invoices of the debited contact and sales invoices of the credited contact are listed here.", cur)}</div>:(
        <table className="tx-alloc-tbl">
          <thead><tr><th/><th>{tr("Document")}</th><th>{tr("Type")}</th><th>{tr("Date")}</th><th className="tar">{tr("Total")}</th><th className="tar">{tr("Outstanding")}</th><th className="tar">{tr("This transfer")}</th></tr></thead>
          <tbody>{openDocs.map(o=>(
            <tr key={o.type+o.d.id} className={o.mine?'on':''}>
              <td><input type="checkbox" checked={!!o.mine} onChange={()=>toggleDoc(o)} aria-label={tr('Settle ')+o.d.number}/></td>
              <td style={{fontWeight:600}}>{o.d.number||'—'}</td>
              <td style={{color:'var(--g500)'}}>{o.type==='received'?tr('Received Invoice'):tr('Sales Invoice')}</td>
              <td style={{color:'var(--g500)'}}>{fmtD(o.d.date)||'—'}</td>
              <td className="tar">{obCurFmt(cur,o.total)}</td>
              <td className="tar">{obCurFmt(cur,o.remaining)}</td>
              <td className="tar">{o.mine?<input type="number" value={o.mine.amount} onChange={e=>setAllocAmt(o,e.target.value)} className="fi tx-alloc-in" min="0" step=".01"/>:<span style={{color:'var(--g300)'}}>—</span>}</td>
            </tr>))}</tbody>
        </table>)}
        {allocs.length>0&&<div className={`tx-alloc-sum${allocTotal>(+v.amount||0)+0.005?' over':''}`}>{tr("Allocated")} <strong>{obCurFmt(cur,allocTotal)}</strong> {tr("of")} {obCurFmt(cur,+v.amount||0)}</div>}
      </div>}
      <div className="fg g1" style={{marginTop:12}}>
        <Fld label={tr("Description")}><input value={v.description||''} onChange={e=>s('description',e.target.value)} className="fi" placeholder={tr("What was this for?")}/></Fld>
      </div>
    </div>
    <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn></div>
  </div></div>);
}
