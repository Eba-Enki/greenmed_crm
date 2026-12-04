
// ==========================
// OFFICIAL MODULE
// ==========================
function AppOfficial({session,onPortalSwitch,onLogout,onSessionUpdate,onOpenProfile}){
  const ns='off_';
  const[view,setView]=useState('home');
  const[prev,setPrev]=useState('home');
  const[inv,setInv]=useState([]);const[quo,setQuo]=useState([]);
  const[pos,setPos]=useState([]);const[rec,setRec]=useState([]);
  const[jrn,setJrn]=useState([]); // credit / debit vouchers
  const[projects,setProjects]=useState([]);
  const[customers,setCustomers]=useState([]);
  const[expCats,setExpCats]=useState([]);
  const[incomeCats,setIncomeCats]=useState([]);
  const[cnt,setCnt]=useState({i:0,q:0,p:0,r:0});
  const[co,setCo]=useState(DEF_CO);
  const[cur,setCur]=useState(null);
  const[toast,showToast]=useToast();
  const[bankTx,setBankTx]=useState([]);
  const[selectedBankId,setSelectedBankId]=useState(null);
  const[selectedContactId,setSelectedContactId]=useState(null);
  const[editingBank,setEditingBank]=useState(null);
  const[categoryBrowse,setCategoryBrowse]=useState(null);
  const[editingCategory,setEditingCategory]=useState(null);
  // Set by whichever form is currently mounted (see each form's "dirtyCheckRef.current=..." line);
  // reset to null right before render so a non-form view never carries a stale checker over.
  const dirtyCheckRef=useRef(null);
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
    const a=LS.get(ns+'i'),b=LS.get(ns+'q'),c=LS.get(ns+'p'),d=LS.get(ns+'r'),
          e=LS.get(ns+'pr'),f=LS.get(ns+'cnt'),g=LS.get(ns+'co'),
          k=LS.get(ns+'expcat'),l=LS.get(ns+'cust'),
          m=LS.get(ns+'banktx'),n=LS.get(ns+'incomecat'),j=LS.get(ns+'jrn');
    setJrn(j||[]);
    if(a)setInv(a);else setInv([]);
    if(b)setQuo(b);else setQuo([]);
    if(c)setPos(c);else setPos([]);
    if(d)setRec(d);else setRec([]);
    if(e)setProjects(e);else setProjects([]);
    if(f)setCnt(f);else setCnt({i:0,q:0,p:0,r:0});
    const logo=getLogo();
    if(g){
      const merged={...DEF_CO,...g,logo:logo||''};
      if((!merged.banks||merged.banks.length===0)&&(merged.accountName||merged.accountNumber||merged.iban||merged.bic)){
        merged.banks=[{id:uid(),accountName:merged.accountName||'',accountNumber:merged.accountNumber||'',iban:merged.iban||'',bic:merged.bic||'',currency:'GBP',openingBalance:0,isDefault:true}];
      }
      setCo(merged);
    }else setCo({...DEF_CO,logo:logo||''});
    if(k)setExpCats(k);else setExpCats(EXP_CATS_DEF.map(n=>({id:uid(),name:n})));
    if(l){const migrated=l.map(c=>{if('name'in c&&!('contact'in c)){const{name,...rest}=c;return{...rest,contact:name};}return c;});setCustomers(migrated);if(migrated.some((c,i)=>c!==l[i]))LS.set(ns+'cust',migrated);}else setCustomers([]);
    if(m)setBankTx(m);else setBankTx([]);
    if(n)setIncomeCats(n);else setIncomeCats(INCOME_CATS_DEF.map(nm=>({id:uid(),name:nm})));
    setView('home');setCur(null);
  },[]);

  // Records in another currency without a GBP rate (saved before rates existed, or while HMRC could not be reached)
  // get the HMRC rate of their month; a rate already there, typed in or not, is never touched. Runs on every load,
  // so a month HMRC could not give this time is filled the next time. Works on the stored copy, read again after
  // the rates arrive, so nothing typed in the meantime is lost.
  useEffect(()=>{
    let live=true;
    const missing=r=>!(+r>0);
    const scan=()=>{
      const banks=((LS.get(ns+'co')||{}).banks)||[];
      const cur=id=>accCurOf(id,banks);
      const docs=[...(LS.get(ns+'i')||[]),...(LS.get(ns+'r')||[]),...(LS.get(ns+'jrn')||[])].filter(d=>(d.currency||HOME_CUR)!==HOME_CUR&&missing(d.gbpRate)&&d.date).map(d=>[d.date,d.currency]);
      const txs=(LS.get(ns+'banktx')||[]).flatMap(t=>{
        if(t.fx)return t.fx.fromCurrency!==HOME_CUR&&t.fx.toCurrency!==HOME_CUR&&missing(t.fx.gbpRate)&&t.date?[[t.date,t.fx.fromCurrency]]:[];
        return cur(t.accountId)!==HOME_CUR&&missing(t.gbpRate)&&t.date?[[t.date,cur(t.accountId)]]:[];
      });
      const opening=banks.filter(b=>(b.currency||HOME_CUR)!==HOME_CUR&&+b.openingBalance&&missing(b.openingGbpRate)&&openingDate(b)).map(b=>[openingDate(b),b.currency]);
      return[...docs,...txs,...opening];
    };
    // An opening balance without its own date counts from the account's first transaction
    const openingDate=b=>b.openingBalanceDate||(LS.get(ns+'banktx')||[]).filter(t=>t.accountId===b.id&&t.date).map(t=>t.date).sort()[0]||'';
    const months=[...new Set(scan().map(([d])=>monthOf(d)))];
    if(!months.length)return;
    Promise.allSettled(months.map(m=>hmrcMonth(m).then(r=>[m,r.rates||{}]))).then(res=>{
      if(!live)return;
      const book=Object.fromEntries(res.filter(x=>x.status==='fulfilled').map(x=>x.value));
      const rate=(date,c)=>{const x=(book[monthOf(date)]||{})[c];return x>0?x:null;};
      let n=0;
      const fillDoc=d=>{if((d.currency||HOME_CUR)===HOME_CUR||!missing(d.gbpRate))return d;const x=rate(d.date,d.currency);if(!x)return d;n++;return{...d,gbpRate:x,gbpRateSrc:'hmrc'};};
      const i0=LS.get(ns+'i')||[],r0=LS.get(ns+'r')||[];
      const i1=i0.map(fillDoc),r1=r0.map(fillDoc);
      if(i1.some((d,k)=>d!==i0[k]))si(i1);
      if(r1.some((d,k)=>d!==r0[k]))sr(r1);
      const j0=LS.get(ns+'jrn')||[],j1=j0.map(fillDoc);
      if(j1.some((d,k)=>d!==j0[k]))sj(j1);
      const co0=LS.get(ns+'co')||{};
      const banks0=co0.banks||[];
      const t0=LS.get(ns+'banktx')||[];
      const t1=t0.map(t=>{
        if(t.fx){
          // An exchange between two non-GBP accounts takes the HMRC rate of its source currency; one with a GBP side
          // needs no rate of its own. Either way its legs get their rates from the exchange (fxLegGbp).
          let fx=t.fx;
          if(fx.fromCurrency!==HOME_CUR&&fx.toCurrency!==HOME_CUR&&missing(fx.gbpRate)){const x=rate(t.date,fx.fromCurrency);if(!x)return t;fx={...fx,gbpRate:x,gbpRateSrc:'hmrc'};}
          const g=fxLegGbp(fx,t.fxLeg);
          if(fx===t.fx&&(!g.gbpRate||!missing(t.gbpRate)))return t;
          n++;return{...t,fx,...g};
        }
        const c=accCurOf(t.accountId,banks0);
        if(c===HOME_CUR||!missing(t.gbpRate))return t;
        const x=rate(t.date,c);if(!x)return t;
        n++;return{...t,gbpRate:x,gbpRateSrc:'hmrc'};
      });
      // The legs of one exchange share its fx object, so a rate given to one leg is passed on to the others
      const fxOf={};t1.forEach(t=>{if(t.fx&&t.fx.gbpRate)fxOf[t.fx.id]=t.fx;});
      const t2=t1.map(t=>{if(!t.fx||t.fx.gbpRate||!fxOf[t.fx.id])return t;const fx=fxOf[t.fx.id];return{...t,fx,...fxLegGbp(fx,t.fxLeg)};});
      if(t2.some((t,k)=>t!==t0[k]))sBankTx(t2);
      const banks1=banks0.map(b=>{
        if((b.currency||HOME_CUR)===HOME_CUR||!+b.openingBalance||!missing(b.openingGbpRate))return b;
        const x=rate(openingDate(b),b.currency);if(!x)return b;
        n++;return{...b,openingGbpRate:x,openingGbpRateSrc:'hmrc'};
      });
      if(banks1.some((b,k)=>b!==banks0[k])){LS.set(ns+'co',{...co0,banks:banks1});setCo(c=>({...c,banks:banks1}));}
      if(n)showToast(tr('GBP rates filled from HMRC for {0} records',n));
    });
    return()=>{live=false;};
  },[]);

  const[navSeq,setNavSeq]=useState(0);
  const go=(v,from)=>{setPrev(from||view);setView(v);setNavSeq(n=>n+1);};
  const si=d=>{setInv(d);LS.set(ns+'i',d)};const sq=d=>{setQuo(d);LS.set(ns+'q',d)};
  const sp=d=>{setPos(d);LS.set(ns+'p',d)};const sr=d=>{setRec(d);LS.set(ns+'r',d)};
  const sj=d=>{setJrn(d);LS.set(ns+'jrn',d)};
  const spr=d=>{setProjects(d);LS.set(ns+'pr',d)};
  const sc=d=>{setCnt(d);LS.set(ns+'cnt',d)};
  const sExpCats=d=>{setExpCats(d);LS.set(ns+'expcat',d)};
  const sIncomeCats=d=>{setIncomeCats(d);LS.set(ns+'incomecat',d)};
  const saveCategory=(cat)=>{
    const{direction,...rest}=cat;
    const list=direction==='in'?incomeCats:expCats;
    const setter=direction==='in'?sIncomeCats:sExpCats;
    const idx=list.findIndex(c=>c.id===rest.id);
    const old=idx>=0?list[idx]:null;
    setter(idx>=0?list.map((c,i)=>i===idx?rest:c):[...list,{...rest,id:rest.id||uid()}]);
    if(old&&old.name&&rest.name&&old.name!==rest.name)renameCategory(direction,old.name,rest.name);
  };
  // Bank rows, expense invoice lines and voucher lines name their category, so a rename carries over to them
  const renameCategory=(direction,from,to)=>{
    const out=direction!=='in';
    const tx1=bankTx.map(t=>{
      let n=t;
      if(t.category===from&&(t.type==='out')===out)n={...n,category:to};
      if(out&&t.xpay&&t.xpay.feeCategory===from)n={...n,xpay:{...t.xpay,feeCategory:to}};
      if(out&&t.fx&&t.fx.feeCategory===from)n={...n,fx:{...t.fx,feeCategory:to}};
      return n;
    });
    if(tx1.some((t,i)=>t!==bankTx[i]))sBankTx(tx1);
    if(!out)return;
    const r1=rec.map(d=>(d.items||[]).some(i=>i.category===from)?{...d,items:d.items.map(i=>i.category===from?{...i,category:to}:i)}:d);
    if(r1.some((d,i)=>d!==rec[i]))sr(r1);
    const j1=jrn.map(j=>(j.lines||[]).some(l=>l.category===from)?{...j,lines:j.lines.map(l=>l.category===from?{...l,category:to}:l)}:j);
    if(j1.some((d,i)=>d!==jrn[i]))sj(j1);
  };
  const deleteCategory=async(direction,id,hasChildren)=>{
    if(hasChildren&&!(await askGlobalConfirm(tr('Delete this category and its sub-categories?'),{confirmLabel:tr('Delete')})))return;
    const list=direction==='in'?incomeCats:expCats;
    const setter=direction==='in'?sIncomeCats:sExpCats;
    setter(list.filter(c=>c.id!==id&&c.parentId!==id));
  };
  const sCust=d=>{setCustomers(d);LS.set(ns+'cust',d)};
  const sBankTx=d=>{setBankTx(d);LS.set(ns+'banktx',d)};

  const saveBank=(bank)=>{
    const banks=co.banks||[];
    const idx=banks.findIndex(b=>b.id===bank.id);
    let next=idx>=0?banks.map((b,i)=>i===idx?bank:b):[...banks,bank];
    if(bank.isDefault)next=next.map(b=>({...b,isDefault:b.id===bank.id}));
    const newCo={...co,banks:next};
    setCo(newCo);LS.set(ns+'co',newCo);
  };
  const deleteBank=async(id)=>{
    // A currency exchange goes as a whole, so the other account is not left with half of it; the payments
    // that go with the account give their documents back their unpaid amount
    const fxIds=new Set(bankTx.filter(t=>t.fx&&(t.accountId===id||t.fx.fromAccountId===id||t.fx.toAccountId===id)).map(t=>t.fx.id));
    const gone=t=>t.accountId===id||(t.fx&&fxIds.has(t.fx.id));
    const removed=bankTx.filter(gone);
    const refs=removed.flatMap(txAllocs).filter(a=>a.type==='invoice'||a.type==='received');
    const paidDocs=new Set(refs.map(a=>docKey(a.type,a.id))).size;
    const otherFx=new Set(removed.filter(t=>t.fx&&t.accountId!==id).map(t=>t.fx.id)).size;
    const msg=[tr('Delete this bank account? Its transactions will also be deleted.'),
      paidDocs&&tr('{0} invoice(s) paid through this account will show as unpaid again.',paidDocs),
      otherFx&&tr('{0} currency exchange(s) with other accounts will also be removed from those accounts.',otherFx)].filter(Boolean).join('\n\n');
    if(!(await askGlobalConfirm(msg,{confirmLabel:tr('Delete')})))return;
    const newCo={...co,banks:(co.banks||[]).filter(b=>b.id!==id)};
    setCo(newCo);LS.set(ns+'co',newCo);
    const next=bankTx.filter(t=>!gone(t));
    sBankTx(next);
    syncDocStatuses(next,refs);
    showToast(tr('Deleted'));
  };
  const setDefaultBank=(id)=>{
    const newCo={...co,banks:(co.banks||[]).map(b=>({...b,isDefault:b.id===id}))};
    setCo(newCo);LS.set(ns+'co',newCo);
  };
  const accountBalance=(bank)=>+(bank.openingBalance||0)+bankTx.filter(t=>t.accountId===bank.id).reduce((s,t)=>s+(t.type==='in'?+t.amount:-t.amount),0);

  // Paid / Partially Paid follow the payments allocated to a document. Only documents touched by the
  // change are updated, so statuses set by hand on other documents (e.g. old records) are left alone.
  const syncDocStatuses=(nextTx,refs)=>{
    if(!refs.length)return;
    const alloc=allocatedByDoc(nextTx);
    const keys=new Set(refs.map(r=>docKey(r.type,r.id)));
    const upd=(list,type,unpaid)=>list.map(d=>{
      if(!keys.has(docKey(type,d.id)))return d;
      const paid=alloc[docKey(type,d.id)]||0;
      const status=paid>0.005&&paid>=docTotal(d)-0.005?'paid':paid>0.005?'partial':(d.status==='paid'||d.status==='partial'?unpaid:d.status);
      return status===d.status?d:{...d,status};
    });
    if(refs.some(r=>r.type==='invoice'))si(upd(inv,'invoice','sent'));
    if(refs.some(r=>r.type==='received'))sr(upd(rec,'received','pending'));
  };
  // A cross-currency payment (tx.xpay) is one figure on the statement (xpay.total). The bank fee is split
  // into its own expense row (xpayLeg 'fee'), the payment row (xpayLeg 'pay') carries the rest; together
  // they still net to the statement figure. Out: £1,287.09 = £1,265.50 payment + £21.59 fee.
  const handleSaveBankTx=(txIn)=>{
    const fresh=!txIn.id;
    const{xpayLeg,...base}=txIn;
    const saved=fresh?{...base,id:uid()}:base;
    const prevTx=fresh?null:bankTx.find(t=>t.id===saved.id);
    const prevFee=prevTx&&prevTx.xpay?bankTx.find(t=>t.xpayLeg==='fee'&&t.xpay&&t.xpay.id===prevTx.xpay.id):null;
    const legs=[saved];
    if(saved.xpay){
      const x=saved.xpay;
      const accC=((co.banks||[]).find(b=>b.id===saved.accountId)||{}).currency||'GBP';
      saved.amount=r2(saved.type==='out'?x.total-x.fee:x.total+x.fee);saved.xpayLeg='pay';
      if(x.fee)legs.push({id:(prevFee&&prevFee.id)||uid(),accountId:saved.accountId,date:saved.date,kind:'expense',type:'out',amount:x.fee,category:x.feeCategory,
        description:x.feeKind==='fx'?`Exchange difference${saved.contactName?' · '+saved.contactName:''}`:x.currency===accC?`Transfer fee${saved.contactName?' · '+saved.contactName:''}`:`Payment fee · ${saved.type==='out'?accC+' → '+x.currency:x.currency+' → '+accC}${saved.contactName?' · '+saved.contactName:''}`,reference:saved.reference||'',contactId:'',contactName:'',linkedDoc:null,allocations:[],xpay:x,xpayLeg:'fee',
        // the fee is in the account's currency, so it takes the payment's GBP rate
        ...(saved.gbpRate?{gbpRate:saved.gbpRate,gbpRateSrc:saved.gbpRateSrc}:{})});
    }else delete saved.xpay;
    const drop=new Set([saved.id,prevFee&&prevFee.id].filter(Boolean));
    const next=[...bankTx.filter(t=>!drop.has(t.id)),...legs];
    sBankTx(next);
    syncDocStatuses(next,[...(prevTx?txAllocs(prevTx):[]),...txAllocs(saved)]);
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
      sBankTx(next);syncDocStatuses(next,pay?txAllocs(pay):[]);showToast(tr('Deleted'));
      return;
    }
    if(!(await askGlobalConfirm(tr('Delete this transaction?'),{confirmLabel:tr('Delete')})))return;
    const next=bankTx.filter(x=>x.id!==t.id);
    sBankTx(next);
    syncDocStatuses(next,txAllocs(t));
    showToast(tr('Deleted'));
  };

  // Currency exchange (e.g. USD → EUR) is stored as linked transactions sharing fx.id (fxLeg marks the role):
  //  out: money out of the source account (sold)
  //  in:  gross amount into the target account (received + fee)
  //  fee: the fee out of the target account, as an expense in its category (e.g. Bank Fee)
  // The statement shows the net figure (EUR 75.00 × 0.834676 − £0.38 fee = £62.22); in − fee nets to it,
  // so balances still match. The conversion itself is neither income nor expense, so out/in carry no category.
  const handleSaveFx=f=>{
    const from=(co.banks||[]).find(b=>b.id===f.fromAccountId);
    const to=(co.banks||[]).find(b=>b.id===f.toAccountId);
    const fee=Math.round(+(f.fee||0)*100)/100;
    const fx={id:f.id||uid(),fromAccountId:f.fromAccountId,toAccountId:f.toAccountId,
      fromCurrency:(from&&from.currency)||'GBP',toCurrency:(to&&to.currency)||'GBP',
      sold:+f.sold,rate:+f.rate,fee,feeCategory:fee?f.feeCategory:'',received:+f.received,note:(f.description||'').trim()};
    // Between two non-GBP accounts the exchange keeps its own GBP rate (HMRC or typed in); see fxLegGbp
    if(fx.fromCurrency!==HOME_CUR&&fx.toCurrency!==HOME_CUR)Object.assign(fx,gbpFields(fx.fromCurrency,f.gbpRate,f.gbpRateSrc));
    dropUndef(fx);
    const prevLegs=bankTx.filter(t=>t.fx&&t.fx.id===fx.id);
    const legId=leg=>((prevLegs.find(t=>t.fxLeg===leg)||{}).id)||uid();
    const common={date:f.date,reference:(f.reference||'').trim(),linkedDoc:null,fx};
    const legs=[
      {...common,id:legId('out'),fxLeg:'out',accountId:fx.fromAccountId,type:'out',amount:fx.sold,description:fx.note,category:'',...fxLegGbp(fx,'out')},
      {...common,id:legId('in'),fxLeg:'in',accountId:fx.toAccountId,type:'in',amount:Math.round((fx.received+fee)*100)/100,description:fx.note,category:'',...fxLegGbp(fx,'in')},
    ];
    if(fee)legs.push({...common,id:legId('fee'),fxLeg:'fee',accountId:fx.toAccountId,type:'out',amount:fee,
      description:`Exchange fee · ${fx.fromCurrency} → ${fx.toCurrency}`,category:fx.feeCategory,...fxLegGbp(fx,'fee')});
    sBankTx([...bankTx.filter(t=>!(t.fx&&t.fx.id===fx.id)),...legs]);
    showToast(tr('Exchange saved'));
    go(prev);
  };
  // Rows of linked groups open the form of the whole group
  const editTx=t=>{
    if(t.fx){setCur(fxFormState(t));go('off_fx_form');return;}
    if(t.xpayLeg==='fee'){const pay=bankTx.find(x=>x.xpay&&x.xpay.id===t.xpay.id&&x.xpayLeg==='pay');if(pay){setCur(pay);go('off_banktx_form');}return;}
    setCur(t);go('off_banktx_form');
  };
  const fxFormState=t=>({id:t.fx.id,date:t.date,fromAccountId:t.fx.fromAccountId,toAccountId:t.fx.toAccountId,
    sold:String(t.fx.sold),rate:String(t.fx.rate),fee:t.fx.fee?String(t.fx.fee):'',feeCategory:t.fx.feeCategory||'',received:String(t.fx.received),
    reference:t.reference||'',description:t.fx.note!=null?t.fx.note:(t.description||''),gbpRate:t.fx.gbpRate,gbpRateSrc:t.fx.gbpRateSrc});

  // Automatic numbering can be switched off in Settings (e.g. to enter old documents with their
  // original numbers); then numbers are typed by hand and the counters stay where they are.
  const autoNumber=co.autoNumber!==false;
  const docsOfType=type=>type==='invoice'?inv:type==='po'?pos:type==='quote'?quo:type==='jrn'?jrn:rec;
  const cntKey=type=>type==='invoice'?'i':type==='po'?'p':type==='jrn'?'j':'q';
  const fmtN=(type,n)=>{
    const pfx=type==='invoice'?(co.invPfx||'INV'):type==='po'?(co.poPfx||'PO'):type==='jrn'?(co.jrnPfx||'JRN'):(co.quoPfx||'QUO');
    const start=parseInt(type==='invoice'?(co.invStart||1):type==='po'?(co.poStart||1):type==='jrn'?(co.jrnStart||1):(co.quoStart||1),10);
    return `${pfx}-${String(start+n).padStart(6,'0')}`;
  };
  // Next counter position whose number isn't already taken (a hand-typed old number may match)
  const nextSeq=type=>{
    const used=new Set(docsOfType(type).map(d=>(d.number||'').trim().toLowerCase()));
    let n=cnt[cntKey(type)]||0;
    while(used.has(fmtN(type,n).toLowerCase()))n++;
    return n;
  };
  const genN=type=>fmtN(type,nextSeq(type));

  const mkDoc=(type)=>({id:null,type,number:autoNumber?genN(type):'',date:td(),dueDate:type==='invoice'?td():addD(30),terms:type==='invoice'?'Due on Receipt':'Valid for 30 days',currency:'GBP',status:'draft',project:'',client:{name:'',address:'',email:'',ref:''},items:[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}],notes:'Thanks for your business.'});
  // An expense invoice is a received invoice with expense:true; each of its lines names an expense category
  const mkRec=expense=>({id:null,type:'received',...(expense?{expense:true}:{}),number:'',supplier:'',supplierAddress:'',email:'',ref:'',date:td(),dueDate:addD(30),terms:'Due on Receipt',currency:'GBP',status:'pending',project:'',items:[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:'',...(expense?{category:''}:{})}],notes:''});
  const mkJrn=kind=>({id:null,kind,number:autoNumber?genN('jrn'):'',date:td(),contactId:'',contactName:'',currency:'GBP',lines:[{id:uid(),category:'',desc:'',amount:''}],notes:''});
  const handleSave=async docIn=>{
    let doc={...docIn,number:(docIn.number||'').trim()};
    // Invoices and received invoices in another currency keep their GBP rate; pounds and other documents carry none
    const ledgerDoc=doc.type==='invoice'||doc.type==='received';
    doc=dropUndef({...doc,...gbpFields(ledgerDoc?doc.currency:HOME_CUR,doc.gbpRate,doc.gbpRateSrc)});
    if(doc.type!=='received'){
      if(!doc.number){uiAlert(tr('Enter a document number.'));return;}
      const dup=docsOfType(doc.type).find(d=>d.id!==doc.id&&(d.number||'').trim().toLowerCase()===doc.number.toLowerCase());
      if(dup){uiAlert(tr("Number \"{0}\" is already used by another {1}. Enter a different number.", doc.number, doc.type==='po'?tr('purchase order'):doc.type));return;}
    }else if(doc.number&&isDupSupplierInvoice(rec,doc,doc.supplier)){
      // Two suppliers can use the same number; the same supplier's number twice is almost always a double entry
      if(!(await askGlobalConfirm(tr('{0} already has an invoice numbered {1}. Save anyway?',doc.supplier,doc.number),{confirmLabel:tr('Save Anyway')})))return;
    }
    // Paid / partially paid follow the payments when the total changes; a status set by hand on a document without
    // payments is left as it is
    if(doc.type==='invoice'||doc.type==='received'){
      const paid=doc.id?(allocatedByDoc(bankTx)[docKey(doc.type,doc.id)]||0):0;
      if(paid>0.005)doc={...doc,status:paid>=docTotal(doc)-0.005?'paid':'partial'};
    }
    const fresh=!doc.id;const saved=fresh?{...doc,id:uid()}:doc;
    if(doc.type==='invoice')si(fresh?[...inv,saved]:inv.map(d=>d.id===saved.id?saved:d));
    else if(doc.type==='quote')sq(fresh?[...quo,saved]:quo.map(d=>d.id===saved.id?saved:d));
    else if(doc.type==='po')sp(fresh?[...pos,saved]:pos.map(d=>d.id===saved.id?saved:d));
    else sr(fresh?[...rec,saved]:rec.map(d=>d.id===saved.id?saved:d));
    // Hand-typed numbers (automatic numbering off) don't consume a counter position
    if(fresh&&autoNumber&&doc.type!=='received')sc({...cnt,[cntKey(doc.type)]:nextSeq(doc.type)+1});
    showToast(tr('Saved ✓'));
    go(doc.type==='invoice'?'off_invoices':doc.type==='po'?'off_pos':doc.type==='received'?(doc.expense?'off_expinv':'off_received'):'off_quotes');
  };
  const handleSaveJrn=j=>{
    const number=(j.number||'').trim();
    if(!number){uiAlert(tr('Enter a document number.'));return;}
    if(jrn.some(x=>x.id!==j.id&&(x.number||'').trim().toLowerCase()===number.toLowerCase())){uiAlert(tr("Number \"{0}\" is already used by another {1}. Enter a different number.",number,tr('voucher')));return;}
    const fresh=!j.id;
    const saved=dropUndef({...j,number,id:j.id||uid(),...gbpFields(j.currency,j.gbpRate,j.gbpRateSrc)});
    sj(fresh?[...jrn,saved]:jrn.map(x=>x.id===saved.id?saved:x));
    if(fresh&&autoNumber)sc({...cnt,j:nextSeq('jrn')+1});
    showToast(tr('Saved ✓'));
    go('off_jrn');
  };
  const handleDelJrn=async j=>{
    const paid=paidOn('jrn',[j.id])[j.id];
    const msg=tr("Delete {0}?",j.number)+(paid?'\n\n'+tr("{0} has been paid against it. The payment stays in the bank account and on the contact's statement, no longer tied to this voucher.",curFmt(j.currency||'GBP',paid)):'');
    if(!(await askGlobalConfirm(msg,{confirmLabel:tr('Delete')})))return false;
    deleteDocs('jrn',new Set([j.id]));
    showToast(tr('Deleted'));
    return true;
  };
  // Payments allocated to documents of one type, summed per document id
  const paidOn=(type,ids)=>{const m=allocatedByDoc(bankTx),out={};ids.forEach(id=>{const v=r2(m[docKey(type,id)]||0);if(v>0.005)out[id]=v;});return out;};
  const handleDel=async doc=>{
    const paid=(doc.type==='invoice'||doc.type==='received')?paidOn(doc.type,[doc.id])[doc.id]:0;
    const msg=tr("Delete {0}?", doc.number||doc.supplier)+(paid?'\n\n'+tr('{0} has been paid against it. The payment stays in the bank account and on the contact\'s statement, no longer tied to this invoice.',curFmt(doc.currency||'GBP',paid)):'');
    if(!(await askGlobalConfirm(msg,{confirmLabel:tr('Delete')})))return false;
    deleteDocs(doc.type,new Set([doc.id]));
    showToast(tr('Deleted'));
    return true;
  };
  // Removes documents of one type. Bank rows that paid them lose the link but keep the money; a row without a
  // contact is tied to the document's customer / supplier, so the payment still shows on their statement
  const deleteDocs=(type,ids)=>{
    const list=docsOfType(type);
    const gone=list.filter(d=>ids.has(d.id));
    if(type==='invoice')si(inv.filter(d=>!ids.has(d.id)));
    else if(type==='quote')sq(quo.filter(d=>!ids.has(d.id)));
    else if(type==='po')sp(pos.filter(d=>!ids.has(d.id)));
    else if(type==='jrn')sj(jrn.filter(d=>!ids.has(d.id)));
    else sr(rec.filter(d=>!ids.has(d.id)));
    if(type!=='invoice'&&type!=='received'&&type!=='jrn')return;
    const partyOf=id=>{const d=gone.find(x=>x.id===id);if(!d)return null;if(type==='jrn')return customers.find(c=>c.id===d.contactId)||null;const n=type==='invoice'?d.client&&d.client.name:d.supplier;return n?customers.find(c=>contactName(c)===n):null;};
    if(!bankTx.some(t=>txAllocs(t).some(x=>x.type===type&&ids.has(x.id))))return;
    sBankTx(bankTx.map(t=>{
      const al=txAllocs(t);const hit=al.filter(x=>x.type===type&&ids.has(x.id));if(!hit.length)return t;
      const next={...t,linkedDoc:null,allocations:al.filter(x=>!(x.type===type&&ids.has(x.id)))};
      if(!t.contactId){const c=hit.map(x=>partyOf(x.id)).find(Boolean);if(c)Object.assign(next,{contactId:c.id,contactName:contactName(c)});}
      return next;
    }));
  };
  const handleSavePrj=p=>{const fresh=!p.id;const saved=fresh?{...p,id:uid()}:p;spr(fresh?[...projects,saved]:projects.map(d=>d.id===saved.id?saved:d));showToast(tr('Saved ✓'));go('off_projects');};
  const handleSaveCust=c=>{const fresh=!c.id;const saved=fresh?{...c,id:uid()}:c;sCust(fresh?[...customers,saved]:customers.map(x=>x.id===saved.id?saved:x));
    // Documents name their customer / supplier rather than pointing at the contact, so a rename carries over to them
    const old=!fresh&&customers.find(x=>x.id===saved.id);
    const from=old&&contactName(old),to=contactName(saved);
    if(from&&to&&from!==to){
      const onClient=list=>list.some(d=>d.client&&d.client.name===from)?list.map(d=>d.client&&d.client.name===from?{...d,client:{...d.client,name:to}}:d):null;
      const onSupplier=list=>list.some(d=>d.supplier===from)?list.map(d=>d.supplier===from?{...d,supplier:to}:d):null;
      [[onClient(inv),si],[onClient(quo),sq],[onSupplier(pos),sp],[onSupplier(rec),sr]].forEach(([next,set])=>{if(next)set(next);});
      const projNext=projects.some(p=>p.client===from)?projects.map(p=>p.client===from?{...p,client:to}:p):null;
      if(projNext)spr(projNext);
      if(jrn.some(j=>j.contactId===saved.id&&j.contactName!==to))sj(jrn.map(j=>j.contactId===saved.id?{...j,contactName:to}:j));
      if(bankTx.some(t=>t.contactName===from&&(!t.contactId||t.contactId===saved.id)))
        sBankTx(bankTx.map(t=>t.contactName===from&&(!t.contactId||t.contactId===saved.id)?{...t,contactName:to}:t));
    }
    showToast(tr('Saved ✓'));go('off_customers');};

  // Simple generic form
  function SimpleDocForm({doc:init,onSave,onCancel,onPreview}){
    const[doc,setDoc]=useState(init);
    const[items,setItems]=useState(init.items||[{id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}]);
    const set=(p,v)=>setDoc(d=>{if(!p.includes('.'))return{...d,[p]:v};const[a,b]=p.split('.');return{...d,[a]:{...d[a],[b]:v}};});
    const isInv=doc.type==='invoice';const isPO=doc.type==='po';const isRec=doc.type==='received';
    const isExp=isRec&&!!doc.expense; // expense invoice: every line names an expense category
    const trms=isInv||isRec?ITRM:['Due on Receipt','Valid for 30 days','Valid for 14 days'];
    const sts=isInv?['draft','sent','partial','paid','overdue','cancelled']:isPO?['draft','sent','approved','received','cancelled']:isRec?['pending','partial','paid','overdue','cancelled']:['draft','sent','accepted','declined','cancelled'];
    const typeLabel=isInv?tr('Invoice'):isPO?tr('Purchase Order'):isExp?tr('Expense Invoice'):isRec?tr('Received Invoice'):tr('Quotation');
    const savedDoc={...doc,items};
    // A received invoice moves between Received Invoices and Expense Invoices; as an expense invoice its lines need a category
    const toggleExpense=()=>{setDoc(d=>{const n={...d};if(d.expense)delete n.expense;else n.expense=true;return n;});};
    const trySave=()=>{
      if(isExp){
        const open=items.filter(i=>Math.abs(lt(i))>0.005&&!i.category);
        if(open.length){uiAlert(tr('Pick an expense for every line ({0} without one).',open.length));return;}
      }
      onSave(savedDoc);
    };
    const _initStr=useRef(JSON.stringify({...init,items:init.items||[]}));
    const _isDirty=()=>JSON.stringify(savedDoc)!==_initStr.current;
    const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
    dirtyCheckRef.current=_isDirty;
    return(
      <div className="content"><div className="fw">
        <FormHeader parent={isExp?'off_expinv':({invoice:'off_invoices',quote:'off_quotes',po:'off_pos',received:'off_received'})[doc.type]} onBack={_handleCancel} title={<>{doc.id?tr("Edit {0}", typeLabel):tr("New {0}", typeLabel)}</>}>
          {isRec&&<Btn v="bgh bsm" onClick={toggleExpense} title={isExp?tr('Book it as a purchase (Cost of sales: Purchases)'):tr('Book its lines to expense categories')}><Ico n="convert"/>{isExp?tr("Move to Received Invoices"):tr("Move to Expense Invoices")}</Btn>}
          {onPreview&&<Btn v="bgh bsm" onClick={()=>onPreview(savedDoc)}><Ico n="eye"/>{tr("Preview")}</Btn>}
          <Btn v="bgh bsm" onClick={()=>savePDF(savedDoc,co,doc.type)}><Ico n="dl"/>{tr("PDF")}</Btn>
          <Btn v="bp bsm" onClick={trySave}>{tr("Save {0}", typeLabel)}</Btn>
        </FormHeader>
        <div className="fc"><div className="fct">{tr("Document Details")}</div>
          <div className="fg g3">
            <Fld label={tr("No")}><input value={doc.number||''} onChange={e=>set('number',e.target.value)} className="fi" readOnly={!isRec&&autoNumber} placeholder={!isRec&&!autoNumber?tr('Type the document number'):''} style={!isRec?{fontFamily:'monospace',fontWeight:700}:{}}/></Fld>
            <Fld label={tr("Date")}><input type="date" value={doc.date||''} onChange={e=>set('date',e.target.value)} className="fi"/></Fld>
            <Fld label={isInv?tr("Due Date"):isRec?tr("Due Date"):tr("Valid Until")}><input type="date" value={doc.dueDate||addD(30)} onChange={e=>set('dueDate',e.target.value)} className="fi"/></Fld>
          </div>
          <div className="fg g4" style={{marginTop:12}}>
            <Fld label={tr("Currency")}><select value={doc.currency||'GBP'} onChange={e=>set('currency',e.target.value)} className="fi">{Object.entries(CURR).map(([c,s])=><option key={c} value={c}>{c} ({s})</option>)}</select></Fld>
            <Fld label={tr("Terms")}><select value={doc.terms||''} onChange={e=>set('terms',e.target.value)} className="fi">{trms.map(t=><option key={t} value={t}>{t}</option>)}</select></Fld>
            <Fld label={tr("Status")}><select value={doc.status||'draft'} onChange={e=>set('status',e.target.value)} className="fi">{sts.map(s=><option key={s} value={s}>{(SM[s]&&SM[s].l)||s}</option>)}</select></Fld>
            <Fld label={tr("Project")}><select value={doc.project||''} onChange={e=>set('project',e.target.value)} className="fi"><option value="">{tr("— None —")}</option>{projects.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}</select></Fld>
          </div>
          {(isInv||isRec)&&(doc.currency||'GBP')!==HOME_CUR&&<div className="fg g2" style={{marginTop:12}}>
            <GbpRateField cur={doc.currency} date={doc.date} amount={dt(items)} rate={doc.gbpRate} src={doc.gbpRateSrc} onChange={(r,src)=>setDoc(d=>({...d,gbpRate:r,gbpRateSrc:src}))}/>
          </div>}
        </div>
        <div className="fc"><div className="fct">{isRec||isPO?tr('Vendor / Supplier'):tr('Bill To')}</div>
          {(()=>{const pickList=customers.filter(c=>{const t=c.type||'customer';return isRec?(t==='supplier'||t==='both'||t==='expense'):isPO?(t==='supplier'||t==='both'):(t==='customer'||t==='both');});return pickList.length>0&&<div style={{marginBottom:12}}>
            <select className="fi" style={{maxWidth:320}} onChange={e=>{const c=pickList.find(x=>x.id===e.target.value);if(c){if(isRec||isPO){set('supplier',c.company||c.name);set('supplierAddress',c.address||'');}else{set('client.name',c.company||c.name);set('client.email',c.email||'');set('client.address',c.address||'');}}}}>
              <option value="">{tr("— Quick fill from {0} —", isRec||isPO?tr('Suppliers'):tr('Customers'))}</option>
              {pickList.map(c=><option key={c.id} value={c.id}>{c.company?`${c.company} (${c.contact||''})`:c.contact||''}</option>)}
            </select>
          </div>;})()}
          {(isRec||isPO)?(<div className="fg g2">
            <Fld label={tr("Supplier Name")}><input value={doc.supplier||''} onChange={e=>set('supplier',e.target.value)} placeholder={tr("Supplier")} className="fi"/></Fld>
            <Fld label={tr("Email")}><input value={doc.email||''} onChange={e=>set('email',e.target.value)} placeholder="email@supplier.com" className="fi"/></Fld>
          </div>):(<div className="fg g2">
            <Fld label={tr("Customer Name")}><input value={(doc.client&&doc.client.name)||''} onChange={e=>set('client.name',e.target.value)} placeholder={tr("Customer")} className="fi"/></Fld>
            <Fld label={tr("Email")}><input value={(doc.client&&doc.client.email)||''} onChange={e=>set('client.email',e.target.value)} placeholder="email@customer.com" className="fi"/></Fld>
          </div>)}
          <div className="fg g2" style={{marginTop:12}}>
            <Fld label={tr("Address")}><textarea value={(isRec||isPO)?doc.supplierAddress||'':(doc.client&&doc.client.address)||''} onChange={e=>(isRec||isPO)?set('supplierAddress',e.target.value):set('client.address',e.target.value)} rows={2} className="fi" placeholder={tr("Address...")}/></Fld>
            <Fld label={tr("Reference")}><input value={(isRec||isPO)?doc.ref||'':(doc.client&&doc.client.ref)||''} onChange={e=>(isRec||isPO)?set('ref',e.target.value):set('client.ref',e.target.value)} placeholder={tr("Ref/PO No")} className="fi"/></Fld>
          </div>
        </div>
        <div className="fc"><div className="fct">{tr("Line Items")}</div>
          <ItemsEditor items={items} setItems={setItems} currency={doc.currency||'GBP'} expense={isExp?{groups:expGroups(expCats)}:undefined}/>
        </div>
        <div className="fc"><div className="fct">{tr("Notes")}</div>
          <Fld label={tr("Notes")}><textarea value={doc.notes||''} onChange={e=>set('notes',e.target.value)} rows={2} className="fi" placeholder={tr("Notes...")}/></Fld>
        </div>
        <div className="fact"><Btn v="bgh bsm" onClick={onCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={trySave}>{tr("Save {0}", typeLabel)}</Btn></div>
      </div></div>
    );
  }

  function OffListView({type,items,expense}){
    const[fs,setFs]=useState({s:'',q:'',dateFrom:'',dateTo:'',fy:''});
    const[quickView,setQuickView]=useState(null);
    const{sort,onSort}=useSort();
    const {pg,ps,setPg,setPs}=usePagination(JSON.stringify(fs)+JSON.stringify(sort));
    const isRec=type==='received';
    const hasFy=type==='invoice'||isRec; // documents that are booked to a financial year
    const lbl=type==='invoice'?tr('Invoice'):type==='po'?tr('Purchase Order'):isRec?(expense?tr('Expense Invoice'):tr('Received Invoice')):tr('Quotation');
    const sts=type==='invoice'?['draft','sent','partial','paid','overdue','cancelled']:type==='po'?['draft','sent','approved','received','cancelled']:isRec?['pending','partial','paid','overdue','cancelled']:['draft','sent','accepted','declined','cancelled'];
    const filtered=items.filter(d=>{
      const name=(isRec?d.supplier:(d&&d.client&&d.client.name))||'';
      if(fs.q&&![name,d.number||''].some(x=>x.toLowerCase().includes(fs.q.toLowerCase())))return false;
      if(fs.s&&d.status!==fs.s)return false;
      if(fs.dateFrom&&d.date<fs.dateFrom)return false;
      if(fs.dateTo&&d.date>fs.dateTo)return false;
      if(hasFy&&!inFy(d.date,fs.fy))return false;
      return true;
    });
    const partyName=d=>(isRec?d.supplier:(d&&d.client&&d.client.name))||'';
    const sorted=sortRows([...filtered].reverse(),sort,{date:d=>d.date,fy:d=>d.date,no:d=>d.number,party:partyName,project:d=>d.project,amount:d=>dt(d.items||[]),status:d=>d.status});
    const exportRows=list=>exportExcel([['Date',...(hasFy?['Financial Year']:[]),'Number',isRec?'Supplier':'Customer','Amount','Status'],...list.map(d=>[d.date,...(hasFy?[fyLabel(d.date)]:[]),d.number,partyName(d),fmt(dt(d.items||[])),d.status])],type);
    const bulk=useBulkSelect(sorted.map(d=>d.id));
    const picked=sorted.filter(d=>bulk.has(d.id));
    const[zipBusy,setZipBusy]=useState(false);
    const bulkPDF=async()=>{
      setZipBusy(true);
      const done=await downloadPDFZip(picked,co,type,undefined,type==='invoice'?'invoices':type==='po'?'purchase-orders':isRec?'received-invoices':'quotations',(i,n)=>showToast(tr('Preparing PDFs… {0}/{1}',i,n)));
      setZipBusy(false);
      if(done){showToast(tr('{0} PDFs downloaded',picked.length));bulk.clear();}
    };
    const paidCount=(type==='invoice'||isRec)?Object.keys(paidOn(type,picked.map(d=>d.id))).length:0;
    const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected documents?',picked.length)+(paidCount?'\n\n'+tr('{0} of them have payments. The payments stay in the bank accounts and on the contacts\' statements.',paidCount):''),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;
      deleteDocs(type,new Set(picked.map(d=>d.id)));
      showToast(tr('{0} deleted',picked.length));
      bulk.clear();
    });
    return(
      <div className="content">
        <ListTools q={fs.q} onQ={v=>setFs(f=>({...f,q:v}))} placeholder={tr("Search {0} or ref...", isRec?tr('supplier'):tr('customer'))}
          active={[fs.s,fs.dateFrom,fs.dateTo,fs.fy].filter(Boolean).length} onClear={()=>setFs(f=>({...f,s:'',dateFrom:'',dateTo:'',fy:''}))} onExport={()=>exportRows(sorted)}>
          {hasFy&&<FyFilter value={fs.fy} onChange={v=>setFs(f=>({...f,fy:v}))} dates={items.map(d=>d.date)}/>}
          <FilterField label={tr("Status")}><select value={fs.s} onChange={e=>setFs(f=>({...f,s:e.target.value}))}>
            <option value="">{tr("All Statuses")}</option>{sts.map(s=><option key={s} value={s}>{(SM[s]&&SM[s].l)||s}</option>)}
          </select></FilterField>
          <FilterField label={tr("From")}><input type="date" value={fs.dateFrom} onChange={e=>setFs(f=>({...f,dateFrom:e.target.value}))}/></FilterField>
          <FilterField label={tr("To")}><input type="date" value={fs.dateTo} onChange={e=>setFs(f=>({...f,dateTo:e.target.value}))}/></FilterField>
        </ListTools>
        <BulkBar bulk={bulk}>
          <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
          <BulkBtn icon="dl" disabled={zipBusy} onClick={bulkPDF}>{zipBusy?tr('Preparing…'):tr('Download PDF')}</BulkBtn>
          <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
        </BulkBar>
        {filtered.length===0?(
          <div className="tcard"><div className="empty"><Ico n={type==='invoice'?'invoice':isRec?'received':type==='po'?'po':'quote'} size={40}/><div className="empty-t">{tr("No {0}s yet", lbl.toLowerCase())}</div></div></div>
        ):(
          <div className="tcard">
            <table className="dt dt-fit" data-grow={type==='po'?"4 5":hasFy?"5":"4"}>
              <thead><tr>
                <SelTh bulk={bulk}/>
                <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
                {hasFy&&<SortTh k="fy" sort={sort} onSort={onSort}>{tr("Financial year")}</SortTh>}
                <SortTh k="no" sort={sort} onSort={onSort}>{tr("No")}</SortTh>
                <SortTh k="party" sort={sort} onSort={onSort}>{isRec?tr('Supplier'):tr('Customer')}</SortTh>
                {type==='po'&&<SortTh k="project" sort={sort} onSort={onSort}>{tr("Project")}</SortTh>}
                <SortTh k="amount" sort={sort} onSort={onSort} className="tar">{tr("Amount")}</SortTh>
                <SortTh k="status" sort={sort} onSort={onSort} className="tac">{tr("Status")}</SortTh>
              </tr></thead>
              <tbody>{sorted.slice((pg-1)*ps,pg*ps).map(d=>(
                <tr key={d.id} className={bulk.has(d.id)?'is-sel':''} style={{cursor:'pointer'}} onClick={()=>setQuickView(d)}>
                  <SelTd bulk={bulk} id={d.id}/>
                  <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(d.date)}</td>
                  {hasFy&&<FyTd date={d.date}/>}
                  <td><span style={{fontFamily:'Inter',fontSize:11}}>{d.number||'—'}</span></td>
                  <td>{isRec?d.supplier:(d&&d.client&&d.client.name)||'—'}</td>
                  {type==='po'&&<td style={{color:'var(--g500)',fontSize:11}}>{d.project||'—'}{d.sourceRef&&<div style={{fontSize:10,color:'var(--g400)',marginTop:1}}>{tr("from {0}", d.sourceRef)}</div>}</td>}
                  <td className="tar">{CURR[d.currency]||'£'}{fmt(dt(d.items||[]))}</td>
                  <td className="tac"><Badge s={d.status}/></td>
                </tr>
              ))}</tbody>
            </table>
            <Pagination total={filtered.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/>
          </div>
        )}
        {quickView&&<DocQuickModal doc={quickView} co={co} docType={type} onClose={()=>setQuickView(null)} onEdit={()=>{setQuickView(null);setCur(quickView);go('off_form');}} onDelete={()=>{handleDel(quickView).then(ok=>{if(ok)setQuickView(null);});}}/>}
      </div>
    );
  }

  // Received Invoices and Expense Invoices are kept together (expense:true marks the latter) and listed apart
  const recPurchase=rec.filter(d=>!d.expense),recExpense=rec.filter(d=>d.expense);
  const SB=[
    {sec:tr('Documents')},
    {k:'off_invoices',ico:'invoice',lbl:tr('Invoices'),cnt:inv.length,col:'off_i'},
    {k:'off_quotes',ico:'quote',lbl:tr('Quotations'),cnt:quo.length,col:'off_q'},
    {k:'off_pos',ico:'po',lbl:tr('Purchase Orders'),cnt:pos.length,col:'off_p'},
    {k:'off_received',ico:'received',lbl:tr('Received Invoices'),cnt:recPurchase.length,col:'off_r'},
    {k:'off_expinv',ico:'file',lbl:tr('Expense Invoices'),cnt:recExpense.length},
    {k:'off_jrn',ico:'clipboard',lbl:tr('Vouchers'),cnt:jrn.length,col:'off_jrn'},
    {div:true},
    {sec:tr('Management')},
    {k:'off_customers',ico:'customers',lbl:tr('Contacts'),cnt:customers.length,col:'off_cust'},
    {k:'off_projects',ico:'project',lbl:tr('Projects'),cnt:projects.length,col:'off_pr'},
    {k:'off_expenses',ico:'expense',lbl:tr('Expenses'),cnt:expCats.length},
    {k:'off_incomes',ico:'income',lbl:tr('Incomes'),cnt:incomeCats.length},
    {k:'off_bank',ico:'bank',lbl:tr('Bank'),cnt:(co.banks||[]).length,col:'off_banktx'},
    {k:'settings',ico:'settings',lbl:tr('Settings')},
    {div:true},
    {sec:tr('Reports')},
    {k:'off_ledger',ico:'calc',lbl:tr('Ledgers Report')},
    {k:'off_pl',ico:'percent',lbl:tr('Profit and Loss')},
    {k:'off_bs',ico:'shield',lbl:tr('Statement of Financial Position')},
  ];

  // Sidebar + page header menu: Dashboard first, then the sections above
  const NAV=[{k:'home',ico:'home',lbl:tr('Dashboard')},...SB];
  const isNav=k=>view===k;

  // Income and expense entries (Ledgers Report, Expenses / Incomes pages)
  const plEntries=ledgerEntries({inv,rec,jrn,bankTx,banks:co.banks||[],expCats,pfx:{inv:co.invPfx,jrn:co.jrnPfx}});
  const openEntrySource=e=>{
    const{type,id}=e.src||{};
    if(type==='tx'){const t=bankTx.find(x=>x.id===id);if(t)editTx(t);return;}
    if(type==='jrn'){const j=jrn.find(x=>x.id===id);if(j){setCur(j);go('off_jrnform');}return;}
    const d=(type==='invoice'?inv:rec).find(x=>x.id===id);if(d){setCur(d);go('off_form');}
  };
  // Money in / out with a contact no longer carries a category (it only settles what is owed). Rows saved earlier
  // with one are listed for review: made an expense / income row, or kept as a payment without the category.
  const[reviewOpen,setReviewOpen]=useState(false);
  const paymentCatRows=bankTx.filter(t=>!t.fx&&t.xpayLeg!=='fee'&&t.category&&!isDirectKind(txKindOf(t)));
  const applyPaymentReview=(t,action)=>{
    const next=bankTx.map(x=>{
      if(x.id!==t.id)return x;
      if(action==='keep'){const{category,...rest}=x;return{...rest,kind:x.type==='in'?'in':'out'};}
      return{...x,kind:x.type==='in'?'income':'expense',allocations:[],linkedDoc:null};
    });
    sBankTx(next);
    syncDocStatuses(next,action==='keep'?[]:txAllocs(t));
    showToast(tr('Saved ✓'));
  };
  const selectedBank=(co.banks||[]).find(b=>b.id===selectedBankId)||null;
  const bankTxForAccount=selectedBank?bankTx.filter(t=>t.accountId===selectedBank.id):[];

  const titles={off_invoices:tr('Invoices'),off_quotes:tr('Quotations'),off_pos:tr('Purchase Orders'),off_received:tr('Received Invoices'),off_expinv:tr('Expense Invoices'),off_jrn:tr('Vouchers'),off_ledger:tr('Ledgers Report'),off_pl:tr('Profit and Loss'),off_bs:tr('Statement of Financial Position'),off_customers:tr('Contacts'),off_projects:tr('Projects'),off_expenses:tr('Expenses'),off_incomes:tr('Incomes'),off_bank:tr('Bank Accounts'),settings:tr('Settings'),home:tr('Dashboard')};

  dirtyCheckRef.current=null;
  const S=useStableComponents({SimpleDocForm,OffListView});
  return(
    <div style={{display:'flex',minHeight:'100vh',width:'100%'}}>
      <PortalSidebar sb={NAV} isActive={isNav} onGo={goGuarded} session={session} onPortalSwitch={guardedPortalSwitch} onOpenProfile={onOpenProfile} onLogout={guardedLogout} onLang={guardedLang}/>
      <div className="main">
        <div className="fh-slot"/>
        <React.Fragment key={navSeq}>
        {!['off_preview','off_form','off_custform','off_projform','off_bank_detail','off_banktx_form','off_fx_form','off_cat_detail','off_contact','off_jrnform'].includes(view)&&(()=>{
          const offTitles={home:tr('Dashboard'),off_invoices:tr('Invoices'),off_quotes:tr('Quotations'),off_pos:tr('Purchase Orders'),off_received:tr('Received Invoices'),off_expinv:tr('Expense Invoices'),off_jrn:tr('Vouchers'),off_ledger:tr('Ledgers Report'),off_pl:tr('Profit and Loss'),off_bs:tr('Statement of Financial Position'),off_customers:tr('Contacts'),off_projects:tr('Projects'),off_expenses:tr('Expenses'),off_incomes:tr('Incomes'),off_bank:tr('Bank Accounts'),settings:tr('Settings')};
          return(<PageHeader sb={NAV} isActive={isNav} onGo={goGuarded} session={session} title={offTitles[view]||''}>
            {view==='off_invoices'&&<Btn v="bp bsm" onClick={()=>{setCur(mkDoc('invoice'));go('off_form');}}><Ico n="plus"/>{tr("New Invoice")}</Btn>}
            {view==='off_quotes'&&<Btn v="bp bsm" onClick={()=>{setCur(mkDoc('quote'));go('off_form');}}><Ico n="plus"/>{tr("New Quotation")}</Btn>}
            {view==='off_pos'&&<Btn v="bp bsm" onClick={()=>{setCur(mkDoc('po'));go('off_form');}}><Ico n="plus"/>{tr("New Purchase Order")}</Btn>}
            {view==='off_received'&&<Btn v="bp bsm" onClick={()=>{setCur(mkRec());go('off_form');}}><Ico n="plus"/>{tr("New Received Invoice")}</Btn>}
            {view==='off_expinv'&&<Btn v="bp bsm" onClick={()=>{setCur(mkRec(true));go('off_form');}}><Ico n="plus"/>{tr("New Expense Invoice")}</Btn>}
            {view==='off_jrn'&&<><Btn v="bgh bsm" onClick={()=>{setCur(mkJrn('debit'));go('off_jrnform');}}><Ico n="plus"/>{tr("New Debit Voucher")}</Btn><Btn v="bp bsm" onClick={()=>{setCur(mkJrn('credit'));go('off_jrnform');}}><Ico n="plus"/>{tr("New Credit Voucher")}</Btn></>}
            {view==='off_customers'&&<Btn v="bp bsm" onClick={()=>{setCur({id:null,contact:'',email:'',phone:'',address:'',company:'',notes:'',type:'customer'});go('off_custform');}}><Ico n="plus"/>{tr("New Contact")}</Btn>}
            {view==='off_projects'&&<Btn v="bp bsm" onClick={()=>{setCur({id:null,name:'',client:'',startDate:td(),status:'active',desc:''});go('off_projform');}}><Ico n="plus"/>{tr("New Project")}</Btn>}
            {view==='off_expenses'&&<Btn v="bp bsm" onClick={()=>setEditingCategory({id:null,name:'',parentId:null,direction:'out'})}><Ico n="plus"/>{tr("New Expense")}</Btn>}
            {view==='off_incomes'&&<Btn v="bp bsm" onClick={()=>setEditingCategory({id:null,name:'',parentId:null,direction:'in'})}><Ico n="plus"/>{tr("New Income")}</Btn>}
            {view==='off_bank'&&<Btn v="bp bsm" onClick={()=>setEditingBank({id:null,accountName:'',accountNumber:'',iban:'',bic:'',currency:'GBP',openingBalance:'',isDefault:false})}><Ico n="plus"/>{tr("New Account")}</Btn>}
          </PageHeader>);
        })()}
        {view==='home'&&<div className="content">
          <div className="nav-cards">
            {[{k:'off_invoices',ico:'invoice',lbl:tr('Invoices'),val:inv.length},{k:'off_quotes',ico:'quote',lbl:tr('Quotations'),val:quo.length},{k:'off_pos',ico:'po',lbl:tr('POs'),val:pos.length},{k:'off_received',ico:'received',lbl:tr('Received'),val:recPurchase.length},{k:'off_expinv',ico:'file',lbl:tr('Expense Invoices'),val:recExpense.length},{k:'off_jrn',ico:'clipboard',lbl:tr('Vouchers'),val:jrn.length},{k:'off_customers',ico:'customers',lbl:tr('Customers'),val:customers.length},{k:'off_projects',ico:'project',lbl:tr('Projects'),val:projects.length},{k:'off_expenses',ico:'expense',lbl:tr('Expenses'),val:expCats.length},{k:'off_incomes',ico:'income',lbl:tr('Incomes'),val:incomeCats.length},{k:'off_bank',ico:'bank',lbl:tr('Bank'),val:(co.banks||[]).length}].map(c=><div key={c.k} className="nav-card" onClick={()=>go(c.k)}><div className="nc-ico"><Ico n={c.ico} size={16}/></div><div className="nc-val">{c.val}</div><div className="nc-lbl">{c.lbl}</div></div>)}
          </div>
        </div>}
        {view==='off_invoices'&&<S.OffListView type="invoice" items={inv}/>}
        {view==='off_quotes'&&<S.OffListView type="quote" items={quo}/>}
        {view==='off_pos'&&<S.OffListView type="po" items={pos}/>}
        {view==='off_received'&&<S.OffListView type="received" items={recPurchase}/>}
        {view==='off_expinv'&&<S.OffListView type="received" items={recExpense} expense/>}
        {view==='off_jrn'&&<OffJrnList jrn={jrn} bankTx={bankTx} onEdit={j=>{setCur(j);go('off_jrnform');}} onDelete={handleDelJrn} onDeleteMany={ids=>{deleteDocs('jrn',ids);showToast(tr('{0} deleted',ids.size));}}/>}
        {view==='off_jrnform'&&cur&&<OffJrnForm jrn={cur} contacts={customers} cats={expCats} autoNumber={autoNumber} paid={(allocatedByDoc(bankTx)[docKey('jrn',cur.id)])||0} onSave={handleSaveJrn} onCancel={()=>go('off_jrn')} dirtyRef={dirtyCheckRef}/>}
        {view==='off_bs'&&<FinancialPositionReport co={co} inv={inv} rec={rec} jrn={jrn} bankTx={bankTx} expCats={expCats} contacts={customers}/>}
        {view==='off_pl'&&<ProfitLossReport co={co} inv={inv} rec={rec} jrn={jrn} bankTx={bankTx} expCats={expCats}/>}
        {view==='off_ledger'&&<LedgersReport co={co} inv={inv} rec={rec} jrn={jrn} bankTx={bankTx} expCats={expCats} incomeCats={incomeCats} onOpening={pl=>{const newCo={...co,plOpening:pl};setCo(newCo);const stored=LS.get(ns+'co')||{};LS.set(ns+'co',{...stored,plOpening:pl});showToast(tr('Saved ✓'));}}/>}
        {view==='off_contact'&&customers.find(c=>c.id===selectedContactId)&&<OffContactStatement contact={customers.find(c=>c.id===selectedContactId)} inv={inv} rec={rec} jrn={jrn} bankTx={bankTx} banks={co.banks||[]} onBack={()=>go('off_customers')} onEdit={c=>{setCur(c);go('off_custform');}}/>}
        {view==='off_customers'&&<OffCustomers customers={customers} inv={inv} rec={rec} jrn={jrn} bankTx={bankTx} banks={co.banks||[]} onOpen={c=>{setSelectedContactId(c.id);go('off_contact');}} onEdit={c=>{setCur(c);go('off_custform');}} onDelete={c=>contactInUse(c,{inv,rec,jrn,bankTx})?uiAlert(tr('"{0}" appears on documents or bank transactions, so it cannot be deleted.',contactName(c))):askGlobalConfirm(tr("Delete \"{0}\"?", c.company||c.contact),{confirmLabel:tr('Delete')}).then(ok=>{if(!ok)return;sCust(customers.filter(x=>x.id!==c.id));showToast(tr('Deleted'));})} onDeleteMany={ids=>{sCust(customers.filter(x=>!ids.has(x.id)));showToast(tr('{0} deleted',ids.size));}}/>}
        {view==='off_projects'&&<OffProjects projects={projects} onNew={()=>{setCur({id:null,name:'',client:'',startDate:td(),status:'active',desc:''});go('off_projform');}} onEdit={p=>{setCur(p);go('off_projform');}} onDelete={p=>askGlobalConfirm(tr("Delete \"{0}\"?", p.name),{confirmLabel:tr('Delete')}).then(ok=>{if(!ok)return;spr(projects.filter(d=>d.id!==p.id));showToast(tr('Deleted'));})} onDeleteMany={ids=>{spr(projects.filter(x=>!ids.has(x.id)));showToast(tr('{0} deleted',ids.size));}}/>}
        {view==='off_expenses'&&<CategoryList cats={expCats} direction="out" entries={plEntries} onOpen={item=>{const children=item.parentId?[]:expCats.filter(c=>c.parentId===item.id);setCategoryBrowse({direction:'out',mainName:item.name,names:[item.name,...children.map(c=>c.name)]});go('off_cat_detail');}} onEdit={item=>setEditingCategory({...item,direction:'out'})} onDelete={(id,hasChildren)=>deleteCategory('out',id,hasChildren)}/>}
        {view==='off_incomes'&&<CategoryList cats={incomeCats} direction="in" entries={plEntries} onOpen={item=>{const children=item.parentId?[]:incomeCats.filter(c=>c.parentId===item.id);setCategoryBrowse({direction:'in',mainName:item.name,names:[item.name,...children.map(c=>c.name)]});go('off_cat_detail');}} onEdit={item=>setEditingCategory({...item,direction:'in'})} onDelete={(id,hasChildren)=>deleteCategory('in',id,hasChildren)}/>}
        {view==='off_cat_detail'&&categoryBrowse&&<CategoryTransactions categoryBrowse={categoryBrowse} entries={plEntries} onBack={()=>go(categoryBrowse.direction==='out'?'off_expenses':'off_incomes')} onOpen={openEntrySource}/>}
        {view==='off_form'&&cur&&<S.SimpleDocForm doc={cur} onSave={d=>{handleSave({...d,type:cur.type});}} onCancel={()=>go(prev)} onPreview={d=>{setCur(d);go('off_preview','off_form');}}/>}
        {view==='off_preview'&&cur&&<Preview doc={cur} co={co} docType={cur.type} onBack={()=>go(prev)} onEdit={()=>go('off_form','off_preview')}/>}
        {view==='off_custform'&&cur&&<OffCustForm cust={cur} customers={customers} onSave={handleSaveCust} onCancel={()=>go('off_customers')} dirtyRef={dirtyCheckRef}/>}
        {view==='off_projform'&&cur&&<OffProjForm proj={cur} projects={projects} onSave={handleSavePrj} onCancel={()=>go('off_projects')} dirtyRef={dirtyCheckRef}/>}
        {view==='off_bank'&&<OffBankAccounts banks={co.banks||[]} accountBalance={accountBalance} reviewCount={paymentCatRows.length} onReview={()=>setReviewOpen(true)} onOpen={b=>{setSelectedBankId(b.id);go('off_bank_detail');}} onEdit={b=>setEditingBank(b)} onDelete={deleteBank} onSetDefault={setDefaultBank}/>}
        {view==='off_bank_detail'&&selectedBank&&<OffBankLedger account={selectedBank} banks={co.banks||[]} transactions={bankTxForAccount} onBack={()=>go('off_bank')} onNew={()=>{setCur({id:null,accountId:selectedBank.id,date:td(),type:'in',amount:'',category:'',description:'',reference:'',linkedDoc:null});go('off_banktx_form');}}
          onExchange={()=>{setCur({id:null,date:td(),fromAccountId:selectedBank.id,toAccountId:((co.banks||[]).find(b=>b.id!==selectedBank.id)||{}).id||'',sold:'',rate:'',fee:'',feeCategory:'',received:'',reference:'',description:''});go('off_fx_form');}}
          onEdit={editTx} onDelete={handleDeleteBankTx}/>}
        {view==='off_fx_form'&&cur&&<OffFxForm fx={cur} banks={co.banks||[]} cats={expCats} accountBalance={accountBalance} onSave={handleSaveFx} onCancel={()=>go(prev)} onList={()=>goGuarded('off_bank')} dirtyRef={dirtyCheckRef}/>}
        {view==='off_banktx_form'&&cur&&<OffBankTxForm tx={cur} account={(co.banks||[]).find(b=>b.id===cur.accountId)} cats={expCats} incomeCats={incomeCats} contacts={customers} bankTx={bankTx} invoices={inv} receivedInvoices={rec} vouchers={jrn} onSave={handleSaveBankTx} onCancel={()=>go(prev)} onList={()=>goGuarded('off_bank')} dirtyRef={dirtyCheckRef}/>}
        {view==='settings'&&<OffSettings ns={ns} co={co} go={go} onAutoNumberChange={v=>{const newCo={...co,autoNumber:v};setCo(newCo);LS.set(ns+'co',newCo);showToast(v?tr('Automatic numbering on'):tr('Automatic numbering off — type numbers by hand'));}} setCur={setCur} cur={cur} showToast={showToast} banks={co.banks||[]} onAddBank={()=>setEditingBank({id:null,accountName:'',accountNumber:'',iban:'',bic:'',currency:'GBP',openingBalance:'',isDefault:false})} onEditBank={b=>setEditingBank(b)} onDeleteBank={deleteBank} onSetDefaultBank={setDefaultBank} onSave={d=>{const{logo,signature,...coWithoutLogoAndSig}=d;setLogo(logo||'');setSignature(signature||'');const merged={...d,banks:co.banks};setCo(merged);LS.set(ns+'co',{...coWithoutLogoAndSig,banks:co.banks});showToast(tr('Saved ✓'));go('home');}} onClose={()=>go('home')}/>}
        </React.Fragment>
      </div>
      {toast&&<div className="toast">{toast}</div>}
      {editingBank&&<BankAccountModal bank={editingBank} onSave={b=>{saveBank(b);setEditingBank(null);}} onCancel={()=>setEditingBank(null)}/>}
      {reviewOpen&&<PaymentCategoryReview rows={paymentCatRows} banks={co.banks||[]} onApply={applyPaymentReview} onClose={()=>setReviewOpen(false)}/>}
      {editingCategory&&<CategoryModal cat={editingCategory} cats={editingCategory.direction==='in'?incomeCats:expCats} onSave={c=>{saveCategory(c);setEditingCategory(null);}} onCancel={()=>setEditingCategory(null)}/>}
    </div>
  );
}

// Simple Official sub-components
// Contact relationships (stored in contact.type; "both" = customer and supplier)
const CONTACT_TYPES=[['customer','Customer'],['supplier','Supplier'],['both','Customer & Supplier'],['employee','Employee'],['owner','Owner'],['expense','Expense']];
const contactTypeLabel=(t,en)=>{const l=(CONTACT_TYPES.find(([k])=>k===(t||'customer'))||[])[1]||'Customer';return en?l:tr(l);}; // en: for Excel exports
const contactName=c=>c.company||c.contact||'';
// A contact named on any invoice / received invoice (drafts too) or tied to a bank movement stays,
// so no document or statement loses its counterparty
const contactInUse=(c,{inv,rec,jrn,bankTx})=>{const n=contactName(c);return inv.some(d=>(d.client&&d.client.name)===n)||rec.some(d=>d.supplier===n)||(jrn||[]).some(j=>j.contactId===c.id)||bankTx.some(t=>t.contactId===c.id);};
// Expense categories for a picker: a main category with sub-categories is a group of them, otherwise it is picked itself
const expGroups=cats=>groupCats(cats||[]).map(({main,children})=>children.length?{label:main.name,names:children.map(c=>c.name)}:{names:[main.name]});

// ── Payment allocation ──
// A bank transaction can settle several documents, fully or partly:
//   tx.allocations=[{type:'invoice'|'received',id,number,amount}]  (amount in the account's currency = the document's)
// Older transactions linked one document (tx.linkedDoc) for the whole amount; txAllocs reads both.
const r2=n=>Math.round(n*100)/100;
const docTotal=d=>dt(d.items||[]);
// ── Vouchers (off_jrn) ──
// A credit voucher (kind 'credit') records that we owe a contact an amount, e.g. a director's monthly salary; a debit
// voucher (kind 'debit') that the contact owes us. Each line books its amount to an expense category: a credit voucher
// as a cost (debit), a debit voucher as a reduction of it (credit). Payments settle vouchers like invoices: money out
// for a credit voucher, money in for a debit one (allocation type 'jrn').
const jrnTotal=j=>r2((j.lines||[]).reduce((s,l)=>s+(+l.amount||0),0));
// Total of any document a payment can settle
const settleTotal=(type,d)=>type==='jrn'?jrnTotal(d):docTotal(d);
const docKey=(type,id)=>type+':'+id;
const txAllocs=t=>t.allocations||(t.linkedDoc&&t.linkedDoc.id?[{type:t.linkedDoc.type,id:t.linkedDoc.id,number:t.linkedDoc.number,amount:+t.amount}]:[]);
// Amount already allocated to each document, keyed by docKey (optionally ignoring one transaction)
const allocatedByDoc=(txs,excludeTxId)=>{
  const m={};
  txs.forEach(t=>{if(t.id===excludeTxId)return;txAllocs(t).forEach(a=>{const k=docKey(a.type,a.id);m[k]=(m[k]||0)+(+a.amount||0);});});
  return m;
};
const curFmt=(cur,n)=>`${n<0?'-':''}${CURR[cur]||''}${fmt(Math.abs(n))}`;

// ── GBP rates ──
// Documents and bank transactions keep the currency they were made in; reports convert them to pounds with the
// rate stored on each record:
//   gbpRate     units of that currency per £1, as HMRC publishes them (EUR 1.2003 → €10,000 = £8,331.25)
//   gbpRateSrc  'hmrc'   the HMRC monthly rate of the record's date, filled in automatically and refreshed when the
//                        date or currency changes
//               'manual' typed in (e.g. to match an earlier report); never overwritten
//               'fx'     worked out from a currency exchange with a GBP account (the real pounds), not editable
// Records in pounds carry no rate. Invoices and received invoices have one; quotations and orders do not.
// Bank transactions have one when their account is not in pounds, for the account's currency; so does an
// account's opening balance (openingGbpRate / openingGbpRateSrc).
const HOME_CUR='GBP';
const monthOf=date=>(date||td()).slice(0,7);
const hmrcMonths={};
const hmrcMonth=month=>hmrcMonths[month]||(hmrcMonths[month]=apiCall('hmrc_rates.php?month='+encodeURIComponent(month)).catch(e=>{delete hmrcMonths[month];throw e;}));
const hmrcRate=async(date,cur)=>{
  const r=await hmrcMonth(monthOf(date));
  const x=r.rates&&r.rates[cur];
  if(!(x>0))throw new Error(tr('HMRC has no rate for {0}',cur));
  return x;
};
// Pounds for an amount in `cur`; null when the rate is still missing
const toGbp=(amount,cur,rate)=>(!cur||cur===HOME_CUR)?r2(+amount||0):(+rate>0?r2((+amount||0)/ +rate):null);
const gbpRateStr=r=>(+r).toLocaleString('en-GB',{minimumFractionDigits:4,maximumFractionDigits:6});
const monthLabel=m=>{const[y,mo]=m.split('-');return new Date(+y,+mo-1,1).toLocaleDateString(LANG==='tr'?'tr-TR':'en-GB',{month:'short',year:'numeric'});};
// For the reports: a document's total and a bank row's amount in pounds (null = rate missing)
const docGbp=d=>toGbp(docTotal(d),d.currency||HOME_CUR,d.gbpRate);
const accCurOf=(id,banks)=>((banks.find(b=>b.id===id)||{}).currency)||HOME_CUR;
const txGbp=(t,banks)=>toGbp(t.amount,accCurOf(t.accountId,banks),t.gbpRate);
// A rate kept on save: a number for another currency, dropped for pounds or when empty / not positive
const gbpFields=(cur,rate,src,rk='gbpRate',sk='gbpRateSrc')=>cur&&cur!==HOME_CUR&&+rate>0?{[rk]:+rate,[sk]:src==='manual'?'manual':src||'hmrc'}:{[rk]:undefined,[sk]:undefined};
const dropUndef=o=>{Object.keys(o).forEach(k=>{if(o[k]===undefined)delete o[k];});return o;};
// GBP rate of one leg of a currency exchange ({} for a GBP leg, or while the exchange's own rate is missing).
// The exchange is worth the pounds themselves when one side is a GBP account, otherwise the amount out at the
// exchange's own rate (fx.gbpRate). Each non-GBP leg gets the rate that gives exactly that value, so the exchange
// itself makes no gain or loss in pounds; the fee leg is in the target currency and takes the incoming leg's rate.
const fxLegGbp=(fx,leg)=>{
  const cur=leg==='out'?fx.fromCurrency:fx.toCurrency;
  if(cur===HOME_CUR)return{};
  const inGross=r2(+fx.received+(+fx.fee||0));
  const own=fx.fromCurrency!==HOME_CUR&&fx.toCurrency!==HOME_CUR;
  const value=fx.fromCurrency===HOME_CUR?+fx.sold:fx.toCurrency===HOME_CUR?inGross:(+fx.gbpRate>0?fx.sold/fx.gbpRate:null);
  if(!(value>0))return{};
  if(own&&leg==='out')return{gbpRate:+fx.gbpRate,gbpRateSrc:fx.gbpRateSrc||'hmrc'};
  return{gbpRate:(leg==='out'?+fx.sold:inGross)/value,gbpRateSrc:'fx'};
};

// Rate field for a record in another currency: fills itself with the HMRC rate of the date's month (unless typed
// in by hand), shows where the rate came from and the amount in pounds. onChange(rate, src).
function GbpRateField({cur,date,amount,rate,src,onChange,label}){
  const[err,setErr]=useState('');
  const[busy,setBusy]=useState(false);
  const month=monthOf(date);
  const latest=useRef({rate,src});latest.current={rate,src};
  const fetchHmrc=(force)=>{
    let live=true;
    setBusy(true);setErr('');
    hmrcRate(date,cur).then(x=>{
      if(!live)return;
      const c=latest.current;
      if(force||c.src!=='manual'){if(+c.rate!==x||c.src!=='hmrc')onChange(x,'hmrc');}
    }).catch(e=>{if(live)setErr(e.message);}).finally(()=>{if(live)setBusy(false);});
    return()=>{live=false;};
  };
  // Automatic HMRC rate whenever the currency or the month changes (a hand-typed rate is left alone)
  useEffect(()=>{if(!cur||cur===HOME_CUR||src==='manual')return;return fetchHmrc(false);},[cur,month]);
  if(!cur||cur===HOME_CUR)return null;
  const gbp=toGbp(amount,cur,rate);
  return(<div className="gbp-rate">
    <Fld label={label||tr('GBP Rate (1 £ = ? {0})',cur)}>
      <input type="number" value={rate==null?'':rate} onChange={e=>onChange(e.target.value,'manual')} className="fi" placeholder="0.0000" min="0" step="any"/>
      <div className="gbp-src">
        {busy?<span>{tr('Fetching HMRC rate…')}</span>
          :err&&src!=='manual'?<span className="fx-warn">{tr('Could not get the HMRC rate: {0}',err)}</span>
          :src==='manual'?<span>{tr('Entered by hand')}</span>
          :+rate>0?<span>{tr('HMRC · {0}',monthLabel(month))}</span>:null}
        {src==='manual'&&!busy&&<button type="button" className="st-link" onClick={()=>fetchHmrc(true)}>{tr('Use HMRC rate')}</button>}
      </div>
    </Fld>
    {+amount>0&&gbp!=null&&<div className="fx-calc gbp-calc">{curFmt(cur,+amount)} ÷ {gbpRateStr(rate)} = <strong>{curFmt(HOME_CUR,gbp)}</strong></div>}
  </div>);
}

// Everything that moved between us and a contact, per currency.
// Signed amounts: positive = the contact owes us more, negative = we owe them more.
// Sales invoices (not draft/cancelled) +, received invoices (not cancelled) −, money in −, money out +.
const contactLedger=(c,{inv,rec,jrn,bankTx,banks})=>{
  const name=contactName(c);
  const accCur=id=>((banks.find(b=>b.id===id)||{}).currency)||'GBP';
  const sales=inv.filter(d=>(d.client&&d.client.name)===name);
  const bills=rec.filter(d=>d.supplier===name);
  const vouchers=(jrn||[]).filter(j=>j.contactId===c.id);
  const own=new Set([...sales.map(d=>docKey('invoice',d.id)),...bills.map(d=>docKey('received',d.id)),...vouchers.map(j=>docKey('jrn',j.id))]);
  const paidTo=allocatedByDoc(bankTx);
  const entries=[];
  sales.filter(d=>d.status!=='draft'&&d.status!=='cancelled').forEach(d=>entries.push({id:'d'+d.id,date:d.date||'',kind:'invoice',ref:d.number,desc:'Sales invoice',cur:d.currency||'GBP',amount:docTotal(d),doc:d}));
  bills.filter(d=>d.status!=='cancelled').forEach(d=>entries.push({id:'d'+d.id,date:d.date||'',kind:'bill',ref:d.number,desc:d.expense?'Expense invoice':'Received invoice',cur:d.currency||'GBP',amount:-docTotal(d),doc:d}));
  // A credit voucher counts like a received invoice (we owe them), a debit voucher like a sales invoice
  vouchers.forEach(j=>entries.push({id:'j'+j.id,date:j.date||'',kind:j.kind==='debit'?'jdebit':'jcredit',ref:j.number,desc:(j.kind==='debit'?'Debit voucher':'Credit voucher')+(j.notes?' · '+j.notes:''),cur:j.currency||'GBP',amount:j.kind==='debit'?jrnTotal(j):-jrnTotal(j),doc:j}));
  bankTx.forEach(t=>{
    if(t.fx||t.xpayLeg==='fee')return;
    let amt;
    if(t.contactId===c.id)amt=t.xpay?+t.xpay.amount:+t.amount;
    // older payments without a contact still count for the documents they settle
    else if(!t.contactId)amt=txAllocs(t).filter(a=>own.has(docKey(a.type,a.id))).reduce((s,a)=>s+(+a.amount||0),0);
    if(!amt)return;
    const al=txAllocs(t);
    entries.push({id:'t'+t.id,date:t.date||'',kind:t.type==='in'?'in':'out',ref:al.map(a=>a.number).filter(Boolean).join(', ')||t.reference||'',
      desc:(t.description||(t.type==='in'?'Payment received':'Payment made'))+(t.xpay&&t.xpay.currency!==accCur(t.accountId)?` · ${curFmt(accCur(t.accountId),t.xpay.total)} via ${accCur(t.accountId)} account`:''),
      cur:t.xpay?t.xpay.currency:accCur(t.accountId),amount:t.type==='in'?-amt:amt,tx:t});
  });
  // Chronological, then by document number, so the running balance matches the table read bottom-up
  entries.sort((a,b)=>natCmp(a.date,b.date)||natCmp(a.ref,b.ref));
  const byCur={};
  entries.forEach(e=>{
    const s=byCur[e.cur]||(byCur[e.cur]={invoiced:0,billed:0,received:0,paid:0,balance:0});
    if(e.kind==='invoice'||e.kind==='jdebit')s.invoiced+=e.amount;else if(e.kind==='bill'||e.kind==='jcredit')s.billed-=e.amount;
    else if(e.kind==='in')s.received-=e.amount;else s.paid+=e.amount;
    s.balance+=e.amount;
  });
  Object.values(byCur).forEach(s=>Object.keys(s).forEach(k=>{s[k]=r2(s[k]);}));
  // Open documents with what is still outstanding on each
  const today=td();
  const open=[...sales.filter(d=>d.status!=='draft'&&d.status!=='cancelled').map(d=>({type:'invoice',d})),...bills.filter(d=>d.status!=='cancelled').map(d=>({type:'received',d})),...vouchers.map(d=>({type:'jrn',d}))]
    .map(({type,d})=>{const total=settleTotal(type,d),paid=r2(paidTo[docKey(type,d.id)]||0);return{type,d,total,paid,outstanding:r2(total-paid),overdue:!!d.dueDate&&d.dueDate<today}})
    .filter(x=>x.outstanding>0.005).sort((a,b)=>(a.d.dueDate||a.d.date||'')<(b.d.dueDate||b.d.date||'')?-1:1);
  return{entries,byCur,open};
};
// Trading contacts carry a balance; employees, owners and expense payees just show what was paid / received,
// unless invoices are made out to or received from them (e.g. an expense payee's bills), which then carry one too
const isTrading=(c,byCur)=>['customer','supplier','both'].includes(c.type||'customer')||(!!byCur&&Object.values(byCur).some(s=>s.invoiced||s.billed));
// What the contact owes us (receivable) and what we owe them (payable), per currency
const contactPositions=(c,byCur)=>{
  const t=c.type||'customer';const R={},P={};
  Object.entries(byCur).forEach(([cur,s])=>{
    if(t==='customer')R[cur]=s.balance;
    else if(t==='supplier')P[cur]=-s.balance;
    else{R[cur]=r2(s.invoiced-s.received);P[cur]=r2(s.billed-s.paid);}
  });
  return{R,P};
};
const curList=m=>Object.entries(m).filter(([,v])=>Math.abs(v)>0.005);

function OffContactStatement({contact:c,inv,rec,jrn,bankTx,banks,onBack,onEdit}){
  const{entries,byCur,open}=contactLedger(c,{inv,rec,jrn,bankTx,banks});
  const curs=Object.keys(byCur);
  const[cur,setCur]=useState(curs[0]||'GBP');
  const s=byCur[cur]||{invoiced:0,billed:0,received:0,paid:0,balance:0};
  const trading=isTrading(c,byCur);
  let running=0;
  const rows=entries.filter(e=>e.cur===cur).map(e=>{running=r2(running+e.amount);return{...e,balance:running};});
  const{sort:oSort,onSort:onOSort}=useSort();
  const{sort:stSort,onSort:onStSort}=useSort();
  const openRows=sortRows(open.filter(o=>(o.d.currency||'GBP')===cur),oSort,{date:o=>o.d.date,no:o=>o.d.number,type:o=>o.type,due:o=>o.d.dueDate,total:o=>o.total,paid:o=>o.paid,outstanding:o=>o.outstanding});
  // Fed newest-first so equal keys keep the reverse-chronological order the balances were built in
  const stRows=sortRows([...rows].reverse(),stSort,{date:e=>e.date,no:e=>e.ref,type:e=>e.kind,desc:e=>e.desc,debit:e=>e.amount>0?e.amount:0,credit:e=>e.amount<0?-e.amount:0,balance:e=>e.balance});
  const name=contactName(c);
  const kindLabel={invoice:'Invoice',bill:'Received Invoice',in:'Money In',out:'Money Out',jcredit:'Credit Voucher',jdebit:'Debit Voucher'};
  const balLabel=b=>Math.abs(b)<0.005?tr('Settled'):b>0?tr("{0} owes us", name):tr('We owe ')+name;
  const cards=[
    ...(s.invoiced?[['Invoiced',s.invoiced]]:[]),...(s.received?[['Received',s.received]]:[]),
    ...(s.billed?[['Billed to us',s.billed]]:[]),...(s.paid?[['Paid',s.paid]]:[]),
  ];
  const exportRows=()=>exportExcel([['Date','Reference','Type','Description','Debit','Credit','Balance'],...rows.map(e=>[e.date,e.ref,kindLabel[e.kind],e.desc,e.amount>0?e.amount:'',e.amount<0?-e.amount:'',e.balance])],`statement-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-${cur.toLowerCase()}`);

  return(<div className="content">
    <FormHeader parent={'off_customers'} onBack={onBack} title={<>{name}</>} meta={<><span className="ct-type">{contactTypeLabel(c.type)}</span></>}>
      {rows.length>0&&<Btn v="bex bsm" onClick={exportRows}><Ico n="export"/>{tr("Export Statement")}</Btn>}
      <Btn v="bgh bsm" onClick={()=>onEdit(c)}><Ico n="edit"/>{tr("Edit Contact")}</Btn>
    </FormHeader>
    {curs.length>1&&<div className="st-tabs" style={{marginBottom:14}}>{curs.map(k=><button key={k} className={`st-tab${k===cur?' active':''}`} onClick={()=>setCur(k)}>{k}</button>)}</div>}
    {entries.length===0?<div className="tcard"><div className="empty"><Ico n="customers" size={36}/><div className="empty-t">{tr("No invoices or payments yet")}</div><div className="empty-s">{tr("Invoices in this name and bank transactions with this contact appear here")}</div></div></div>:(<>
      <div className="ct-cards">
        {cards.map(([l,v])=><div key={l} className="ct-card"><div className="ct-card-l">{l}</div><div className="ct-card-v">{curFmt(cur,v)}</div></div>)}
        {trading&&<div className={`ct-card ct-bal${s.balance>0.005?' pos':s.balance<-0.005?' neg':''}`}><div className="ct-card-l">{balLabel(s.balance)}</div><div className="ct-card-v">{curFmt(cur,Math.abs(s.balance))}</div></div>}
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
            <td style={{fontSize:12,color:'var(--g600)'}}>{o.type==='invoice'?tr('Sales Invoice'):o.type==='jrn'?(o.d.kind==='debit'?tr('Debit Voucher'):tr('Credit Voucher')):o.d.expense?tr('Expense Invoice'):tr('Received Invoice')}</td>
            <td style={{fontSize:12,color:o.overdue?'var(--red)':'var(--g500)',fontWeight:o.overdue?600:400}}>{fmtD(o.d.dueDate)||'—'}{o.overdue&&tr(' · overdue')}</td>
            <td className="tar">{curFmt(cur,o.total)}</td>
            <td className="tar" style={{color:'var(--g500)'}}>{o.paid?curFmt(cur,o.paid):'—'}</td>
            <td className="tar" style={{fontWeight:700}}>{curFmt(cur,o.outstanding)}</td>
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
          </tr></thead>
          <tbody>{stRows.map(e=><tr key={e.id}>
            <td style={{fontSize:12,color:'var(--g500)'}}>{fmtD(e.date)||'—'}</td>
            <td style={{fontWeight:500}}>{e.ref||'—'}</td>
            <td><span className={`ct-kind ct-k-${e.kind}`}>{tr(kindLabel[e.kind])}</span></td>
            <td style={{color:'var(--g600)'}}>{e.desc}</td>
            <td className="tar">{e.amount>0?curFmt(cur,e.amount):''}</td>
            <td className="tar">{e.amount<0?curFmt(cur,-e.amount):''}</td>
            <td className="tar" style={{fontWeight:600,color:e.balance<-0.005?'var(--red)':'var(--g900)'}}>{curFmt(cur,e.balance)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </>)}
  </div>);
}

function OffCustomers({customers,inv,rec,jrn,bankTx,banks,onOpen,onEdit,onDelete,onDeleteMany}){
  const[q,setQ]=useState('');
  const[typeF,setTypeF]=useState('');
  const{sort,onSort}=useSort('company','asc');
  const {pg,ps,setPg,setPs}=usePagination(q+'|'+typeF+JSON.stringify(sort));
  const f=sortRows(customers.filter(c=>(!typeF||(c.type||'customer')===typeF)&&[c.contact,c.company,c.email].some(x=>(x||'').toLowerCase().includes(q.toLowerCase()))),sort,
    {company:c=>c.company||c.contact,contact:c=>c.contact,email:c=>c.email,phone:c=>c.phone,type:c=>contactTypeLabel(c.type)});
  // Receivable / payable per currency for trading contacts; paid / received totals for the rest
  const pos=c=>{
    const{byCur}=contactLedger(c,{inv,rec,jrn,bankTx,banks});
    if(isTrading(c,byCur)){const{R,P}=contactPositions(c,byCur);return{a:curList(R),b:curList(P)};}
    return{a:curList(Object.fromEntries(Object.entries(byCur).map(([k,s])=>[k,s.received]))),b:curList(Object.fromEntries(Object.entries(byCur).map(([k,s])=>[k,s.paid]))),plain:true};
  };
  const cell=(list,cls,prefix)=>list.length?list.map(([cur,v])=><div key={cur} className={cls}>{prefix}{curFmt(cur,v)}</div>):<span style={{color:'var(--g300)'}}>—</span>;
  const exportList=list=>exportExcel([['Company','Contact','Relationship','Email','Phone','Receivable / Received','Payable / Paid'],...list.map(c=>{const p=pos(c);const txt=l=>l.map(([cur,v])=>curFmt(cur,v)).join(' · ');return[c.company||'',c.contact||'',contactTypeLabel(c.type,true),c.email||'',c.phone||'',txt(p.a),txt(p.b)];})],'contacts');
  const bulk=useBulkSelect(f.map(c=>c.id));
  const picked=f.filter(c=>bulk.has(c.id));
  const inUse=c=>contactInUse(c,{inv,rec,jrn,bankTx});
  const pickedFree=picked.filter(c=>!inUse(c));
  const bulkDelete=()=>{
    const kept=picked.length-pickedFree.length;
    askGlobalConfirm(tr('Delete {0} contacts?',pickedFree.length)+(kept?' '+tr('{0} selected contacts appear on documents and will be kept.',kept):''),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
      if(!ok)return;
      onDeleteMany(new Set(pickedFree.map(c=>c.id)));
      bulk.clear();
    });
  };
  return(<div className="content">
    <ListTools q={q} onQ={setQ} placeholder={tr("Search...")} active={typeF?1:0} onClear={()=>setTypeF('')} onExport={()=>exportList(f)}>
      <FilterField label={tr("Relationship")}><select value={typeF} onChange={e=>setTypeF(e.target.value)}><option value="">{tr("All relationships")}</option>{CONTACT_TYPES.map(([k,l])=><option key={k} value={k}>{tr(l)}</option>)}</select></FilterField>
    </ListTools>
    <BulkBar bulk={bulk}>
      <BulkBtn onClick={()=>exportList(picked)}>{tr("Export selected")}</BulkBtn>
      <BulkBtn icon="trash" danger badge={pickedFree.length} disabled={!pickedFree.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
    </BulkBar>
    {f.length===0?<div className="tcard"><div className="empty"><Ico n="customers" size={36}/><div className="empty-t">{customers.length?tr('No contacts match'):tr('No contacts yet')}</div></div></div>:(
    <div className="tcard"><table className="dt dt-fit" data-grow="2 3">
      <thead><tr>
        <SelTh bulk={bulk}/>
        <SortTh k="company" sort={sort} onSort={onSort}>{tr("Company")}</SortTh>
        <SortTh k="contact" sort={sort} onSort={onSort}>{tr("Contact")}</SortTh>
        <SortTh k="email" sort={sort} onSort={onSort}>{tr("Email")}</SortTh>
        <SortTh k="phone" sort={sort} onSort={onSort}>{tr("Phone")}</SortTh>
        <SortTh k="type" sort={sort} onSort={onSort}>{tr("Type")}</SortTh>
        <th className="tar">{tr("Receivable")}</th><th className="tar">{tr("Payable")}</th><th>{tr("Actions")}</th>
      </tr></thead>
      <tbody>{f.slice((pg-1)*ps,pg*ps).map(c=>{const p=pos(c);return(<tr key={c.id} className={'ct-row'+(bulk.has(c.id)?' is-sel':'')} onClick={()=>onOpen(c)}>
        <SelTd bulk={bulk} id={c.id}/>
        <td style={{fontWeight:500}}>{c.company||'—'}</td>
        <td>{c.contact||'—'}</td>
        <td onClick={e=>e.stopPropagation()}>{c.email?<a href={`mailto:${c.email}`} style={{color:'var(--blue)',textDecoration:'none'}}>{c.email}</a>:'—'}</td>
        <td style={{color:'var(--g600)'}}>{c.phone||'—'}</td>
        <td style={{color:'var(--g600)',fontSize:12}}>{contactTypeLabel(c.type)}</td>
        <td className="tar">{p.plain?cell(p.a,'ct-plain','Received '):cell(p.a,'ct-recv','')}</td>
        <td className="tar">{p.plain?cell(p.b,'ct-plain','Paid '):cell(p.b,'ct-pay','')}</td>
        <td onClick={e=>e.stopPropagation()}><div className="aw"><button className="ab" onClick={()=>onOpen(c)} title={tr("Statement")} aria-label={tr("Statement")}><Ico n="eye"/></button><button className="ab" onClick={()=>onEdit(c)} title={tr("Edit")} aria-label={tr("Edit")}><Ico n="edit"/></button><button className="ab danger" onClick={()=>onDelete(c)} title={tr("Delete")} aria-label={tr("Delete")}><Ico n="trash"/></button></div></td>
      </tr>);})}</tbody>
    </table><Pagination total={f.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
    )}
  </div>);
}
function OffCustForm({cust:init,customers,onSave,onCancel,dirtyRef}){
  const[c,setC]=useState(init);const s=(k,v)=>setC(d=>({...d,[k]:v}));
  const _initStr=useRef(JSON.stringify(init));
  const _isDirty=()=>JSON.stringify(c)!==_initStr.current;
  const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
  if(dirtyRef)dirtyRef.current=_isDirty;
  const handleSave=async()=>{
    const norm={...c,company:toTitleCase(c.company),contact:toTitleCase(c.contact),email:(c.email||'').trim().toLowerCase(),address:toSentenceCase(c.address),notes:toSentenceCase(c.notes)};
    const nameField=norm.company?'company':'contact';
    const nameVal=norm.company||norm.contact;
    const dup=findCaseInsensitiveDup(customers||[],nameField,nameVal,norm.id);
    if(dup&&!(await askDuplicateOk('contact',nameVal)))return;
    onSave(norm);
  };
  return(<div className="content"><div className="fw" style={{maxWidth:640}}>
    <FormHeader parent={'off_customers'} onBack={_handleCancel} title={<>{c.id?tr('Edit Contact'):tr('New Contact')}</>}>
      <Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="fc"><div className="fct">{tr("Contact Info")}</div>
      <div className="fg g2"><Fld label={tr("Company / Name *")}><input value={c.company||''} onChange={e=>s('company',e.target.value)} className="fi" placeholder={tr("Acme Ltd")} required/></Fld><Fld label={tr("Contact Person")}><input value={c.contact||''} onChange={e=>s('contact',e.target.value)} className="fi" placeholder={tr("John Smith")}/></Fld></div>
      <div className="fg g2" style={{marginTop:12}}><Fld label={tr("Email")}><input type="email" value={c.email||''} onChange={e=>s('email',e.target.value)} className="fi"/></Fld><Fld label={tr("Phone")}><input value={c.phone||''} onChange={e=>s('phone',e.target.value)} className="fi"/></Fld></div>
      <div style={{marginTop:12}}><Fld label={tr("Relationship")}><select value={c.type||'customer'} onChange={e=>s('type',e.target.value)} className="fi">{CONTACT_TYPES.map(([k,l])=><option key={k} value={k}>{tr(l)}</option>)}</select></Fld></div>
      <div style={{marginTop:12}}><Fld label={tr("Address")}><textarea value={c.address||''} onChange={e=>s('address',e.target.value)} rows={3} className="fi"/></Fld></div>
      <div style={{marginTop:12}}><Fld label={tr("Notes")}><textarea value={c.notes||''} onChange={e=>s('notes',e.target.value)} rows={2} className="fi"/></Fld></div>
    </div>
    <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn></div>
  </div></div>);
}
function OffProjects({projects,onNew,onEdit,onDelete,onDeleteMany}){
  const[q,setQ]=useState('');
  const{sort,onSort}=useSort();
  const {pg,ps,setPg,setPs}=usePagination(q+JSON.stringify(sort));
  const ql=q.trim().toLowerCase();
  const rows=sortRows(projects.filter(p=>!ql||[p.name,p.client].some(x=>(x||'').toLowerCase().includes(ql))),sort,{date:p=>p.startDate,name:p=>p.name,client:p=>p.client,status:p=>p.status||'active'});
  const exportRows=list=>exportExcel([['Start Date','Name','Client','Status'],...list.map(p=>[p.startDate||'',p.name||'',p.client||'',p.status||''])],'projects');
  const bulk=useBulkSelect(rows.map(p=>p.id));
  const picked=rows.filter(p=>bulk.has(p.id));
  const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected projects?',picked.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
    if(!ok)return;
    onDeleteMany(new Set(picked.map(p=>p.id)));
    bulk.clear();
  });
  return(<div className="content">
    <ListTools q={q} onQ={setQ} placeholder={tr("Search...")} onExport={()=>exportRows(rows)}/>
    <BulkBar bulk={bulk}>
      <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
      <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
    </BulkBar>
    <div className="tcard"><table className="dt dt-fit" data-grow="3 4" data-center="5">
      <thead><tr>
        <SelTh bulk={bulk}/>
        <SortTh k="date" sort={sort} onSort={onSort}>{tr("Start")}</SortTh>
        <SortTh k="name" sort={sort} onSort={onSort}>{tr("Name")}</SortTh>
        <SortTh k="client" sort={sort} onSort={onSort}>{tr("Client")}</SortTh>
        <SortTh k="status" sort={sort} onSort={onSort}>{tr("Status")}</SortTh>
        <th>{tr("Actions")}</th>
      </tr></thead>
      <tbody>{rows.length===0?<tr><td colSpan={6}><div className="empty"><div className="empty-t">{projects.length?tr("No items match the filter"):tr("No projects yet")}</div></div></td></tr>:rows.slice((pg-1)*ps,pg*ps).map(p=><tr key={p.id} className={bulk.has(p.id)?'is-sel':''}><SelTd bulk={bulk} id={p.id}/><td style={{color:'var(--g500)',fontSize:12}}>{fmtD(p.startDate)||'—'}</td><td>{p.name}</td><td style={{color:'var(--g600)'}}>{p.client||'—'}</td><td><Badge s={p.status||'active'}/></td><td><div className="aw"><button className="ab" onClick={()=>onEdit(p)}><Ico n="edit"/></button><button className="ab danger" onClick={()=>onDelete(p)}><Ico n="trash"/></button></div></td></tr>)}
      </tbody>
    </table><Pagination total={rows.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>
  </div>);
}
function OffProjForm({proj:init,projects,onSave,onCancel,dirtyRef}){
  const[p,setP]=useState(init);const s=(k,v)=>setP(d=>({...d,[k]:v}));
  const _initStr=useRef(JSON.stringify(init));
  const _isDirty=()=>JSON.stringify(p)!==_initStr.current;
  const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
  if(dirtyRef)dirtyRef.current=_isDirty;
  const handleSave=async()=>{
    const norm={...p,name:toTitleCase(p.name),client:toTitleCase(p.client),desc:toSentenceCase(p.desc)};
    const dup=findCaseInsensitiveDup(projects||[],'name',norm.name,norm.id);
    if(dup&&!(await askDuplicateOk('project',norm.name)))return;
    onSave(norm);
  };
  return(<div className="content"><div className="fw" style={{maxWidth:580}}>
    <FormHeader parent={'off_projects'} onBack={_handleCancel} title={<>{p.id?tr('Edit Project'):tr('New Project')}</>}>
      <Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="fc"><div className="fct">{tr("Project Details")}</div>
      <div className="fg g2"><Fld label={tr("Name")}><input value={p.name||''} onChange={e=>s('name',e.target.value)} className="fi" placeholder={tr("Project name")}/></Fld><Fld label={tr("Client")}><input value={p.client||''} onChange={e=>s('client',e.target.value)} className="fi" placeholder={tr("Client")}/></Fld></div>
      <div className="fg g2" style={{marginTop:12}}><Fld label={tr("Start Date")}><input type="date" value={p.startDate||''} onChange={e=>s('startDate',e.target.value)} className="fi"/></Fld><Fld label={tr("Status")}><select value={p.status||'active'} onChange={e=>s('status',e.target.value)} className="fi"><option value="active">{tr("Active")}</option><option value="completed">{tr("Completed")}</option><option value="on-hold">{tr("On Hold")}</option><option value="cancelled">{tr("Cancelled")}</option></select></Fld></div>
      <div style={{marginTop:12}}><Fld label={tr("Description")}><textarea value={p.desc||''} onChange={e=>s('desc',e.target.value)} rows={2} className="fi"/></Fld></div>
    </div>
    <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={handleSave}>{tr("Save")}</Btn></div>
  </div></div>);
}
// What is booked to a category, per currency: the same entries as the Ledgers Report (invoices, vouchers, bank rows)
const catEntries=(entries,direction,names)=>entries.filter(e=>(direction==='in'?e.account.section==='inc':e.account.section!=='inc')&&names.includes(e.account.name));
function CategoryList({cats,direction,entries,onOpen,onEdit,onDelete}){
  const[q,setQ]=useState('');
  const matches=name=>!q||name.toLowerCase().includes(q.toLowerCase());
  const catTotal=(names)=>{
    const acc={};
    catEntries(entries,direction,names).forEach(e=>{acc[e.cur]=r2((acc[e.cur]||0)+(direction==='in'?-e.amount:e.amount));});
    return acc;
  };
  const fmtTotal=(acc)=>Object.keys(acc).length===0?'—':Object.entries(acc).map(([c,amt])=>`${CURR[c]||c}${fmt(amt)}`).join(' · ');
  const groups=groupCats(cats).map(({main,children})=>({main,children:children.filter(ch=>matches(main.name)||matches(ch.name))})).filter(({main,children})=>matches(main.name)||children.length>0);
  const label=direction==='out'?tr('Expense'):tr('Income');
  return(<div className="content">
    <ListTools q={q} onQ={setQ} placeholder={tr("Search...")} onExport={()=>exportExcel([['Code','Name','Total'],...groups.flatMap(({main,children})=>[[main.code||'',main.name,fmtTotal(catTotal([main.name,...children.map(c=>c.name)]))],...children.map(ch=>[ch.code||'',ch.name,fmtTotal(catTotal([ch.name]))])])],direction==='out'?'expense-categories':'income-categories')}/>
    {groups.length===0?(
      <div className="tcard"><div className="empty"><Ico n={direction==='out'?'expense':'income'} size={36}/><div className="empty-t">{tr("No {0} categories yet", label.toLowerCase())}</div></div></div>
    ):(
    <div className="tcard"><table className="dt dt-fit" data-grow="2">
      <thead><tr><th>{tr("Code")}</th><th>{tr("Name")}</th><th className="tar">{tr("Total")}</th><th>{tr("Actions")}</th></tr></thead>
      <tbody>{groups.map(({main,children})=>(<React.Fragment key={main.id}>
        <tr>
          <td style={{fontWeight:700,color:'var(--g500)',fontFamily:'monospace',fontSize:12}}>{main.code||'—'}</td>
          <td style={{fontWeight:700,cursor:'pointer'}} onClick={()=>onOpen(main)}>{main.name}{direction==='out'&&main.section==='cos'&&<span className="tx-draft">{tr('Cost of sales')}</span>}{direction==='out'&&main.section==='tax'&&<span className="tx-draft">{tr('Taxation')}</span>}{direction==='out'&&main.section==='div'&&<span className="tx-draft">{tr('Dividends')}</span>}</td>
          <td className="tar" style={{fontWeight:700}}>{fmtTotal(catTotal([main.name,...children.map(c=>c.name)]))}</td>
          <td><div className="aw"><button className="ab" onClick={()=>onOpen(main)}><Ico n="eye"/></button><button className="ab" onClick={()=>onEdit(main)}><Ico n="edit"/></button><button className="ab danger" onClick={()=>onDelete(main.id,children.length>0)}><Ico n="trash"/></button></div></td>
        </tr>
        {children.map(ch=>(
          <tr key={ch.id}>
            <td style={{color:'var(--g500)',fontFamily:'monospace',fontSize:12,paddingLeft:32}}>{ch.code||'—'}</td>
            <td style={{color:'var(--g700)',cursor:'pointer'}} onClick={()=>onOpen(ch)}>{ch.name}</td>
            <td className="tar">{fmtTotal(catTotal([ch.name]))}</td>
            <td><div className="aw"><button className="ab" onClick={()=>onOpen(ch)}><Ico n="eye"/></button><button className="ab" onClick={()=>onEdit(ch)}><Ico n="edit"/></button><button className="ab danger" onClick={()=>onDelete(ch.id,false)}><Ico n="trash"/></button></div></td>
          </tr>
        ))}
      </React.Fragment>))}</tbody>
    </table></div>
    )}
  </div>);
}
function CategoryModal({cat,cats,onSave,onCancel}){
  const isNew=!cat.id;
  const isEditingMain=!isNew&&!cat.parentId;
  // For a new entry, mode starts empty until a Main Category choice is made; editing an existing
  // Main Category skips that choice entirely (a main can't be re-parented from this screen).
  const[mode,setMode]=useState(isEditingMain?'main':(cat.parentId?'sub':''));
  const[parentId,setParentId]=useState(cat.parentId||'');
  const[code,setCode]=useState(cat.code||'');
  const[name,setName]=useState(cat.name||'');
  // Where an expense main category (and its sub-categories) is listed in the Ledgers Report
  const[section,setSection]=useState(CAT_SECTIONS.includes(cat.section)?cat.section:'exp');
  const mains=cats.filter(x=>!x.parentId&&x.id!==cat.id);
  const label=cat.direction==='in'?tr('Income'):tr('Expense');
  const handleMainSelect=(v)=>{
    if(v==='__new__'){setMode('main');setParentId('');}
    else{setMode('sub');setParentId(v);}
  };
  const canSave=name.trim()&&(mode==='main'||(mode==='sub'&&parentId));
  useEscape(onCancel);
  return(<div className="gdlg-bg" style={{zIndex:1000}} onClick={onCancel}>
    <div className="glass gmodal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()} style={{width:440,maxWidth:'90vw'}}>
      <div className="gmodal-t">{isNew?tr("New {0}", label):(isEditingMain?tr('Edit Main Category'):tr('Edit Sub-Category'))}</div>
      {!isEditingMain&&(
        <div style={{marginBottom:16}}><Fld label={tr("Main Category")}>
          <select value={mode==='main'?'__new__':parentId} onChange={e=>handleMainSelect(e.target.value)} className="fi">
            <option value="" disabled>{tr("— Choose a Main Category —")}</option>
            <option value="__new__">{tr("+ Add New Main Category")}</option>
            {mains.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
        </Fld></div>
      )}
      {mode&&(<>
        {!isEditingMain&&<div style={{fontSize:11,fontWeight:700,color:'var(--g500)',textTransform:'uppercase',letterSpacing:'.5px',marginBottom:8}}>{mode==='main'?tr('New Main Category'):tr('Sub-Category')}</div>}
        <div className="fg g2" style={{marginBottom:16}}>
          <Fld label={tr("Code")}><input value={code} onChange={e=>setCode(e.target.value)} className="fi" placeholder={tr("e.g. AR.01")}/></Fld>
          <Fld label={tr("Name")}><input value={name} onChange={e=>setName(e.target.value)} className="fi" autoFocus/></Fld>
        </div>
        {cat.direction!=='in'&&mode==='main'&&<div style={{marginBottom:16}}><Fld label={tr("Ledgers Report section")}>
          <select value={section} onChange={e=>setSection(e.target.value)} className="fi"><option value="exp">{tr("Expenses")}</option><option value="cos">{tr("Cost of sales")}</option><option value="tax">{tr("Taxation")}</option><option value="div">{tr("Dividends (not in the P&L, lowers the balance carried forward)")}</option></select>
        </Fld></div>}
      </>)}
      <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
        <Btn v="bgh bsm" onClick={onCancel}>{tr("Cancel")}</Btn>
        <Btn v="bp bsm" disabled={!canSave} onClick={async()=>{
          if(!canSave)return;
          const dup=findCaseInsensitiveDup(cats,'name',name,cat.id);
          if(dup&&!(await askDuplicateOk('category',name.trim())))return;
          onSave(dropUndef({id:cat.id,direction:cat.direction,name:toTitleCase(name),code:code.trim(),parentId:mode==='sub'?parentId:null,section:cat.direction!=='in'&&mode==='main'&&section!=='exp'?section:undefined}));
        }}>{tr("Save")}</Btn>
      </div>
    </div>
  </div>);
}
function CategoryTransactions({categoryBrowse,entries,onBack,onOpen}){
  const[q,setQ]=useState('');
  const[fy,setFy]=useState('');
  const{direction,mainName,names}=categoryBrowse;
  const sign=e=>direction==='in'?-e.amount:e.amount;
  const rows=catEntries(entries,direction,names);
  const{sort,onSort}=useSort();
  const ql=q.trim().toLowerCase();
  const filtered=sortRows(rows.filter(e=>inFy(e.date,fy)&&(!ql||[e.ref,e.details,e.account.name].some(x=>(x||'').toLowerCase().includes(ql)))),sort,
    {date:e=>e.date,fy:e=>e.date,no:e=>e.ref,desc:e=>e.details,cat:e=>e.account.name,amount:sign});
  const totals=filtered.reduce((acc,e)=>{acc[e.cur]=r2((acc[e.cur]||0)+sign(e));return acc;},{});
  const totalTxt=Object.entries(totals).map(([c,amt])=>curFmt(c,amt)).join(' · ');
  return(<div className="content">
    <FormHeader parent={direction==='out'?'off_expenses':'off_incomes'} onBack={onBack} title={<>{mainName}</>} meta={<>{filtered.length>0&&<span style={{fontSize:13,fontWeight:700,color:'var(--g600)'}}>{totalTxt}</span>}</>}/>
    <ListTools q={q} onQ={setQ} placeholder={tr("Search reference, details...")} active={fy?1:0} onClear={()=>setFy('')} onExport={()=>exportExcel([['Date','Financial Year','Reference','Details','Category','Currency','Amount','GBP'],...filtered.map(e=>[e.date||'',fyLabel(e.date),e.ref,e.details,e.account.name,e.cur,sign(e),e.gbp==null?'':(direction==='in'?-e.gbp:e.gbp)])],`${mainName.toLowerCase().replace(/[^a-z0-9]+/g,'-')}-entries`)}>
      <FyFilter value={fy} onChange={setFy} dates={rows.map(e=>e.date)}/>
    </ListTools>
    <div className="tcard"><table className="dt dt-fit" data-grow="4">
      <thead><tr>
        <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
        <SortTh k="fy" sort={sort} onSort={onSort}>{tr("Financial year")}</SortTh>
        <SortTh k="no" sort={sort} onSort={onSort}>{tr("Reference")}</SortTh>
        <SortTh k="desc" sort={sort} onSort={onSort}>{tr("Details")}</SortTh>
        {names.length>1&&<SortTh k="cat" sort={sort} onSort={onSort}>{tr("Category")}</SortTh>}
        <SortTh k="amount" sort={sort} onSort={onSort} className="tar">{tr("Amount")}</SortTh>
        <th>{tr("Actions")}</th>
      </tr></thead>
      <tbody>{filtered.length===0?<tr><td colSpan={7}><div className="empty"><div className="empty-t">{rows.length?tr('No items match the filter'):tr("Nothing booked to this category yet")}</div></div></td></tr>:filtered.map(e=>(
        <tr key={e.id}>
          <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(e.date)}</td>
          <FyTd date={e.date}/>
          <td style={{fontWeight:500,whiteSpace:'nowrap'}}>{e.ref}</td>
          <td>{e.details||'—'}</td>
          {names.length>1&&<td style={{color:'var(--g600)',fontSize:12}}>{e.account.name}</td>}
          <td className="tar" style={{fontWeight:600}}>{curFmt(e.cur,sign(e))}</td>
          <td><div className="aw"><button className="ab" onClick={()=>onOpen(e)} title={tr("Open")} aria-label={tr("Open")}><Ico n="edit"/></button></div></td>
        </tr>
      ))}</tbody>
    </table></div>
  </div>);
}
function OffSettings({ns,co:init,go,setCur,cur,showToast,onSave,onClose,onAutoNumberChange,banks,onAddBank,onEditBank,onDeleteBank,onSetDefaultBank}){
  const[c,setC]=useState(()=>({...DEF_CO,...init}));
  const s=(k,v)=>setC(d=>({...d,[k]:v}));
  const[activeMenu,setActiveMenu]=useState(()=>LS.get(ns+'settingsMenu')||'company');
  const[numLocked,setNumLocked]=useState(true);
  const[uPg,setUPg]=useState(1);const[uPs,setUPs]=useState(25);
  const handleSave=()=>onSave({...c,name:toTitleCase(c.name),address:toSentenceCase(c.address),email:(c.email||'').trim().toLowerCase()});

  const logoInput=useRef(null);const sigInput=useRef(null);
  const readImage=(e,typeRe,typeMsg,apply)=>{
    const f=e.target.files[0];e.target.value='';
    if(!f)return;
    if(!typeRe.test(f.type)){uiAlert(tr(typeMsg));return;}
    const r=new FileReader();r.onload=()=>apply(r.result);r.readAsDataURL(f);
  };

  // Same layout as the Sales & Procurement settings: sticky back/save bar, tabs, cards
  const menuItems=[
    {id:'company',icon:'settings',label:tr('Company')},
    {id:'pdf',icon:'dl',label:tr('PDF Templates')},
    {id:'numbering',icon:'hash',label:tr('Numbering')},
    {id:'bank',icon:'card',label:tr('Bank Details')}
  ];
  const numRows=[['quo','Sales Quotation','QUO'],['inv','Sales Invoice','INV'],['po','Purchase Order','PO'],['jrn','Voucher','JRN']];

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
        <button className="st-back" onClick={onClose}><Ico n="back" size={14}/>{tr("Back to Dashboard")}</button>
        <div style={{flex:1}}/>
        <Btn v="bp bsm" onClick={handleSave}><Ico n="check" size={13}/>{tr("Save")}</Btn>
      </div>
      <div className="st-tabs" role="tablist">
        {menuItems.map(m=>(
          <button key={m.id} role="tab" aria-selected={activeMenu===m.id} className={'st-tab'+(activeMenu===m.id?' active':'')} onClick={()=>{setActiveMenu(m.id);LS.set(ns+'settingsMenu',m.id);}}>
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
          <button key={tpl.id} className={'st-tpl'+(c.selectedTemplate===tpl.id?' active':'')} onClick={()=>s('selectedTemplate',tpl.id)} aria-pressed={c.selectedTemplate===tpl.id}>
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
      <label className="num-switch">
        <input type="checkbox" checked={c.autoNumber!==false} onChange={e=>{s('autoNumber',e.target.checked);onAutoNumberChange(e.target.checked);}}/>
        <span className="num-switch-track" aria-hidden="true"/>
        <span className="num-switch-text">
          <span className="num-switch-t">{tr("Automatic numbering {0}", c.autoNumber!==false?tr('on'):tr('off'))}</span>
          <span className="num-switch-h">{c.autoNumber!==false
            ?tr('New quotations, invoices and purchase orders get the next number from the prefixes below.')
            :tr('Numbers are typed by hand on each quotation, invoice and purchase order — use this to enter old documents. The counters stay where they are; turn this back on to continue automatically.')}</span>
        </span>
      </label>
      <table className="st-num" style={{opacity:c.autoNumber!==false?1:.55}}>
        <thead><tr><th>{tr("Document")}</th><th>{tr("Prefix")}</th><th>{tr("Start Number")}</th></tr></thead>
        <tbody>
          {numRows.map(([k,label,def])=>(
            <tr key={k}>
              <td className="st-num-doc">{tr(label)}</td>
              <td><input value={c[k+'Pfx']||def} onChange={e=>s(k+'Pfx',e.target.value.toUpperCase())} className="fi" readOnly={numLocked}/></td>
              <td><input type="number" value={c[k+'Start']||'1'} onChange={e=>s(k+'Start',e.target.value)} className="fi" min="1" readOnly={numLocked}/></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>)}

    {/* Bank Details */}
    {activeMenu==='bank'&&(<div className="fc">
      <div className="st-fct-row"><div className="fct">{tr("Bank Details")}</div>
        <Btn v="bp bsm" onClick={onAddBank}><Ico n="plus" size={13}/>{tr("Add Bank")}</Btn>
      </div>
      {(!banks||banks.length===0)&&(
        <div className="st-empty">
          <span className="st-empty-ico"><Ico n="bank" size={22}/></span>
          <div className="st-empty-t">{tr("No bank accounts")}</div>
          <div>{tr("Add your first bank account to start.")}</div>
        </div>
      )}
      <div className="st-banks">
        {(banks||[]).map(bank=>(
          <div key={bank.id} className={'st-bank'+(bank.isDefault?' default':'')}>
            <div className="st-bank-head">
              <span className="st-bank-name">{bank.accountName||tr('Unnamed Account')}</span>
              <span className="st-cur">{bank.currency||tr('GBP')}</span>
              {bank.isDefault&&<span className="st-default">{tr("Default")}</span>}
              <div style={{flex:1}}/>
              {!bank.isDefault&&<button className="st-link" onClick={()=>onSetDefaultBank(bank.id)}>{tr("Set default")}</button>}
              <button onClick={()=>onEditBank(bank)} className="ab" title={tr("Edit")} aria-label={tr("Edit")}><Ico n="edit"/></button>
              <button onClick={()=>onDeleteBank(bank.id)} className="ab danger" title={tr("Delete")} aria-label={tr("Delete")}><Ico n="trash"/></button>
            </div>
            <dl className="st-bank-grid">
              <div><dt>{tr("Account Number")}</dt><dd>{bank.accountNumber||'—'}</dd></div>
              <div><dt>{tr("IBAN")}</dt><dd>{bank.iban||'—'}</dd></div>
              <div><dt>{tr("BIC")}</dt><dd>{bank.bic||'—'}</dd></div>
              <div><dt>{tr("Opening Balance")}</dt><dd>{CURR[bank.currency]||'£'}{fmt(+(bank.openingBalance||0))}</dd></div>
            </dl>
          </div>
        ))}
      </div>
    </div>)}
  </div></div>);
}

// Payments saved with a category before categories moved to expense / income rows
function PaymentCategoryReview({rows,banks,onApply,onClose}){
  useEscape(onClose);
  return(<div className="gdlg-bg" style={{zIndex:1000}} onClick={onClose}>
    <div className="glass gmodal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()} style={{width:860,maxWidth:'94vw',maxHeight:'86vh',display:'flex',flexDirection:'column'}}>
      <div className="gmodal-t">{tr("Payments with a category")}</div>
      <p className="fx-hint" style={{margin:'0 0 12px'}}>{tr("Make it an Expense / Income row when the money itself was the cost or income (it then counts in the Ledgers Report). Keep it as a payment when it settles an invoice or voucher, whose own entry already counts.")}</p>
      <div style={{overflow:'auto',flex:1}}>
        {rows.length===0?<div className="empty"><div className="empty-t">{tr("All reviewed")}</div></div>:
        <table className="dt"><thead><tr><th>{tr("Date")}</th><th>{tr("Account")}</th><th>{tr("Contact")}</th><th>{tr("Category")}</th><th className="tar">{tr("Amount")}</th><th/></tr></thead>
          <tbody>{rows.map(t=>{const b=banks.find(x=>x.id===t.accountId)||{};const settles=txAllocs(t).length>0;return(<tr key={t.id}>
            <td style={{fontSize:12,color:'var(--g500)',whiteSpace:'nowrap'}}>{fmtD(t.date)}</td>
            <td>{b.accountName||'—'}</td>
            <td>{t.contactName||'—'}{settles&&<div className="fx-hint">{tr("Settles {0}",txAllocs(t).map(a=>a.number).filter(Boolean).join(', '))}</div>}</td>
            <td>{t.category}</td>
            <td className="tar" style={{whiteSpace:'nowrap',color:t.type==='in'?'var(--green)':'var(--red)'}}>{t.type==='in'?'+':'−'}{curFmt(b.currency||'GBP',+t.amount)}</td>
            <td><div className="aw" style={{justifyContent:'flex-end'}}>
              {!settles&&<Btn v="bgh bsm" onClick={()=>onApply(t,'direct')}>{t.type==='in'?tr('Make Income'):tr('Make Expense')}</Btn>}
              <Btn v="bgh bsm" onClick={()=>onApply(t,'keep')}>{tr("Keep as payment")}</Btn>
            </div></td>
          </tr>);})}</tbody></table>}
      </div>
      <div style={{display:'flex',justifyContent:'flex-end',marginTop:12}}><Btn v="bp bsm" onClick={onClose}>{tr("Close")}</Btn></div>
    </div>
  </div>);
}

// ==========================
// BANK MODULE
// ==========================
function BankAccountModal({bank,onSave,onCancel}){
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
      {(b.currency||HOME_CUR)!==HOME_CUR&&+b.openingBalance!==0&&!!b.openingBalance&&<div style={{marginBottom:16}}>
        <GbpRateField cur={b.currency} date={b.openingBalanceDate} amount={Math.abs(+b.openingBalance)} rate={b.openingGbpRate} src={b.openingGbpRateSrc} label={tr('Opening Balance GBP Rate (1 £ = ? {0})',b.currency)} onChange={(r,src)=>setB(d=>({...d,openingGbpRate:r,openingGbpRateSrc:src}))}/>
      </div>}
      <div style={{marginBottom:16}}>
        <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,cursor:'pointer'}}>
          <input type="checkbox" checked={b.isDefault||false} onChange={e=>s('isDefault',e.target.checked)}/>
          <span>{tr("Set as default bank account")}</span>
        </label>
        <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,cursor:'pointer',marginTop:8}}>
          <input type="checkbox" checked={b.directorAccount||false} onChange={e=>s('directorAccount',e.target.checked||undefined)}/>
          <span>{tr("Payments made by the director (not a company bank account)")}</span>
        </label>
      </div>
      <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
        <Btn v="bgh bsm" onClick={onCancel}>{tr("Cancel")}</Btn>
        <Btn v="bp bsm" onClick={()=>onSave(dropUndef({...b,id:b.id||uid(),accountName:toTitleCase(b.accountName),iban:(b.iban||'').trim().toUpperCase(),bic:(b.bic||'').trim().toUpperCase(),
          ...gbpFields(+b.openingBalance?b.currency:HOME_CUR,b.openingGbpRate,b.openingGbpRateSrc,'openingGbpRate','openingGbpRateSrc')}))}>{tr("Save")}</Btn>
      </div>
    </div>
  </div>);
}

function OffBankAccounts({banks,accountBalance,onOpen,onEdit,onDelete,onSetDefault,reviewCount,onReview}){
  return(<div className="content">
    {reviewCount>0&&<div className="lr-warn" style={{marginBottom:14}}><Ico n="warn"/> <span style={{flex:1}}>{tr('{0} payment(s) to or from contacts still carry a category. Payments no longer count as income or expense; review them so nothing is lost or counted twice.',reviewCount)}</span><Btn v="bgh bsm" onClick={onReview}>{tr("Review")}</Btn></div>}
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

const fxRateStr=r=>(+r).toLocaleString('en-GB',{minimumFractionDigits:2,maximumFractionDigits:6});
// Statement-style detail line for a currency exchange leg: "FX Rate EUR 1 = GBP 0.834676, Fee: £0.38"
const fxDetail=fx=>`FX Rate ${fx.fromCurrency} 1 = ${fx.toCurrency} ${fxRateStr(fx.rate)}${fx.fee?`, Fee: ${CURR[fx.toCurrency]||''}${fmt(+fx.fee)}`:''}`;

function OffBankLedger({account,banks,transactions,onBack,onNew,onExchange,onEdit,onDelete}){
  const[q,setQ]=useState('');
  const[dateFrom,setDateFrom]=useState('');
  const[dateTo,setDateTo]=useState('');
  const[fy,setFy]=useState('');
  const{sort,onSort}=useSort();
  const {pg,ps,setPg,setPs}=usePagination(JSON.stringify({q,dateFrom,dateTo,fy,sort}));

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
  const xpayDetail=t=>!isXcur(t)?tr(t.xpay.feeKind==='fx'?'Exchange difference: {0}':'Transfer fee: {0}',curSym+fmt(t.xpay.fee)):`FX Rate ${account.currency||'GBP'} 1 = ${t.xpay.currency} ${fxRateStr(t.xpay.rate)}${t.xpay.fee?`, Fee: ${curSym}${fmt(t.xpay.fee)}`:''}`;
  const xpayAmt=t=>`${CURR[t.xpay.currency]||''}${fmt(t.xpay.amount)}`;

  const filtered=withBalance.filter(t=>{
    if(q&&![fxTitle(t),t.reference,t.category,t.contactName].some(x=>(x||'').toLowerCase().includes(q.toLowerCase())))return false;
    if(dateFrom&&t.date<dateFrom)return false;
    if(dateTo&&t.date>dateTo)return false;
    if(!inFy(t.date,fy))return false;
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
    const al=txAllocs(t);
    return al.length?al.map(x=>x.number).filter(Boolean).join(', ')||null:null; // document numbers alone are enough
  };
  // Fed newest-first so rows with equal keys keep the reverse-chronological order the balances were built in
  const shown=sortRows([...filtered].reverse(),sort,{date:t=>t.date,fy:t=>t.date,no:t=>t.reference,contact:t=>t.contactName,desc:fxTitle,
    category:t=>isFx(t)?'Currency Exchange':t.category,linked:linkLabel,in:t=>t.type==='in'?+t.amount:0,out:t=>t.type==='out'?+t.amount:0,balance:t=>t.balance});

  return(<div className="content">
    <FormHeader parent={'off_bank'} onBack={onBack} title={<>{account.accountName||tr('Bank Account')}</>} meta={<><span style={{fontSize:13,fontWeight:700,color:'var(--g600)'}}>{tr("Current: {0}{1}", curSym, fmt(running))}</span></>}>
      {(banks||[]).length>1&&<Btn v="bgh bsm" onClick={onExchange}><Ico n="convert"/>{tr("Exchange")}</Btn>}
      <Btn v="bp bsm" onClick={onNew}><Ico n="plus"/>{tr("New Transaction")}</Btn>
    </FormHeader>
    <ListTools q={q} onQ={setQ} placeholder={tr("Search description, reference...")} active={[dateFrom,dateTo,fy].filter(Boolean).length} onClear={()=>{setDateFrom('');setDateTo('');setFy('');}}
      extra={filtered.length>0&&<span className="lt-note">{tr("In: {0}{1} · Out: {2}{3}", curSym, fmt(totalIn), curSym, fmt(totalOut))}</span>}
      onExport={()=>exportExcel([['Date','Financial Year','Contact','Description','Category','Linked','In','Out','Balance'],...filtered.map(t=>[t.date||'',fyLabel(t.date),t.contactName||'',isFx(t)?`${fxTitle(t)} (${fxDetail(t.fx)}; ${t.type==='out'?'received':'sold'} ${fxCounter(t)})`:isXpay(t)?`${t.description||''} (${xpayAmt(t)}; ${xpayDetail(t)})`:(t.description||''),isFx(t)?'Currency Exchange':(t.category||''),linkLabel(t)||'',t.type==='in'?+t.amount:'',t.type==='out'?+t.amount:'',t.balance])],`bank-${(account.accountName||'account').toLowerCase().replace(/[^a-z0-9]+/g,'-')}`)}>
      <FyFilter value={fy} onChange={setFy} dates={transactions.map(t=>t.date)}/>
      <FilterField label={tr("From")}><input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)}/></FilterField>
      <FilterField label={tr("To")}><input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)}/></FilterField>
    </ListTools>
    <div className="tcard"><table className="dt dt-fit" data-grow="4">
      <thead><tr>
        <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
        <SortTh k="fy" sort={sort} onSort={onSort}>{tr("Financial year")}</SortTh>
        <SortTh k="contact" sort={sort} onSort={onSort}>{tr("Contact")}</SortTh>
        <SortTh k="desc" sort={sort} onSort={onSort}>{tr("Description")}</SortTh>
        <SortTh k="category" sort={sort} onSort={onSort}>{tr("Category")}</SortTh>
        <SortTh k="linked" sort={sort} onSort={onSort}>{tr("Linked")}</SortTh>
        <SortTh k="in" sort={sort} onSort={onSort} className="tar">{tr("In")}</SortTh>
        <SortTh k="out" sort={sort} onSort={onSort} className="tar">{tr("Out")}</SortTh>
        <SortTh k="balance" sort={sort} onSort={onSort} className="tar">{tr("Balance")}</SortTh>
        <th>{tr("Actions")}</th>
      </tr></thead>
      <tbody>{filtered.length===0?<tr><td colSpan={10}><div className="empty"><div className="empty-t">{tr("No transactions yet")}</div></div></td></tr>:shown.slice((pg-1)*ps,pg*ps).map(t=>(
        <tr key={t.id}>
          <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(t.date)||'—'}</td>
          <FyTd date={t.date}/>
          <td style={{fontWeight:500,color:'var(--g800)'}}>{t.contactName||<span style={{color:'var(--g300)'}}>—</span>}</td>
          <td style={t.isOpening?{fontWeight:600,color:'var(--g700)'}:undefined}>{fxTitle(t)||'—'}{isFx(t)&&<div className="fx-sub">{fxDetail(t.fx)}</div>}{isXpay(t)&&<div className="fx-sub">{xpayDetail(t)}</div>}</td>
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
// Which contact relationships to list first for each kind
const TX_CONTACT_ORDER={in:['customer','both','owner','supplier','employee','expense'],out:['supplier','both','employee','owner','customer','expense'],expense:['expense'],income:['customer','both','owner','supplier','employee','expense']};
// Expense and income rows are booked straight to a category (they count in the Ledgers Report); money in / money out
// with a contact only settle what the contact owes or is owed, so they carry no category
const isDirectKind=k=>k==='expense'||k==='income';

function OffBankTxForm({tx:init,account,cats,incomeCats,contacts,invoices,receivedInvoices,vouchers,bankTx,onSave,onCancel,onList,dirtyRef}){
  // Cross-currency payment (e.g. GBP account → supplier paid in USD) is entered as on the statement:
  // amount the contact paid/received in their currency, FX rate (1 account currency = ? payment currency)
  // and the bank fee in the account currency. Saved as tx.xpay (see handleSaveBankTx).
  const defaultFeeCat=((cats||[]).find(c=>/bank\s*(fee|charge)/i.test(c.name||''))||{}).name||'';
  const start=()=>{
    const x=init.xpay;
    // Same-currency payment with a transfer fee (xpay in the account currency): the amount is the payment itself
    const same=!!x&&x.currency===(account.currency||'GBP');
    return{...init,kind:txKindOf(init),allocations:txAllocs(init),linkedDoc:null,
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
  const direct=isDirectKind(kind);
  const catList=kind==='income'?incomeCats:cats;
  const inward=k=>k==='in'||k==='income';

  const setKind=k=>setT(d=>{
    const next={...d,kind:k,type:inward(k)?'in':'out'};
    // Categories and documents differ between money in and money out
    if(inward(d.kind)!==inward(k)||!isDirectKind(k))next.category='';
    if(isDirectKind(k)||inward(d.kind)!==inward(k))next.allocations=[];
    if(isDirectKind(k)){next.payCur=account.currency||'GBP';next.fee='';}
    if(k==='expense'&&d.contactId&&!(contacts.find(c=>c.id===d.contactId&&c.type==='expense'))){next.contactId='';next.contactName='';}
    return next;
  });

  // Contacts grouped by relationship, most relevant groups first for this kind
  const contactGroups=(TX_CONTACT_ORDER[kind]||[]).map(type=>({type,label:contactTypeLabel(type),
    list:contacts.filter(c=>(c.type||'customer')===type).sort((a,b)=>contactName(a).localeCompare(contactName(b)))})).filter(g=>g.list.length);
  const setContact=id=>{
    const c=contacts.find(x=>x.id===id);
    setT(d=>({...d,contactId:id,contactName:c?contactName(c):'',allocations:[]}));
  };

  // Open documents of the chosen contact in this account's currency (drafts included: paying one issues it).
  // Older transactions without a contact only list the documents they already settle.
  const accCur=account.currency||'GBP';
  const xmode=!direct&&!!t.payCur&&t.payCur!==accCur;
  const docCur=xmode?t.payCur:accCur;
  // Account amount = payment ÷ rate, plus the fee going out (or minus it coming in)
  const xcalc=v=>{const a=+v.payAmount,r=+v.rate,f=+(v.fee||0);if(!(a>0&&r>0))return null;return r2(v.kind==='out'?a/r+f:a/r-f);};
  const sx=(k,v)=>setT(d=>{const n={...d,[k]:v};if(!amountTouched){const c=xcalc(n);n.amount=c!=null?c.toFixed(2):'';}return n;});
  // The bank's extra amount is a transfer fee or an exchange (rounding) difference; both are booked as their own expense row
  const fxDiffCat=((cats||[]).find(c=>/kur\s*fark|exchange|\bfx\b/i.test(c.name||''))||{}).name||'';
  const setFeeKind=k=>setT(d=>({...d,feeKind:k,feeCategory:k==='fx'?(fxDiffCat||d.feeCategory):(defaultFeeCat||d.feeCategory)}));
  const setPayCur=c=>{setPayTouched(false);setT(d=>({...d,payCur:c,allocations:[],payAmount:'',rate:'',fee:'',amount:amountTouched?d.amount:''}));};
  const allocs=t.allocations||[];
  const allocOthers=allocatedByDoc(bankTx||[],init.id);
  // Money in settles sales invoices and debit vouchers; money out received / expense invoices and credit vouchers
  const candidates=direct?[]:kind==='in'
    ?[...invoices.map(d=>({type:'invoice',d})),...(vouchers||[]).filter(j=>j.kind==='debit').map(d=>({type:'jrn',d}))]
    :[...receivedInvoices.map(d=>({type:'received',d})),...(vouchers||[]).filter(j=>j.kind!=='debit').map(d=>({type:'jrn',d}))];
  const isMine=(type,id)=>allocs.find(x=>x.type===type&&x.id===id);
  const partyMatch=({type,d})=>type==='jrn'?(t.contactId&&d.contactId===t.contactId):type==='invoice'?(d.client&&d.client.name)===t.contactName:d.supplier===t.contactName;
  const openDocs=candidates.filter(o=>{
      if(isMine(o.type,o.d.id))return true;
      if(!t.contactName||o.d.status==='cancelled'||(o.d.currency||'GBP')!==docCur)return false;
      return partyMatch(o);
    }).map(o=>{const total=settleTotal(o.type,o.d);const mine=isMine(o.type,o.d.id);
      return{...o,total,remaining:r2(total-(allocOthers[docKey(o.type,o.d.id)]||0)),mine};})
    .filter(x=>x.mine||x.remaining>0.005).sort((x,y)=>(x.d.date||'')<(y.d.date||'')?-1:1);
  // An expense row to a payee who has open invoices or vouchers would book the cost a second time
  const payeeOpen=kind==='expense'&&t.contactId?(()=>{const c=contacts.find(x=>x.id===t.contactId);if(!c)return 0;
    const paid=allocatedByDoc(bankTx||[]);
    return [...receivedInvoices.filter(d=>d.supplier===contactName(c)&&d.status!=='cancelled').map(d=>({type:'received',d})),...(vouchers||[]).filter(j=>j.kind!=='debit'&&j.contactId===c.id).map(d=>({type:'jrn',d}))]
      .filter(o=>settleTotal(o.type,o.d)-(paid[docKey(o.type,o.d.id)]||0)>0.005).length;})():0;
  const allocTotal=r2(allocs.reduce((sum,x)=>sum+(+x.amount||0),0));
  const payTarget=xmode?(+t.payAmount||0):(+t.amount||0);
  const xc=xmode?xcalc(t):null;
  const applyAllocs=fn=>setT(d=>{
    const allocations=fn(d.allocations||[]);
    const n={...d,allocations};
    const sum=allocations.length?String(r2(allocations.reduce((acc,x)=>acc+(+x.amount||0),0))):'';
    if(xmode){if(!payTouched){n.payAmount=sum;if(!amountTouched){const c=xcalc(n);n.amount=c!=null?c.toFixed(2):'';}}}
    else if(!amountTouched)n.amount=sum;
    return n;
  });
  const toggleDoc=o=>applyAllocs(list=>{
    if(list.some(x=>x.type===o.type&&x.id===o.d.id))return list.filter(x=>!(x.type===o.type&&x.id===o.d.id));
    // With an amount typed in, fill up to what is left of it; otherwise take the full outstanding
    const base=xmode?(payTouched?(+t.payAmount||0):null):(amountTouched?(+t.amount||0):null);
    const left=base==null?o.remaining:r2(base-list.reduce((sum,x)=>sum+(+x.amount||0),0));
    return[...list,{type:o.type,id:o.d.id,number:o.d.number,amount:String(r2(Math.min(o.remaining,left>0.005?left:o.remaining)))}];
  });
  const setAllocAmt=(o,v)=>applyAllocs(list=>list.map(x=>x.type===o.type&&x.id===o.d.id?{...x,amount:v}:x));

  const trySave=()=>{
    if(!t.date){uiAlert(tr('Enter a valid date.'));return;}
    if(!(+t.amount>0)){uiAlert(tr('Enter an amount.'));return;}
    if(isNew&&!direct&&!t.contactId){uiAlert(tr("Select who the money {0}.", kind==='in'?tr('came from'):tr('went to')));return;}
    if(kind==='expense'&&!t.category){uiAlert(tr('Select an expense category.'));return;}
    if(kind==='income'&&!t.category){uiAlert(tr('Select an income category.'));return;}
    if(xmode){
      if(!(+t.payAmount>0)||!(+t.rate>0)||+(t.fee||0)<0){uiAlert(tr("Enter the amount in {0} and the FX rate (fee cannot be negative).", t.payCur));return;}
      if(+(t.fee||0)>0&&!t.feeCategory){uiAlert(tr('Select an expense category for the fee.'));return;}
    }
    if(!xmode&&!direct){
      if(+(t.fee||0)<0){uiAlert(tr('The fee cannot be negative.'));return;}
      if(+(t.fee||0)>0&&!t.feeCategory){uiAlert(tr('Select an expense category for the fee.'));return;}
      if(kind==='in'&&+(t.fee||0)>=+t.amount){uiAlert(tr('The fee must be less than the amount received.'));return;}
    }
    for(const o of openDocs){if(o.mine&&(!(+o.mine.amount>0)||+o.mine.amount>o.remaining+0.005)){uiAlert(tr("Amount for {0} must be between 0 and its outstanding {1}.", o.d.number, curFmt(docCur,o.remaining)));return;}}
    if(allocTotal>payTarget+0.005){uiAlert(tr("The invoices total {0}, more than the payment of {1}.", curFmt(docCur,allocTotal), curFmt(docCur,payTarget)));return;}
    if(account.openingBalanceDate&&t.date<account.openingBalanceDate){
      uiAlert(tr("This transaction is dated before the account's Opening Balance date ({0}). Pick a later date.", account.openingBalanceDate));
      return;
    }
    const allocations=direct?[]:allocs.map(x=>({...x,amount:r2(+x.amount)}));
    const{payCur,payAmount,rate,fee,feeCategory,feeKind,...rest}=t;
    // Same currency with a transfer fee: kept as an xpay at rate 1, so the fee gets its own expense row like a cross-currency one
    const sameFee=!xmode&&!direct&&+fee>0;
    const xpay=xmode?{id:(init.xpay&&init.xpay.id)||uid(),currency:payCur,amount:r2(+payAmount),rate:+rate,fee:r2(+fee||0),feeCategory:+fee>0?feeCategory:'',feeKind:+fee>0?(feeKind||'fee'):'',total:r2(+t.amount)}:sameFee?{id:(init.xpay&&init.xpay.id)||uid(),currency:accCur,amount:r2(+t.amount),feeKind:feeKind||'fee',rate:1,fee:r2(+fee),feeCategory,total:r2(kind==='out'?+t.amount+(+fee):+t.amount-(+fee))}:null;
    onSave(dropUndef({...rest,type:inward(kind)?'in':'out',category:direct?t.category:undefined,allocations,linkedDoc:null,xpay,description:toSentenceCase(t.description),...gbpFields(accCur,t.gbpRate,t.gbpRateSrc)}));
  };

  const kinds=[['in','Money In','Payment received from a contact'],['out','Money Out','Payment made to a contact'],['expense','Expense','A cost booked to an expense category'],['income','Income','Income booked to an income category']];
  const catSelect=(<select value={t.category||''} onChange={x=>s('category',x.target.value)} className="fi"><option value="">{tr('— Select —')}</option>{groupCats(catList).map(({main,children})=>children.length===0?<option key={main.id} value={main.name}>{main.name}</option>:<optgroup key={main.id} label={main.name}>{children.map(ch=><option key={ch.id} value={ch.name}>{ch.name}</option>)}</optgroup>)}</select>);

  return(<div className="content"><div className="fw">
    <FormHeader parent={'off_bank'} onBack={_handleCancel} onList={onList} trail={account?[{label:account.accountName||tr('Bank Account'),onClick:_handleCancel}]:[]} title={<>{t.id?tr('Edit Transaction'):tr('New Transaction')}</>} meta={<><span style={{fontSize:13,color:'var(--g500)'}}>{account.accountName||tr('Account')} · {curSym}</span></>}>
      <Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="tx-kinds" role="radiogroup" aria-label={tr("Transaction type")}>
      {kinds.map(([k,label,hint])=>(
        <button key={k} type="button" role="radio" aria-checked={kind===k} className={`tx-kind tx-${k}${kind===k?' active':''}`} onClick={()=>setKind(k)}>
          <span className="tx-kind-l">{tr(label)}</span><span className="tx-kind-h">{tr(hint)}</span>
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
        <Fld label={kind==='in'?tr('Received From *'):kind==='out'?tr('Paid To *'):kind==='income'?tr('Received From (optional)'):tr('Payee (optional)')}>
          <select value={t.contactId||''} onChange={x=>setContact(x.target.value)} className="fi">
            <option value="">{direct?tr('— None —'):tr('— Select contact —')}</option>
            {contactGroups.map(g=><optgroup key={g.type} label={g.label}>{g.list.map(c=><option key={c.id} value={c.id}>{contactName(c)}</option>)}</optgroup>)}
            {t.contactId&&!contacts.some(c=>c.id===t.contactId)&&<option value={t.contactId}>{tr("{0} (deleted)", t.contactName)}</option>}
          </select>
          {contactGroups.length===0&&<span className="fx-hint">{kind==='expense'?tr('Add contacts with the Expense relationship under Contacts.'):tr('No contacts yet. Add them under Contacts.')}</span>}
          {payeeOpen>0&&<span className="fx-hint fx-warn">{tr('This payee has {0} open invoice(s) or voucher(s). To pay them, use Money Out, or the cost is booked twice.',payeeOpen)}</span>}
        </Fld>
        {direct&&<Fld label={kind==='expense'?tr('Expense Category *'):tr('Income Category *')}>{catSelect}</Fld>}
      </div>
      {accCur!==HOME_CUR&&<div className="fg g2" style={{marginTop:12}}>
        <GbpRateField cur={accCur} date={t.date} amount={+t.amount||0} rate={t.gbpRate} src={t.gbpRateSrc} onChange={(r,src)=>setT(d=>({...d,gbpRate:r,gbpRateSrc:src}))}/>
      </div>}
      {!direct&&<div className={xmode?'tx-xpay':''} style={{marginTop:12}}>
        <div className="fg g4">
          <Fld label={tr("Payment Currency")}><select value={t.payCur||accCur} onChange={x=>setPayCur(x.target.value)} className="fi">{Object.keys(CURR).map(k=><option key={k} value={k}>{k}{k===accCur?tr(' (account)'):''}</option>)}</select></Fld>
          {xmode&&<>
            <Fld label={`${kind==='out'?'Received by Payee':'Paid by Contact'} (${t.payCur})`}><input type="number" value={t.payAmount} onChange={x=>{setPayTouched(true);sx('payAmount',x.target.value);}} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
            <Fld label={tr("FX Rate (1 {0} = ? {1})", accCur, t.payCur)}><input type="number" value={t.rate} onChange={x=>sx('rate',x.target.value)} className="fi" placeholder="0.000000" min="0" step="any"/></Fld>
            <Fld label={tr("Fee ({0})", accCur)}><input type="number" value={t.fee} onChange={x=>sx('fee',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>
          </>}
          {!xmode&&<Fld label={t.feeKind==='fx'?tr("Exchange Difference ({0})", accCur):tr("Transfer Fee ({0})", accCur)}><input type="number" value={t.fee||''} onChange={x=>s('fee',x.target.value)} className="fi" placeholder="0.00" min="0" step=".01"/></Fld>}
        </div>
        {xmode&&xc!=null&&<div className="fx-calc">{curFmt(t.payCur,+t.payAmount)} ÷ {fxRateStr(t.rate)}{+t.fee?tr(" {0} {1} fee", kind==='out'?'+':'−', curFmt(accCur,+t.fee)):''} = <strong>{curFmt(accCur,xc)}</strong> {kind==='out'?tr('out of the account'):tr('into the account')}
          {Math.abs(xc-(+t.amount||0))>0.005&&<span className="fx-warn"> {tr("· the amount above differs — check it against the statement")}</span>}
        </div>}
        {!xmode&&+t.fee>0&&+t.amount>0&&<div className="fx-calc">{curFmt(accCur,+t.amount)} {kind==='out'?'+':'−'} {curFmt(accCur,+t.fee)} {t.feeKind==='fx'?tr("exchange difference"):tr("transfer fee")} = <strong>{curFmt(accCur,r2(kind==='out'?+t.amount+(+t.fee):+t.amount-(+t.fee)))}</strong> {kind==='out'?tr('out of the account'):tr('into the account')}</div>}
        {+t.fee>0&&<div className="fg g2" style={{marginTop:12}}>
          <Fld label={tr("Difference Type")}><select value={t.feeKind||'fee'} onChange={x=>setFeeKind(x.target.value)} className="fi"><option value="fee">{tr("Transfer Fee")}</option><option value="fx">{tr("Exchange Difference")}</option></select></Fld>
          <Fld label={tr("Fee Expense Category")}><select value={t.feeCategory||''} onChange={x=>s('feeCategory',x.target.value)} className="fi"><option value="">{tr("— Select —")}</option>{groupCats(cats||[]).map(({main,children})=>children.length===0?<option key={main.id} value={main.name}>{main.name}</option>:<optgroup key={main.id} label={main.name}>{children.map(ch=><option key={ch.id} value={ch.name}>{ch.name}</option>)}</optgroup>)}</select>
            <span className="fx-hint">{tr("The fee is booked as a separate expense row.")}</span></Fld>
        </div>}
      </div>}
      {!direct&&(t.contactId||allocs.length>0)&&<div className="tx-alloc">
        <div className="tx-alloc-t">{kind==='in'?tr('Invoices and debit vouchers settled by this payment'):tr('Invoices and credit vouchers settled by this payment')} <span>{tr("(optional · {0})", docCur)}</span></div>
        {openDocs.length===0?<div className="fx-hint">{tr("No open {0} in {1} for this contact.", kind==='in'?tr('invoices or debit vouchers'):tr('invoices or credit vouchers'), docCur)}</div>:(
        <table className="tx-alloc-tbl">
          <thead><tr><th/><th>{tr("Document")}</th><th>{tr("Date")}</th><th className="tar">{tr("Total")}</th><th className="tar">{tr("Outstanding")}</th><th className="tar">{tr("This payment")}</th></tr></thead>
          <tbody>{openDocs.map(o=>(
            <tr key={o.type+o.d.id} className={o.mine?'on':''}>
              <td><input type="checkbox" checked={!!o.mine} onChange={()=>toggleDoc(o)} aria-label={tr('Settle ')+o.d.number}/></td>
              <td style={{fontWeight:600}}>{o.d.number||'—'}{o.d.status==='draft'&&<span className="tx-draft">{tr("Draft")}</span>}{o.type==='jrn'&&<span className="tx-draft">{o.d.kind==='debit'?tr('Debit Voucher'):tr('Credit Voucher')}</span>}{o.d.expense&&<span className="tx-draft">{tr('Expense')}</span>}</td>
              <td style={{color:'var(--g500)'}}>{fmtD(o.d.date)||'—'}</td>
              <td className="tar">{curFmt(docCur,o.total)}</td>
              <td className="tar">{curFmt(docCur,o.remaining)}</td>
              <td className="tar">{o.mine?<input type="number" value={o.mine.amount} onChange={x=>setAllocAmt(o,x.target.value)} className="fi tx-alloc-in" min="0" step=".01"/>:<span style={{color:'var(--g300)'}}>—</span>}</td>
            </tr>))}</tbody>
        </table>)}
        {allocs.length>0&&<div className={`tx-alloc-sum${allocTotal>payTarget+0.005?' over':''}`}>
          {tr("Allocated")} <strong>{curFmt(docCur,allocTotal)}</strong> {tr("of")} {curFmt(docCur,payTarget)}
          {allocTotal>payTarget+0.005?tr(' — more than the payment'):payTarget-allocTotal>0.005?tr(" · {0} on account", curFmt(docCur,r2(payTarget-allocTotal))):''}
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
function OffFxForm({fx:init,banks,cats,accountBalance,onSave,onCancel,onList,dirtyRef}){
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
    <FormHeader parent={'off_bank'} onBack={_handleCancel} onList={onList} title={<>{init.id?tr('Edit Currency Exchange'):tr('Currency Exchange')}</>}>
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
      {calculated!=null&&<div className="fx-calc">{fromSym}{fmt(+f.sold)} × {fxRateStr(f.rate)}{+f.fee?tr(" − {0}{1} fee", toSym, fmt(+f.fee)):''} = <strong>{toSym}{fmt(calculated)}</strong>
        {mismatch&&<span className="fx-warn"> {tr("· Amount In differs from this — check it against the statement")}</span>}
      </div>}
      {/* With a GBP account on either side the pounds are known; between two other currencies the reports need a rate */}
      {from&&to&&fromCur!==HOME_CUR&&toCur!==HOME_CUR&&<div className="fg g2" style={{marginTop:12}}>
        <GbpRateField cur={fromCur} date={f.date} amount={+f.sold||0} rate={f.gbpRate} src={f.gbpRateSrc} onChange={(r,src)=>setF(d=>({...d,gbpRate:r,gbpRateSrc:src}))}/>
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

// ==========================
// VOUCHERS
// ==========================
function OffJrnList({jrn,bankTx,onEdit,onDelete,onDeleteMany}){
  const[q,setQ]=useState('');
  const[kindF,setKindF]=useState('');
  const[fy,setFy]=useState('');
  const{sort,onSort}=useSort();
  const {pg,ps,setPg,setPs}=usePagination(q+'|'+kindF+'|'+fy+JSON.stringify(sort));
  const paid=allocatedByDoc(bankTx);
  const open=j=>j.contactId?r2(jrnTotal(j)-(paid[docKey('jrn',j.id)]||0)):0;
  const ql=q.trim().toLowerCase();
  const kindLbl=k=>k==='debit'?tr('Debit Voucher'):tr('Credit Voucher');
  const rows=sortRows([...jrn].reverse().filter(j=>(!kindF||(j.kind||'credit')===kindF)&&inFy(j.date,fy)&&(!ql||[j.number,j.contactName,j.notes,...(j.lines||[]).map(l=>(l.category||'')+' '+(l.desc||''))].some(x=>(x||'').toLowerCase().includes(ql)))),sort,
    {date:j=>j.date,fy:j=>j.date,no:j=>j.number,kind:j=>j.kind,contact:j=>j.contactName,amount:jrnTotal,open});
  const exportRows=list=>exportExcel([['Date','Financial Year','Number','Type','Contact','Expense','Description','Currency','Amount'],
    ...list.flatMap(j=>(j.lines||[]).map(l=>[j.date||'',fyLabel(j.date),j.number||'',j.kind==='debit'?'Debit Voucher':'Credit Voucher',j.contactName||'',l.category||'',l.desc||'',j.currency||'GBP',+l.amount||0]))],'vouchers');
  const bulk=useBulkSelect(rows.map(j=>j.id));
  const picked=rows.filter(j=>bulk.has(j.id));
  const bulkDelete=()=>askGlobalConfirm(tr('Delete {0} selected documents?',picked.length),{confirmLabel:tr('Delete'),cancelLabel:tr('Cancel')}).then(ok=>{
    if(!ok)return;onDeleteMany(new Set(picked.map(j=>j.id)));bulk.clear();
  });
  return(<div className="content">
    <ListTools q={q} onQ={setQ} placeholder={tr("Search...")} active={[kindF,fy].filter(Boolean).length} onClear={()=>{setKindF('');setFy('');}} onExport={()=>exportRows(rows)}>
      <FyFilter value={fy} onChange={setFy} dates={jrn.map(j=>j.date)}/>
      <FilterField label={tr("Type")}><select value={kindF} onChange={e=>setKindF(e.target.value)}><option value="">{tr("All types")}</option><option value="credit">{tr("Credit Voucher")}</option><option value="debit">{tr("Debit Voucher")}</option></select></FilterField>
    </ListTools>
    <BulkBar bulk={bulk}>
      <BulkBtn onClick={()=>exportRows(picked)}>{tr("Export selected")}</BulkBtn>
      <BulkBtn icon="trash" danger badge={picked.length} onClick={bulkDelete}>{tr("Delete")}</BulkBtn>
    </BulkBar>
    {rows.length===0?<div className="tcard"><div className="empty"><Ico n="clipboard" size={38}/><div className="empty-t">{jrn.length?tr('No items match the filter'):tr('No vouchers yet')}</div>
      {!jrn.length&&<div className="empty-s">{tr('A credit voucher records an amount we owe a contact (e.g. a monthly salary), a debit voucher an amount the contact owes us. Each line is booked to an expense.')}</div>}</div></div>:(
    <div className="tcard"><table className="dt dt-fit" data-grow="6">
      <thead><tr>
        <SelTh bulk={bulk}/>
        <SortTh k="date" sort={sort} onSort={onSort}>{tr("Date")}</SortTh>
        <SortTh k="fy" sort={sort} onSort={onSort}>{tr("Financial year")}</SortTh>
        <SortTh k="no" sort={sort} onSort={onSort}>{tr("No")}</SortTh>
        <SortTh k="kind" sort={sort} onSort={onSort}>{tr("Type")}</SortTh>
        <SortTh k="contact" sort={sort} onSort={onSort}>{tr("Contact")}</SortTh>
        <th>{tr("Expense")}</th>
        <SortTh k="amount" sort={sort} onSort={onSort} className="tar">{tr("Amount")}</SortTh>
        <SortTh k="open" sort={sort} onSort={onSort} className="tar">{tr("Outstanding")}</SortTh>
        <th>{tr("Actions")}</th>
      </tr></thead>
      <tbody>{rows.slice((pg-1)*ps,pg*ps).map(j=>{const o=open(j);const cats=[...new Set((j.lines||[]).map(l=>l.category).filter(Boolean))];return(
        <tr key={j.id} className={'ct-row'+(bulk.has(j.id)?' is-sel':'')} onClick={()=>onEdit(j)}>
          <SelTd bulk={bulk} id={j.id}/>
          <td style={{color:'var(--g500)',fontSize:12}}>{fmtD(j.date)||'—'}</td>
          <FyTd date={j.date}/>
          <td style={{fontWeight:600}}>{j.number||'—'}</td>
          <td><span className={`ct-kind ct-k-${j.kind==='debit'?'jdebit':'jcredit'}`}>{kindLbl(j.kind)}</span></td>
          <td>{j.contactId?(j.contactName||'—'):<span style={{color:'var(--g400)'}}>{tr("No contact")}</span>}</td>
          <td style={{color:'var(--g600)',fontSize:12}}>{cats.join(', ')||'—'}</td>
          <td className="tar" style={{fontWeight:600}}>{curFmt(j.currency||'GBP',jrnTotal(j))}</td>
          <td className="tar" style={{color:o>0.005?'var(--g800)':'var(--g400)'}}>{!j.contactId?'—':o>0.005?curFmt(j.currency||'GBP',o):tr('Settled')}</td>
          <td onClick={e=>e.stopPropagation()}><div className="aw">
            <button className="ab" onClick={()=>onEdit(j)} title={tr("Edit")} aria-label={tr("Edit")}><Ico n="edit"/></button>
            <button className="ab danger" onClick={()=>onDelete(j)} title={tr("Delete")} aria-label={tr("Delete")}><Ico n="trash"/></button>
          </div></td>
        </tr>);})}</tbody>
    </table><Pagination total={rows.length} page={pg} pageSize={ps} onPageChange={setPg} onPageSizeChange={v=>{setPs(v);setPg(1);}}/></div>)}
  </div>);
}

// Contacts listed first for a voucher: people we pay (employees, owners, expense payees) before trading contacts
const JRN_CONTACT_ORDER=['employee','owner','expense','supplier','both','customer'];
function OffJrnForm({jrn:init,contacts,cats,autoNumber,paid,onSave,onCancel,dirtyRef}){
  const[j,setJ]=useState(init);
  const s=(k,v)=>setJ(d=>({...d,[k]:v}));
  const _initStr=useRef(JSON.stringify(init));
  const _isDirty=()=>JSON.stringify(j)!==_initStr.current;
  const _handleCancel=()=>{if(_isDirty())askUnsaved().then(ok=>{if(ok)onCancel();});else onCancel();};
  if(dirtyRef)dirtyRef.current=_isDirty;
  const isDebit=j.kind==='debit';
  const lines=j.lines||[];
  const setLine=(id,k,v)=>setJ(d=>({...d,lines:d.lines.map(l=>l.id===id?{...l,[k]:v}:l)}));
  const addLine=()=>setJ(d=>({...d,lines:[...d.lines,{id:uid(),category:'',desc:'',amount:''}]}));
  const rmLine=id=>setJ(d=>({...d,lines:d.lines.filter(l=>l.id!==id)}));
  const total=jrnTotal(j);
  const groups=expGroups(cats);
  const cur=j.currency||'GBP';
  const contactGroups=JRN_CONTACT_ORDER.map(type=>({type,label:contactTypeLabel(type),
    list:contacts.filter(c=>(c.type||'customer')===type).sort((a,b)=>contactName(a).localeCompare(contactName(b)))})).filter(g=>g.list.length);
  const setContact=id=>{const c=contacts.find(x=>x.id===id);setJ(d=>({...d,contactId:id,contactName:c?contactName(c):''}));};
  const label=isDebit?tr('Debit Voucher'):tr('Credit Voucher');
  const trySave=()=>{
    if(!j.date){uiAlert(tr('Enter a valid date.'));return;}
    const used=lines.filter(l=>String(l.amount||'').trim()!==''||l.category||(l.desc||'').trim());
    if(!used.length||!used.some(l=>+l.amount>0)){uiAlert(tr('Enter at least one line with an amount.'));return;}
    if(used.some(l=>!(+l.amount>0))){uiAlert(tr('Every line needs an amount above zero.'));return;}
    if(used.some(l=>!l.category)){uiAlert(tr('Pick an expense for every line ({0} without one).',used.filter(l=>!l.category).length));return;}
    const t2=r2(used.reduce((a,l)=>a+(+l.amount||0),0));
    if(paid>t2+0.005){uiAlert(tr('{0} has already been paid against this voucher, so its total cannot be lower than that.',curFmt(cur,paid)));return;}
    onSave({...j,contactId:j.contactId||'',contactName:j.contactId?j.contactName:'',notes:toSentenceCase(j.notes||''),lines:used.map(l=>({...l,amount:r2(+l.amount),desc:toSentenceCase((l.desc||'').trim())}))});
  };
  return(<div className="content"><div className="fw">
    <FormHeader parent={'off_jrn'} onBack={_handleCancel} title={<>{j.id?tr("Edit {0}",label):tr("New {0}",label)}</>}>
      <Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn>
    </FormHeader>
    <div className="tx-kinds" role="radiogroup" aria-label={tr("Voucher type")}>
      {[['credit','tx-out','Credit Voucher','Books an expense; with a contact, we owe them (e.g. a salary).'],['debit','tx-in','Debit Voucher','Reduces an expense; with a contact, they owe us.']].map(([k,cls,l,h])=>(
        <button key={k} type="button" role="radio" aria-checked={(j.kind||'credit')===k} disabled={paid>0.005&&(j.kind||'credit')!==k}
          className={`tx-kind ${cls}${(j.kind||'credit')===k?' active':''}`} onClick={()=>s('kind',k)} title={paid>0.005?tr('Payments are allocated to this voucher, so its type stays.'):undefined}>
          <span className="tx-kind-l">{tr(l)}</span><span className="tx-kind-h">{tr(h)}</span>
        </button>))}
    </div>
    <div className="fc"><div className="fct">{tr("Details")}</div>
      <div className="fg g3">
        <Fld label={tr("No")}><input value={j.number||''} onChange={e=>s('number',e.target.value)} className="fi" readOnly={autoNumber} placeholder={!autoNumber?tr('Type the document number'):''} style={{fontFamily:'monospace',fontWeight:700}}/></Fld>
        <Fld label={tr("Date")}><input type="date" value={j.date||''} onChange={e=>s('date',e.target.value)} className="fi"/></Fld>
        <Fld label={tr("Currency")}><select value={cur} onChange={e=>s('currency',e.target.value)} className="fi" disabled={paid>0.005}>{Object.entries(CURR).map(([c,sy])=><option key={c} value={c}>{c} ({sy})</option>)}</select></Fld>
      </div>
      <div className="fg g2" style={{marginTop:12}}>
        <Fld label={tr("Voucher contact")}>
          <select value={j.contactId||''} onChange={e=>setContact(e.target.value)} className="fi" disabled={paid>0.005}>
            <option value="">{tr("— No contact (expense only) —")}</option>
            {contactGroups.map(g=><optgroup key={g.type} label={g.label}>{g.list.map(c=><option key={c.id} value={c.id}>{contactName(c)}</option>)}</optgroup>)}
            {j.contactId&&!contacts.some(c=>c.id===j.contactId)&&<option value={j.contactId}>{tr("{0} (deleted)",j.contactName)}</option>}
          </select>
          {!j.contactId&&<div className="fx-hint" style={{marginTop:6}}>{tr("Booked to the expense only, e.g. a year-end adjustment: no contact or bank balance changes and nothing is left to pay.")}</div>}
        </Fld>
        {cur!==HOME_CUR&&<GbpRateField cur={cur} date={j.date} amount={total} rate={j.gbpRate} src={j.gbpRateSrc} onChange={(r,src)=>setJ(d=>({...d,gbpRate:r,gbpRateSrc:src}))}/>}
      </div>
    </div>
    <div className="fc"><div className="fct">{tr("Lines")}</div>
      <div className="iw"><table className="ie">
        <thead><tr><th style={{width:'34%'}}>{tr("Expense")}</th><th>{tr("Description")}</th><th style={{width:'18%',textAlign:'right'}}>{tr("Amount")}</th><th style={{width:'4%'}}/></tr></thead>
        <tbody>{lines.map(l=><tr key={l.id}>
          <td><select className="ie-exp" value={l.category||''} onChange={e=>setLine(l.id,'category',e.target.value)} aria-label={tr("Expense")} style={{width:'100%',color:l.category?'var(--g800)':'var(--g400)'}}>
            <option value="">{tr("— Select expense —")}</option>
            {groups.map((g,gi)=>g.label?<optgroup key={gi} label={g.label}>{g.names.map(n=><option key={n} value={n}>{n}</option>)}</optgroup>:g.names.map(n=><option key={n} value={n}>{n}</option>))}
            {l.category&&!groups.some(g=>g.names.includes(l.category))&&<option value={l.category}>{tr("{0} (deleted)",l.category)}</option>}
          </select></td>
          <td><input value={l.desc||''} onChange={e=>setLine(l.id,'desc',e.target.value)} placeholder={tr("e.g. Director salary for March")}/></td>
          <td><input type="number" value={l.amount} onChange={e=>setLine(l.id,'amount',e.target.value)} min="0" step=".01" placeholder="0.00" style={{textAlign:'right'}}/></td>
          <td style={{textAlign:'center'}}>{lines.length>1&&<button className="dlb" onClick={()=>rmLine(l.id)} aria-label={tr("Remove")}>×</button>}</td>
        </tr>)}</tbody>
      </table></div>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
        <Btn v="bgh bsm" onClick={addLine}><Ico n="plus"/>{tr("Add Line")}</Btn>
        <div className="totbox"><span className="totlbl">{tr("Total")}</span><span className="totamt">{curFmt(cur,total)}</span></div>
      </div>
      {paid>0.005&&<div className="fx-hint" style={{marginTop:8}}>{tr('{0} has been paid against this voucher.',curFmt(cur,paid))}</div>}
    </div>
    <div className="fc"><div className="fct">{tr("Notes")}</div>
      <Fld label={tr("Notes")}><textarea value={j.notes||''} onChange={e=>s('notes',e.target.value)} rows={2} className="fi"/></Fld>
    </div>
    <div className="fact"><Btn v="bgh bsm" onClick={_handleCancel}>{tr("Cancel")}</Btn><Btn v="bp bsm" onClick={trySave}>{tr("Save")}</Btn></div>
  </div></div>);
}

// ==========================
// LEDGERS
// ==========================
// Everything that counts as income or expense, once each, in pounds:
//   sales invoice (not draft / cancelled)          credit  Income: Sales                          SIN
//   received invoice (not cancelled)               debit   Cost of sales: Purchases               PIN
//   expense invoice (not cancelled), per line      debit   the line's expense category            PIN
//   credit voucher, per line                       debit   the line's expense category            JRN
//   debit voucher, per line                        credit  the line's expense category            JRN
//   bank expense row (also payment / exchange fee) debit   its expense category                   PAY
//   bank income row                                credit  its income category                    REC
// Money in / out with a contact only settles what is owed, and currency exchanges and opening balances move money
// between accounts: none of them is income or expense. Exchange differences are not worked out automatically; they
// are booked by hand (a bank expense row or the exchange-difference fee of a payment).
// Entry: {id, date, ref, details, account:{key, section:'inc'|'cos'|'exp', name}, gbp (+ debit / − credit; null when a
// rate is missing), cur, amount (same sign, in the record's currency), src:{type, id}}
// 'div' (equity dividends) is not income or expense: it is listed under the profit and loss account in the Ledgers
// Report and lowers the balance carried forward, but stays out of the Profit and Loss Account statement
const LEDGER_SECTIONS=[['inc','Income'],['cos','Cost of sales'],['exp','Expenses'],['tax','Taxation'],['div','Profit and loss account']];
const CAT_SECTIONS=['cos','tax','div'];
// A direct row (expense / income) of the bank, as the bank form saves it; older rows without a kind count as one
// when they carry a category and settle nothing for a contact
const txKindOf=t=>t.kind||(t.category&&!t.linkedDoc&&!t.contactId&&!(t.allocations&&t.allocations.length)?(t.type==='out'?'expense':'income'):(t.type||'in'));
const ledgerEntries=({inv,rec,jrn,bankTx,banks,expCats,pfx={}})=>{
  const out=[];
  // Reference as on the report: type code + number, without our own number prefix (INV-000123 → SIN 000123)
  const refOf=(code,num,own)=>{let n=(num||'').trim();if(own&&n.toUpperCase().startsWith(own.toUpperCase()+'-'))n=n.slice(own.length+1);return n.toUpperCase().startsWith(code)?n:(code+' '+n).trim();};
  const byName={};(expCats||[]).forEach(c=>{byName[c.name]=c;});
  const sectionOf=name=>{const c=byName[name];if(!c)return'exp';const m=c.parentId?(expCats.find(x=>x.id===c.parentId)||c):c;const sec=c.section||m.section;return CAT_SECTIONS.includes(sec)?sec:'exp';};
  const expAcc=name=>{const sec=sectionOf(name);return{key:sec+':'+name,section:sec,name};};
  const incAcc=name=>({key:'inc:'+name,section:'inc',name});
  const push=(e,amount,cur,rate)=>{const g=toGbp(Math.abs(amount),cur,rate);out.push({...e,cur,amount:r2(amount),gbp:g==null?null:(amount<0?-g:g)});};
  const up=s=>(s||'').toUpperCase();
  inv.filter(d=>d.status!=='draft'&&d.status!=='cancelled').forEach(d=>{
    const party=(d.client&&d.client.name)||'';
    push({id:'si'+d.id,date:d.date||'',ref:refOf('SIN',d.number,pfx.inv||'INV'),details:up(party),account:incAcc('Sales'),src:{type:'invoice',id:d.id}},-docTotal(d),d.currency||HOME_CUR,d.gbpRate);
  });
  rec.filter(d=>d.status!=='cancelled').forEach(d=>{
    const base={date:d.date||'',ref:refOf('PIN',d.number),src:{type:'received',id:d.id}};
    if(!d.expense){
      const first=(d.items||[]).map(i=>i.desc||i.item).find(Boolean);
      push({...base,id:'pi'+d.id,details:up(d.supplier)+(first?' - '+first:''),account:{key:'cos:Purchases',section:'cos',name:'Purchases'}},docTotal(d),d.currency||HOME_CUR,d.gbpRate);
      return;
    }
    (d.items||[]).forEach((i,k)=>{const a=lt(i);if(Math.abs(a)<0.005)return;
      push({...base,id:'pe'+d.id+'_'+k,details:up(d.supplier)+((i.desc||i.item)?' - '+(i.desc||i.item):''),account:expAcc(i.category||'Uncategorised')},a,d.currency||HOME_CUR,d.gbpRate);});
  });
  (jrn||[]).forEach(j=>(j.lines||[]).forEach((l,k)=>{const a=+l.amount||0;if(!a)return;
    push({id:'jr'+j.id+'_'+k,date:j.date||'',ref:refOf('JRN',j.number,pfx.jrn||'JRN'),details:[j.contactId?up(j.contactName):'',l.desc||j.notes||''].filter(Boolean).join(' - '),account:expAcc(l.category||'Uncategorised'),src:{type:'jrn',id:j.id}},j.kind==='debit'?-a:a,j.currency||HOME_CUR,j.gbpRate);}));
  bankTx.forEach(t=>{
    const k=txKindOf(t);
    if(t.fx&&t.fxLeg!=='fee')return;
    if(k!=='expense'&&k!=='income')return;
    const cur=accCurOf(t.accountId,banks);
    const details=t.description||t.contactName||t.category||'';
    if(k==='expense')push({id:'tx'+t.id,date:t.date||'',ref:('PAY '+(t.reference||'')).trim(),details,account:expAcc(t.category||'Uncategorised'),src:{type:'tx',id:t.id}},+t.amount||0,cur,t.gbpRate);
    else push({id:'tx'+t.id,date:t.date||'',ref:('REC '+(t.reference||'')).trim(),details,account:incAcc(t.category||'Uncategorised'),src:{type:'tx',id:t.id}},-(+t.amount||0),cur,t.gbpRate);
  });
  return out;
};
// UK financial year: 1 March to the last day of February
const fyStartOf=date=>{const[y,m]=(date||td()).split('-').map(Number);return `${m>=3?y:y-1}-03-01`;};
const fyEndOf=start=>{const y=+start.slice(0,4)+1;const leap=(y%4===0&&y%100!==0)||y%400===0;return `${y}-02-${leap?29:28}`;};
// Financial year column / filter on the lists that feed the reports: "2024/25" for 15/02/2025, the same years as the reports
const fyLabel=date=>{if(!date)return '';const y=+fyStartOf(date).slice(0,4);return `${y}/${String(y+1).slice(2)}`;};
const inFy=(date,fy)=>!fy||(!!date&&fyStartOf(date)===fy);
function FyFilter({value,onChange,dates}){
  const years=[...new Set(dates.filter(Boolean).map(fyStartOf))].sort().reverse();
  return <FilterField label={tr("Financial year")}><select value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">{tr("All years")}</option>{years.map(y=><option key={y} value={y}>{fyLabel(y)}</option>)}
  </select></FilterField>;
}
const FyTd=({date})=><td style={{color:'var(--g500)',fontSize:12,whiteSpace:'nowrap'}}>{fyLabel(date)||'—'}</td>;
const dayBefore=d=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()-1);return x.toISOString().slice(0,10);};
const shortD=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(d||'');return m?`${m[3]}/${m[2]}/${m[1].slice(2)}`:(d||'');};

// Report language: the three accounting reports print in English (as the accountant's) or Turkish, whatever the app
// language is. The choice is shared by the three and remembered in this browser. Category names are the user's own
// and stay as entered; only the two built-in accounts (Sales, Purchases) are translated.
const RPT_TR={
  'Ledgers Report':'Muavin Defter Raporu','From {0} to {1}':'{0} – {1} dönemi','Account':'Hesap','Date':'Tarih','Reference':'Referans',
  'Details':'Açıklama','Debit':'Borç','Credit':'Alacak','Balance':'Bakiye','Balance brought forward':'Devreden bakiye',
  "Trf to 'Profit and loss account: Brought forward'":"'Kâr ve zarar: Devreden' hesabına aktarım",'Balance at {0}':'{0} itibarıyla bakiye',
  'Profit and loss account: Brought forward':'Kâr ve zarar: Devreden','Balance before year end transfers to this account':'Yıl sonu aktarımları öncesi bakiye',
  'Total':'Toplam','Sales':'Satışlar','Purchases':'Alışlar',
  'Profit And Loss Account':'Gelir Tablosu','For the year ended {0}':'{0} tarihinde sona eren yıl','Net (loss)/profit':'Net (zarar)/kâr',
  'Gross profit':'Brüt kâr','Total {0}':'Toplam {0}',
  'STATEMENT OF FINANCIAL POSITION':'BİLANÇO','AS AT {0}':'{0} TARİHİ İTİBARIYLA','Notes':'Dipnot','Current assets':'Dönen varlıklar',
  'Debtors':'Alacaklar','Cash at bank and in hand':'Kasa ve bankalar','Creditors: amounts falling due within one year':'Kısa vadeli borçlar (bir yıl içinde ödenecek)',
  'Net current assets':'Net dönen varlıklar','Net assets':'Net varlıklar','Capital and reserves':'Sermaye ve yedekler',
  'Called up share capital':'Ödenmiş sermaye','Profit and loss account':'Geçmiş yıllar kâr/zararı',"Shareholders' funds":'Özkaynaklar',
  'NOTES TO THE ACCOUNTS':'DİPNOTLAR','Amounts falling due within one year':'Bir yıl içinde tahsil edilecek tutarlar',
  'Trade debtors':'Ticari alacaklar','Other debtors':'Diğer alacaklar','Trade creditors':'Ticari borçlar',
  'Taxes and social security':'Vergi ve SGK borçları','Other creditors':'Diğer borçlar',
};
// Section headings of the Ledgers Report and the Profit and Loss Account
const RPT_SEC_TR={inc:'Gelirler',cos:'Satışların Maliyeti',exp:'Giderler',tax:'Vergi',div:'Kâr ve zarar'};
const MONTHS_TR=['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
const rptL=lang=>(s,...a)=>{let t=lang==='tr'&&RPT_TR[s]||s;a.forEach((v,i)=>{t=t.split('{'+i+'}').join(v);});return t;};
const rptAcc=(lang,name)=>lang==='tr'&&(name==='Sales'||name==='Purchases')?RPT_TR[name]:name;
const rptUp=(lang,s)=>lang==='tr'?s.toLocaleUpperCase('tr-TR'):s.toUpperCase();
// Amounts: 2 decimals for the ledger, whole pounds in brackets for the statements
const rptMoney=lang=>v=>v.toLocaleString(lang==='tr'?'tr-TR':'en-GB',{minimumFractionDigits:2,maximumFractionDigits:2});
const rptWhole=lang=>v=>!v?'-':v<0?`(${Math.abs(v).toLocaleString(lang==='tr'?'tr-TR':'en-GB')})`:v.toLocaleString(lang==='tr'?'tr-TR':'en-GB');
const rptShortD=(lang,d)=>lang==='tr'?shortD(d).split('/').join('.'):shortD(d);
const useRptLang=()=>{
  const[lang,setLangS]=useState(()=>{try{return localStorage.getItem('off_rpt_lang')==='tr'?'tr':'en';}catch{return'en';}});
  const setLang=v=>{setLangS(v);try{localStorage.setItem('off_rpt_lang',v);}catch{}};
  return[lang,setLang];
};
function RptLangSwitch({lang,onChange}){
  return(<div className="rpt-lang" role="radiogroup" aria-label={tr("Report language")}>
    {[['en','EN'],['tr','TR']].map(([k,l])=><button key={k} type="button" role="radio" aria-checked={lang===k} className={lang===k?'on':''} onClick={()=>onChange(k)}>{l}</button>)}
  </div>);
}

function LedgersReport({co,inv,rec,jrn,bankTx,expCats,incomeCats,onOpening}){
  const banks=co.banks||[];
  const[lang,setLang]=useRptLang();const L=rptL(lang);const money=rptMoney(lang);const sd=d=>rptShortD(lang,d);
  const entries=ledgerEntries({inv,rec,jrn,bankTx,banks,expCats,pfx:{inv:co.invPfx,jrn:co.jrnPfx}});
  const thisFy=fyStartOf(td());
  const firstFy=entries.reduce((m,e)=>e.date&&fyStartOf(e.date)<m?fyStartOf(e.date):m,thisFy);
  const years=[];for(let y=+thisFy.slice(0,4);y>=+firstFy.slice(0,4);y--)years.push(`${y}-03-01`);
  const[period,setPeriod]=useState(()=>{try{return JSON.parse(localStorage.getItem('off_ledger_period'))||{fy:thisFy};}catch{return{fy:thisFy};}});
  const from=period.fy?period.fy:(period.from||thisFy);
  const to=period.fy?fyEndOf(period.fy):(period.to||fyEndOf(fyStartOf(from)));
  const setP=p=>{setPeriod(p);try{localStorage.setItem('off_ledger_period',JSON.stringify(p));}catch{}};
  const fy0=fyStartOf(from);
  const isFyEnd=to===fyEndOf(fyStartOf(to));
  const opening=co.plOpening||{};
  const[op,setOp]=useState({amount:opening.amount!=null?String(opening.amount):'',date:opening.date||''});
  const opChanged=String(op.amount)!==String(opening.amount!=null?opening.amount:'')||op.date!==(opening.date||'');

  const inRange=e=>e.date>=from&&e.date<=to;
  const missing=entries.filter(e=>e.gbp==null&&e.date>=fy0&&e.date<=to);
  const usable=entries.filter(e=>e.gbp!=null&&e.date);
  // Accounts with a balance brought forward (earlier in this financial year) or entries in the period
  const accounts={};
  // Corporation tax is left out of the year's accounts, as on the accountant's Ledgers Report: it shows in the Profit
  // and Loss Account and is part of the next year's balance brought forward
  usable.forEach(e=>{
    if(e.date<fy0||e.date>to||e.account.section==='tax')return;
    const a=accounts[e.account.key]||(accounts[e.account.key]={...e.account,bf:0,rows:[]});
    if(e.date<from)a.bf=r2(a.bf+e.gbp);else a.rows.push(e);
  });
  const secOrder={inc:0,cos:1,exp:2,tax:3,div:4};
  const all=Object.values(accounts).filter(a=>a.rows.length||Math.abs(a.bf)>0.005)
    .sort((a,b)=>secOrder[a.section]-secOrder[b.section]||a.name.localeCompare(b.name));
  // Dividend accounts come after 'Profit and loss account: Brought forward', as on the accountant's report
  const list=all.filter(a=>a.section!=='div'),divList=all.filter(a=>a.section==='div');
  all.forEach(a=>{a.rows.sort((x,y)=>natCmp(x.date,y.date)||natCmp(x.ref,y.ref));let run=a.bf;a.rows.forEach(r=>{run=r2(run+r.gbp);r.bal=run;});a.close=run;});
  // Profit and loss brought forward: the opening amount entered for the time before this system, plus everything the
  // system holds from that date up to the start of this financial year
  // A year that starts before the opening date has only the records before it to go on
  const opDate=opening.date||'';
  const opApplies=!opDate||opDate<=fy0;
  const opAmt=opApplies?(+opening.amount||0):0;
  const plBf=r2(opAmt+usable.filter(e=>e.date<fy0&&(!opApplies||!opDate||e.date>=opDate)).reduce((s,e)=>s+e.gbp,0));
  const total=r2(plBf+all.reduce((s,a)=>s+a.close,0));
  const secName=k=>(LEDGER_SECTIONS.find(([s])=>s===k)||[])[1];
  const accTitle=a=>`${lang==='tr'?RPT_SEC_TR[a.section]:secName(a.section)}: ${rptAcc(lang,a.name)}`;
  const num=v=>v==null?'':<span className={v<-0.005?'lr-neg':''}>{(v<0?'-':'')+money(Math.abs(v))}</span>;
  const closeLabel=isFyEnd?L("Trf to 'Profit and loss account: Brought forward'"):L('Balance at {0}',sd(to));
  const exportRows=()=>{
    const rows=[[L('Account'),L('Date'),L('Reference'),L('Details'),L('Debit'),L('Credit'),L('Balance')]];
    const accRows=a=>{
      rows.push([accTitle(a),from,'',L('Balance brought forward'),'','',a.bf]);
      a.rows.forEach(r=>rows.push([accTitle(a),r.date,r.ref,r.details,r.gbp>0?r.gbp:'',r.gbp<0?-r.gbp:'',r.bal]));
      rows.push([accTitle(a),to,'',closeLabel,'','',a.close]);
    };
    list.forEach(accRows);
    rows.push([L('Profit and loss account: Brought forward'),from,'',L('Balance brought forward'),'','',plBf]);
    rows.push([L('Profit and loss account: Brought forward'),to,'',L('Balance before year end transfers to this account'),'','',plBf]);
    divList.forEach(accRows);
    rows.push([lang==='tr'?RPT_SEC_TR.div:'Profit and loss account',to,'',L('Total'),'','',total]);
    exportExcel(rows,`ledgers-${from}-${to}`);
  };
  const saveOpening=()=>{
    const amt=String(op.amount).trim();
    if(amt!==''&&isNaN(+amt)){uiAlert(tr('Enter a number for the amount.'));return;}
    onOpening(amt===''?null:{amount:r2(+amt),date:op.date||''});
  };
  return(<div className="content">
    <div className="tcard lr-tools no-print">
      <div className="lr-tools-row">
        <Fld label={tr("Financial year")}><select className="fi" value={period.fy||'custom'} onChange={e=>setP(e.target.value==='custom'?{from,to}:{fy:e.target.value})}>
          {years.map(y=><option key={y} value={y}>{shortD(y)} – {shortD(fyEndOf(y))}</option>)}
          <option value="custom">{tr("Custom dates")}</option>
        </select></Fld>
        {!period.fy&&<><Fld label={tr("From")}><input type="date" className="fi" value={from} onChange={e=>setP({from:e.target.value,to})}/></Fld>
          <Fld label={tr("To")}><input type="date" className="fi" value={to} onChange={e=>setP({from,to:e.target.value})}/></Fld></>}
        <div style={{flex:1}}/>
        <RptLangSwitch lang={lang} onChange={setLang}/>
        <Btn v="bex bsm" onClick={exportRows}><Ico n="export"/>{tr("Excel")}</Btn>
        <Btn v="bgh bsm" onClick={()=>window.print()}><Ico n="print"/>{tr("Print / PDF")}</Btn>
      </div>
      <div className="lr-tools-row lr-opening">
        <span className="lr-op-t">{tr("Profit and loss brought forward from before this system")}</span>
        <Fld label={tr("Amount (£)")}><input type="number" step=".01" className="fi" value={op.amount} onChange={e=>setOp(o=>({...o,amount:e.target.value}))} placeholder="-3990.28"/></Fld>
        <Fld label={tr("As of")}><input type="date" className="fi" value={op.date} onChange={e=>setOp(o=>({...o,date:e.target.value}))}/></Fld>
        <Btn v="bp bsm" disabled={!opChanged} onClick={saveOpening}>{tr("Save")}</Btn>
        <span className="fx-hint">{tr("A loss is entered as a negative amount, as on the report. Records dated before this date are left out of the brought-forward figure.")}</span>
      </div>
      {missing.length>0&&<div className="lr-warn"><Ico n="warn"/> {tr('{0} record(s) in this financial year have no GBP rate yet and are left out: {1}',missing.length,[...new Set(missing.map(e=>e.ref))].slice(0,8).join(', ')+(missing.length>8?'…':''))}</div>}
    </div>
    <div className="lr-sheet">
      <div className="lr-head"><div className="lr-co">{rptUp(lang,co.name||'Green Med Ltd')}</div><div>{L('Ledgers Report')}</div><div>{L('From {0} to {1}',sd(from),sd(to))}</div></div>
      <table className="lr-tbl">
        <thead><tr><th style={{width:'9%'}}>{L('Date')}</th><th style={{width:'15%'}}>{L('Reference')}</th><th>{L('Details')}</th><th className="tar" style={{width:'12%'}}>{L('Debit')}</th><th className="tar" style={{width:'12%'}}>{L('Credit')}</th><th className="tar" style={{width:'13%'}}>{L('Balance')}</th></tr></thead>
        {all.length===0&&<tbody><tr><td colSpan={6}><div className="empty"><div className="empty-t">{tr("Nothing booked in this period")}</div></div></td></tr></tbody>}
        {(()=>{const accBody=a=><tbody key={a.key} className="lr-acc">
          <tr className="lr-acc-h"><td colSpan={6}>{accTitle(a)}</td></tr>
          <tr><td>{sd(from)}</td><td/><td>{L('Balance brought forward')}</td><td/><td/><td className="tar">{num(a.bf)}</td></tr>
          {a.rows.map(r=><tr key={r.id}>
            <td>{sd(r.date)}</td><td>{r.ref}</td><td className="lr-det" title={r.details}>{r.details}</td>
            <td className="tar">{r.gbp>0?money(r.gbp):''}</td><td className="tar lr-neg">{r.gbp<0?money(-r.gbp):''}</td><td className="tar">{num(r.bal)}</td>
          </tr>)}
          <tr className="lr-close"><td>{sd(to)}</td><td/><td>{closeLabel}</td><td/><td/><td className="tar"><span className="lr-total">{num(a.close)}</span></td></tr>
        </tbody>;return<>
        {list.map(accBody)}
        <tbody className="lr-acc">
          <tr className="lr-acc-h"><td colSpan={6}>{L('Profit and loss account: Brought forward')}</td></tr>
          <tr><td>{sd(from)}</td><td/><td>{L('Balance brought forward')}</td><td/><td/><td className="tar">{num(plBf)}</td></tr>
          <tr className="lr-close"><td>{sd(to)}</td><td/><td>{L('Balance before year end transfers to this account')}</td><td/><td/><td className="tar"><span className="lr-total">{num(plBf)}</span></td></tr>
        </tbody>
        {divList.map(accBody)}
        <tbody className="lr-acc">
          <tr className="lr-close"><td>{sd(to)}</td><td/><td style={{fontWeight:600}}>{L('Total')}</td><td/><td/><td className="tar"><span className="lr-total">{num(total)}</span></td></tr>
        </tbody></>;})()}
      </table>
    </div>
  </div>);
}

// Profit and Loss Account for a UK financial year, with the year before alongside, laid out like the accountant's
// statement: one line per ledger account in whole pounds (credit positive, debit in brackets). Totals are rounded from
// the exact amounts, as the accountant's statements do (so a column can be a pound off its rounded lines). Same
// entries as the Ledgers Report.
// Statement of Financial Position at a financial year end, laid out like the accounts filed at Companies House
// (statement + notes for debtors and creditors), whole pounds. Built from what the system holds:
//   Debtors / Creditors  each contact's balance on that date (invoices, vouchers and the payments made against them,
//                        in pounds at each record's rate): HMRC (the contact on corporation tax vouchers) under taxes
//                        and social security, the director (owner contacts) under other debtors / creditors, everyone
//                        else under trade debtors / creditors
//   Cash at bank         the company's bank accounts; an account marked as paid by the director is his money and is
//                        shown under other creditors instead
//   Profit and loss      the opening amount plus every booked entry up to that date (tax and dividends included)
// Net assets and shareholders' funds only agree once every receipt and payment is in the system and matched.
function FinancialPositionReport({co,inv,rec,jrn,bankTx,expCats,contacts}){
  const banks=co.banks||[];
  const[lang,setLang]=useRptLang();const L=rptL(lang);
  const entries=ledgerEntries({inv,rec,jrn,bankTx,banks,expCats,pfx:{inv:co.invPfx,jrn:co.jrnPfx}});
  const thisFy=fyStartOf(td());
  const firstFy=entries.reduce((m,e)=>e.date&&fyStartOf(e.date)<m?fyStartOf(e.date):m,thisFy);
  const years=[];for(let y=+thisFy.slice(0,4);y>=+firstFy.slice(0,4);y--)years.push(`${y}-03-01`);
  const[fy,setFyS]=useState(()=>{try{const v=localStorage.getItem('off_bs_fy');return v&&/^\d{4}-03-01$/.test(v)?v:years[1]||thisFy;}catch{return years[1]||thisFy;}});
  const setFy=v=>{setFyS(v);try{localStorage.setItem('off_bs_fy',v);}catch{}};
  const D=fyEndOf(fy);
  // Pounds of a bank row (the account's currency at the row's rate)
  const rowGbp=t=>txGbp(t,banks);
  // Contacts' balances in pounds on D (+ = they owe us)
  const taxCats=new Set((expCats||[]).filter(c=>c.section==='tax'||(c.parentId&&((expCats.find(m=>m.id===c.parentId)||{}).section==='tax'))).map(c=>c.name));
  const hmrcIds=new Set((jrn||[]).filter(j=>j.contactId&&(j.lines||[]).some(l=>taxCats.has(l.category))).map(j=>j.contactId));
  const groups={tradeDeb:0,otherDeb:0,tradeCred:0,tax:0,otherCred:0};
  const missing=[];
  (contacts||[]).forEach(c=>{
    const{entries:ce}=contactLedger(c,{inv,rec,jrn,bankTx,banks});
    let bal=0;
    ce.forEach(e=>{
      if(!e.date||e.date>D)return;
      let g;
      if(e.doc){const rate=e.doc.gbpRate;g=toGbp(Math.abs(e.amount),e.cur,rate);}
      else if(e.tx){const acc=rowGbp(e.tx);g=acc==null?null:(e.tx.xpay&&+e.tx.xpay.amount?Math.abs(e.amount)/ +e.tx.xpay.amount*acc:acc);}
      if(g==null){missing.push(e.ref||e.desc);return;}
      bal+=e.amount<0?-g:g;
    });
    bal=r2(bal);if(Math.abs(bal)<0.005)return;
    if(hmrcIds.has(c.id)){groups.tax-=bal;return;}
    if((c.type||'customer')==='owner'){if(bal>0)groups.otherDeb+=bal;else groups.otherCred-=bal;return;}
    if(bal>0)groups.tradeDeb+=bal;else groups.tradeCred-=bal;
  });
  // Bank accounts on D
  let cash=0;
  banks.forEach(b=>{
    let bal=b.openingBalanceDate&&b.openingBalanceDate<=D?(toGbp(+b.openingBalance||0,b.currency||HOME_CUR,b.openingGbpRate)||0):0;
    bankTx.forEach(t=>{if(t.accountId!==b.id||!t.date||t.date>D)return;const g=rowGbp(t);if(g==null){missing.push(t.description||t.date);return;}bal+=t.type==='out'?-g:g;});
    if(b.directorAccount){groups.otherCred-=bal;}else cash+=bal;
  });
  // Profit and loss account (a credit balance is a profit, shown positive)
  const opening=co.plOpening||{};const opDate=opening.date||'';
  // On the day before the opening date the balance is the opening amount itself; earlier years have no figure to go on
  const pl=opDate&&D===dayBefore(opDate)?-r2(+opening.amount||0)
    :-r2((opDate&&opDate<=D?(+opening.amount||0):0)+entries.filter(e=>e.gbp!=null&&e.date&&e.date<=D&&(!opDate||opDate>D||e.date>=opDate)).reduce((s,e)=>s+e.gbp,0));
  const share=co.shareCapital!=null?+co.shareCapital:1;
  const R=roundGbp;
  const deb=R(groups.tradeDeb)+R(groups.otherDeb),cashR=R(cash),cur=deb+cashR;
  const credLines=[['Trade creditors',R(groups.tradeCred)],['Taxes and social security',R(groups.tax)],['Other creditors',R(groups.otherCred)]].filter(([,v])=>v);
  const cred=credLines.reduce((s,[,v])=>s+v,0);
  const net=cur-cred;
  const plR=R(pl),funds=share+plR;
  const debLines=[['Trade debtors',R(groups.tradeDeb)],['Other debtors',R(groups.otherDeb)]].filter(([,v])=>v);
  const n=rptWhole(lang);
  const yr=D.slice(0,4);
  const exportRows=()=>exportExcel([['',`${yr} £`],[L('Debtors'),deb],[L('Cash at bank and in hand'),cashR],[L('Creditors: amounts falling due within one year'),-cred],[L('Net current assets'),net],[L('Net assets'),net],
    [L('Called up share capital'),share],[L('Profit and loss account'),plR],[L("Shareholders' funds"),funds],[],
    ...debLines.map(([l,v])=>[L('Debtors')+': '+L(l),v]),...credLines.map(([l,v])=>[L('Creditors: amounts falling due within one year')+': '+L(l),v])],`financial-position-${D}`);
  return(<div className="content">
    <div className="tcard lr-tools no-print">
      <div className="lr-tools-row">
        <Fld label={tr("Financial year")}><select className="fi" value={fy} onChange={e=>setFy(e.target.value)}>
          {years.map(y=><option key={y} value={y}>{shortD(y)} – {shortD(fyEndOf(y))}</option>)}
        </select></Fld>
        <div style={{flex:1}}/>
        <RptLangSwitch lang={lang} onChange={setLang}/>
        <Btn v="bex bsm" onClick={exportRows}><Ico n="export"/>{tr("Excel")}</Btn>
        <Btn v="bgh bsm" onClick={()=>window.print()}><Ico n="print"/>{tr("Print / PDF")}</Btn>
      </div>
      {net!==funds&&<div className="lr-warn"><Ico n="warn"/> {tr("Net assets ({0}) and shareholders' funds ({1}) differ by {2}: some receipts or payments are not in the system or not matched to their invoices yet.",n(net),n(funds),n(Math.abs(net-funds)))}</div>}
      {missing.length>0&&<div className="lr-warn"><Ico n="warn"/> {tr('{0} record(s) have no GBP rate yet and are left out.',missing.length)}</div>}
    </div>
    <div className="lr-sheet pl-sheet bs-sheet">
      <div className="lr-head bs-head"><div>{rptUp(lang,co.name||'Green Med Ltd')}</div><div>{L('STATEMENT OF FINANCIAL POSITION')}</div><div>{L('AS AT {0}',rptUp(lang,longD(D,lang)))}</div></div>
      <table className="bs-tbl">
        <colgroup><col/><col className="bs-c-note"/><col className="bs-c-n"/></colgroup>
        <thead><tr><th/><th className="tar">{L('Notes')}</th><th className="tar">{yr}<br/>£</th></tr></thead>
        <tbody>
          <tr className="bs-h"><td colSpan={3}>{L('Current assets')}</td></tr>
          {deb!==0&&<tr><td>{L('Debtors')}</td><td className="tar">4</td><td className="tar">{n(deb)}</td></tr>}
          <tr><td>{L('Cash at bank and in hand')}</td><td/><td className={'tar'+(deb!==0?' pl-u':'')}>{n(cashR)}</td></tr>
          {deb!==0&&<tr><td/><td/><td className="tar">{n(cur)}</td></tr>}
          <tr className="bs-h"><td>{L('Creditors: amounts falling due within one year')}</td><td className="tar">{deb!==0?5:4}</td><td className="tar pl-u">{n(-cred)}</td></tr>
          <tr className="bs-h"><td>{L('Net current assets')}</td><td/><td className="tar pl-u">{n(net)}</td></tr>
          <tr className="bs-h"><td>{L('Net assets')}</td><td/><td className="tar"><span className="bs-dbl">{n(net)}</span></td></tr>
          <tr className="bs-h"><td colSpan={3}>{L('Capital and reserves')}</td></tr>
          <tr><td>{L('Called up share capital')}</td><td/><td className="tar">{n(share)}</td></tr>
          <tr><td>{L('Profit and loss account')}</td><td/><td className="tar pl-u">{n(plR)}</td></tr>
          <tr className="bs-h"><td>{L("Shareholders' funds")}</td><td/><td className="tar"><span className="bs-dbl">{n(funds)}</span></td></tr>
        </tbody>
      </table>
      <div className="bs-notes-t">{L('NOTES TO THE ACCOUNTS')}</div>
      <table className="bs-tbl">
        <colgroup><col/><col className="bs-c-n"/></colgroup>
        {deb!==0&&<tbody>
          <tr className="bs-h"><td>4&nbsp;&nbsp;{L('Debtors')}</td><td className="tar bs-yr">{yr}<br/>£</td></tr>
          <tr className="bs-sub"><td>{L('Amounts falling due within one year')}</td><td/></tr>
          {debLines.map(([l,v],i)=><tr key={l}><td>{L(l)}</td><td className={'tar'+(i===debLines.length-1&&debLines.length>1?' pl-u':'')}>{n(v)}</td></tr>)}
          {debLines.length>1&&<tr><td/><td className="tar"><span className="bs-dbl">{n(deb)}</span></td></tr>}
        </tbody>}
        <tbody>
          <tr className="bs-h"><td>{deb!==0?5:4}&nbsp;&nbsp;{L('Creditors: amounts falling due within one year')}</td><td className="tar bs-yr">{yr}<br/>£</td></tr>
          {credLines.map(([l,v],i)=><tr key={l}><td>{L(l)}</td><td className={'tar'+(i===credLines.length-1&&credLines.length>1?' pl-u':'')}>{n(v)}</td></tr>)}
          <tr><td/><td className="tar"><span className="bs-dbl">{n(cred)}</span></td></tr>
        </tbody>
      </table>
    </div>
  </div>);
}

const MONTHS_EN=['January','February','March','April','May','June','July','August','September','October','November','December'];
const longD=(d,lang)=>{const[y,m,dd]=(d||'').split('-').map(Number);return y?`${dd} ${(lang==='tr'?MONTHS_TR:MONTHS_EN)[m-1]} ${y}`:'';};
const roundGbp=v=>{const r=Math.sign(v)*Math.round(Math.abs(v));return r||0;};
function ProfitLossReport({co,inv,rec,jrn,bankTx,expCats}){
  const banks=co.banks||[];
  const[lang,setLang]=useRptLang();const L=rptL(lang);
  const entries=ledgerEntries({inv,rec,jrn,bankTx,banks,expCats,pfx:{inv:co.invPfx,jrn:co.jrnPfx}});
  const thisFy=fyStartOf(td());
  const firstFy=entries.reduce((m,e)=>e.date&&fyStartOf(e.date)<m?fyStartOf(e.date):m,thisFy);
  const years=[];for(let y=+thisFy.slice(0,4);y>=+firstFy.slice(0,4);y--)years.push(`${y}-03-01`);
  const[fy,setFyS]=useState(()=>{try{const v=localStorage.getItem('off_pl_fy');return v&&/^\d{4}-03-01$/.test(v)?v:thisFy;}catch{return thisFy;}});
  const setFy=v=>{setFyS(v);try{localStorage.setItem('off_pl_fy',v);}catch{}};
  const prevFy=`${+fy.slice(0,4)-1}-03-01`;
  const periods=[fy,prevFy].map(start=>({start,end:fyEndOf(start),yr:fyEndOf(start).slice(0,4)}));
  const missing=entries.filter(e=>e.gbp==null&&e.date>=fy&&e.date<=periods[0].end);
  // Per section and account: the amount of each year (income positive, costs negative), rounded to whole pounds
  const acc={};
  entries.forEach(e=>{
    if(e.gbp==null||!e.date)return;
    const i=periods.findIndex(p=>e.date>=p.start&&e.date<=p.end);if(i<0)return;
    const sec=acc[e.account.section]||(acc[e.account.section]={});
    const a=sec[e.account.name]||(sec[e.account.name]=[0,0]);
    a[i]-=e.gbp;
  });
  const sections=LEDGER_SECTIONS.filter(([k])=>k!=='div').map(([k,label])=>{
    const rows=Object.entries(acc[k]||{}).map(([name,v])=>({name,exact:v,v:v.map(roundGbp)})).filter(r=>r.v[0]||r.v[1])
      .sort((a,b)=>a.name.localeCompare(b.name));
    const ex=[0,1].map(i=>Object.values(acc[k]||{}).reduce((s,v)=>s+v[i],0));
    return{k,label:lang==='tr'?RPT_SEC_TR[k]:label,rows,ex,tot:ex.map(roundGbp)};
  }).filter(s=>s.rows.length);
  const exOf=k=>(sections.find(s=>s.k===k)||{ex:[0,0]}).ex;
  const gross=[0,1].map(i=>roundGbp(exOf('inc')[i]+exOf('cos')[i]));
  const net=[0,1].map(i=>roundGbp(sections.reduce((s,x)=>s+x.ex[i],0)));
  const n=rptWhole(lang);
  const exportRows=()=>{
    const rows=[['','',`${periods[0].yr} £`,`${periods[1].yr} £`]];
    sections.forEach(s=>{
      s.rows.forEach((r,j)=>rows.push([j?'':s.label,rptAcc(lang,r.name),r.v[0],r.v[1]]));
      rows.push([L('Total {0}',s.label.toLocaleLowerCase(lang==='tr'?'tr-TR':'en-GB')),'',s.tot[0],s.tot[1]]);
      if(s.k==='cos')rows.push([L('Gross profit'),'',gross[0],gross[1]]);
    });
    rows.push([L('Net (loss)/profit'),'',net[0],net[1]]);
    exportExcel(rows,`profit-and-loss-${periods[0].end}`);
  };
  return(<div className="content">
    <div className="tcard lr-tools no-print">
      <div className="lr-tools-row">
        <Fld label={tr("Financial year")}><select className="fi" value={fy} onChange={e=>setFy(e.target.value)}>
          {years.map(y=><option key={y} value={y}>{shortD(y)} – {shortD(fyEndOf(y))}</option>)}
        </select></Fld>
        <span className="fx-hint pl-hint">{tr("Compared with the financial year before. Whole pounds; costs in brackets.")}</span>
        <div style={{flex:1}}/>
        <RptLangSwitch lang={lang} onChange={setLang}/>
        <Btn v="bex bsm" onClick={exportRows}><Ico n="export"/>{tr("Excel")}</Btn>
        <Btn v="bgh bsm" onClick={()=>window.print()}><Ico n="print"/>{tr("Print / PDF")}</Btn>
      </div>
      {missing.length>0&&<div className="lr-warn"><Ico n="warn"/> {tr('{0} record(s) in this financial year have no GBP rate yet and are left out: {1}',missing.length,[...new Set(missing.map(e=>e.ref))].slice(0,8).join(', ')+(missing.length>8?'…':''))}</div>}
    </div>
    <div className="lr-sheet pl-sheet">
      <div className="lr-head"><div className="lr-co">{rptUp(lang,co.name||'Green Med Ltd')}</div><div>{L('Profit And Loss Account')}</div><div>{L('For the year ended {0}',longD(periods[0].end,lang))}</div></div>
      <table className="pl-tbl">
        <colgroup><col className="pl-c-sec"/><col/><col className="pl-c-n"/><col className="pl-c-n"/><col className="pl-c-gap"/><col className="pl-c-n"/><col className="pl-c-n"/></colgroup>
        <thead><tr><th/><th/><th/><th className="tar">{periods[0].yr}<br/>£</th><th/><th/><th className="tar">{periods[1].yr}<br/>£</th></tr></thead>
        {sections.length===0&&<tbody><tr><td colSpan={7}><div className="empty"><div className="empty-t">{tr("Nothing booked in this period")}</div></div></td></tr></tbody>}
        {sections.map(s=><tbody key={s.k} className="pl-sec">
          {s.rows.map((r,j)=>{const last=j===s.rows.length-1;return(<tr key={r.name}>
            <td>{j?'':s.label}</td><td>{rptAcc(lang,r.name)}</td>
            <td className={'tar'+(last?' pl-u':'')}>{n(r.v[0])}</td><td/><td/>
            <td className={'tar'+(last?' pl-u':'')}>{n(r.v[1])}</td><td/>
          </tr>);})}
          <tr className="pl-tot"><td/><td/><td/><td className={'tar'+(s.k==='cos'?' pl-u':'')}>{n(s.tot[0])}</td><td/><td/><td className={'tar'+(s.k==='cos'?' pl-u':'')}>{n(s.tot[1])}</td></tr>
          {s.k==='cos'&&<tr><td/><td/><td/><td className="tar">{n(gross[0])}</td><td/><td/><td className="tar">{n(gross[1])}</td></tr>}
        </tbody>)}
        {sections.length>0&&<tbody><tr className="pl-net">
          <td colSpan={2}>{L('Net (loss)/profit')}</td><td/><td className="tar"><span className="pl-dbl">{n(net[0])}</span></td><td/><td/><td className="tar"><span className="pl-dbl">{n(net[1])}</span></td>
        </tr></tbody>}
      </table>
    </div>
  </div>);
}
