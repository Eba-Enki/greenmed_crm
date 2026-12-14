

// Arial Font Loader for jsPDF (uses embedded base64)
const loadArialFonts = (pdf) => {
  try {
    // Add fonts to jsPDF with Identity-H encoding for Turkish characters
    pdf.addFileToVFS('Arial-Regular.ttf', ARIAL_REGULAR_BASE64);
    pdf.addFont('Arial-Regular.ttf', 'Arial', 'normal', 'Identity-H');
    
    pdf.addFileToVFS('Arial-Bold.ttf', ARIAL_BOLD_BASE64);
    pdf.addFont('Arial-Bold.ttf', 'Arial', 'bold', 'Identity-H');
    
    // Set default font
    pdf.setFont('Arial', 'normal');
    
    return true;
  } catch (e) {
    console.error('Arial font loading FAILED:', e);
    throw new Error('Failed to load embedded Arial fonts: ' + e.message);
  }
};

// Rasterize an SVG data URL to a high-res PNG data URL (jsPDF can't embed SVG directly)
const svgToPngDataUrl=(svgDataUrl,wmm,hmm,dpi=600)=>new Promise((resolve,reject)=>{
  const img=new Image();
  img.onload=()=>{
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(wmm*dpi/25.4);
    canvas.height=Math.round(hmm*dpi/25.4);
    const ctx=canvas.getContext('2d');
    ctx.drawImage(img,0,0,canvas.width,canvas.height);
    resolve(canvas.toDataURL('image/png'));
  };
  img.onerror=reject;
  img.src=svgDataUrl;
});

// Standard Template Builder (jsPDF Vectorial with Arial Font)
// Bank printed on Sales & Procurement quotations/invoices: the account picked on the document (if it is in the
// document's currency), else the default — or first — account in that currency, else the overall default account
// bankId 'none': no bank details on the PDF (sales quotations can leave the bank out)
const docBank=(doc,co)=>{
  if(doc.bankId==='none')return{};
  const banks=(co&&co.banks)||[];
  const cur=doc.currency||'GBP';
  const same=banks.filter(b=>(b.currency||'GBP')===cur);
  return same.find(b=>b.id===doc.bankId)||same.find(b=>b.isDefault)||same[0]||banks.find(b=>b.isDefault)||banks[0]||{};
};

// Sales & Procurement letterhead: horizontal logo, company lines, big two-line title (top right),
// date/number, then Bill To and Ship To side by side between green rules. Returns the y where the table starts.
let horizontalLogoPng=null;
const loadHorizontalLogo=async()=>{
  if(horizontalLogoPng)return horizontalLogoPng;
  const svg=await (await fetch('brand_assets/logo/logo_horizontal.svg')).text();
  // The file has wide empty margins; crop the view box to the artwork (x 8.6–93.6, y 9.2–28.1)
  const cropped=svg.replace(/viewBox="[^"]*"/,'viewBox="8.6 9.2 85 18.9" width="850" height="189"');
  horizontalLogoPng=await svgToPngDataUrl('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(cropped),52,52*18.9/85);
  return horizontalLogoPng;
};

const drawModernHeader=async(pdf,ctx)=>{
  const{doc,co,typeTitle,isInv,isPO,isPQ,isSalesQuote,fixText,borderWidth,billLabel,bill,ship}=ctx;
  const L=12.025,R=198.025;
  const GREEN=[150,194,112];  // --gm-300, the light brand green

  // Title on two lines (first word, then the rest), right-aligned in the top-right corner
  const words=typeTitle.split(' ');
  const tLines=[words[0],words.slice(1).join(' ')].filter(Boolean);
  pdf.setTextColor(17,17,17);
  pdf.setFont('Arial','bold');
  let fs=20;
  const fits=()=>{pdf.setFontSize(fs);return tLines.every(t=>pdf.getTextWidth(t)<=80);};
  while(!fits()&&fs>12)fs-=0.5;
  tLines.forEach((t,i)=>pdf.text(t,R,[22,30.5][i],{align:'right'}));

  // Logo
  try{pdf.addImage(await loadHorizontalLogo(),'PNG',L,21,52,52*18.9/85);}catch(e){console.error('Logo error:',e);}

  // Company lines: bold label + value; empty ones are left out
  const info=[
    ['Address',addrCase((co.address||'').split('\n').map(s=>s.trim()).filter(Boolean).join(', '))],
    ['Phone',co.phone||''],
    ['UTR',co.utr||''],
  ].filter(([,v])=>String(v).trim());
  pdf.setFontSize(9);
  let iy=42;
  info.forEach(([label,val])=>{
    pdf.setFont('Arial','bold');
    const lw=pdf.getTextWidth(label+': ');
    pdf.text(label+':',L,iy);
    pdf.setFont('Arial','normal');
    const lines=pdf.splitTextToSize(fixText(val),140-lw); // ends before the date block
    lines.forEach((t,k)=>pdf.text(t,L+lw,iy+k*4.6));
    iy+=lines.length*4.6;
  });
  const infoEnd=iy-4.6;

  // Date / number block, right-aligned on the labels' colons
  const numLabel=isInv?'INVOICE NUMBER':isSalesQuote?'QUOTE NUMBER':isPO?'PO NUMBER':isPQ?'QUOTE NUMBER':'NUMBER';
  const meta=[['DATE',fmtD(doc.date||td())],[numLabel,doc.number||'']];
  if(isInv&&doc.quoteNum)meta.push(['PI NUMBER',doc.quoteNum]);
  if(isSalesQuote&&doc.validUntil)meta.push(['VALID UNTIL',fmtD(doc.validUntil)]);
  pdf.setFont('Arial','normal');
  pdf.setFontSize(9);
  const valW=Math.max(...meta.map(([,v])=>pdf.getTextWidth(fixText(v))));
  const colonX=R-valW-2.5;
  let my=50;
  meta.forEach(([label,val])=>{
    pdf.setFont('Arial','bold');
    pdf.text(label+' :',colonX,my,{align:'right'});
    pdf.setFont('Arial','normal');
    pdf.text(fixText(val),colonX+1.5,my);
    my+=4.8;
  });
  const metaEnd=my-4.8;

  // Bill To / Ship To between green rules — both always shown, even when empty
  const top=Math.max(infoEnd,metaEnd)+9;
  const colW=88;
  const block=(x,heading,p)=>{
    let y=top+6;
    pdf.setFont('Arial','bold');
    pdf.setFontSize(9);
    pdf.text(heading.toUpperCase(),x+1,y);
    y+=7.5;
    if(String(p.company||'').trim())pdf.splitTextToSize(fixText(p.company),colW-2).forEach((t,k)=>{if(k)y+=4.6;pdf.text(t,x+1,y);});
    pdf.setFont('Arial','normal');
    pdf.setFontSize(8.5);
    [addrCase(p.address),p.contact,p.email].filter(v=>v&&String(v).trim()).forEach(v=>{
      pdf.splitTextToSize(fixText(v),colW-2).forEach(t=>{y+=4.5;pdf.text(t,x+1,y);});
    });
    return y;
  };
  const endL=block(L,billLabel,bill);
  const endR=block(R-colW,'Ship To',ship);
  const bottom=Math.max(endL,endR)+5.5;
  pdf.setDrawColor(...GREEN);
  pdf.setLineWidth(0.3);
  pdf.line(L,top,L+colW,top);pdf.line(L,bottom,L+colW,bottom);
  pdf.line(R-colW,top,R,top);pdf.line(R-colW,bottom,R,bottom);

  // The item table follows straight after Bill To / Ship To (no Project No / Terms line on Sales PDFs)
  pdf.setLineWidth(borderWidth);
  pdf.setDrawColor(158,158,158);
  return bottom+7;
};

// opts.fullBank: print the full bank block (account name, number, IBAN, SWIFT/BIC, currency, bank name and address)
// opts.modern: Sales & Procurement letterhead (drawModernHeader) and no page frame
const buildStandardPDF=async(doc,co,type,opts={})=>{
  await ensurePDF();
  const {jsPDF}=window.jspdf;
  const pdf=new jsPDF({
    orientation:'portrait',
    unit:'mm',
    format:'a4',
    compress:true,
    floatPrecision:16
  });
  
  // Load Arial fonts (MANDATORY - will throw error if fails)
  loadArialFonts(pdf);
  
  // No text transformation needed with Arial
  const fixText=(txt)=>txt?String(txt):'';
  
  const sym=CURR[doc.currency]||'£';
  // Documents without discount or VAT: Sub Total = Total, as before
  const totals=docTotals(doc);
  const total=totals.total;
  const isInv=type==='invoice';
  const isPO=type==='po';
  const isPQ=type==='quote'; // Purchase Quote (Received Quote)
  const isSalesQuote=type==='sales_quote'; // Sales Quotation
  
  const typeTitle=isInv?'COMMERCIAL INVOICE':isSalesQuote?'PROFORMA INVOICE':isPO?'PURCHASE ORDER':isPQ?'RECEIVED QUOTES':'PROFORMA INVOICE';
  const docLabel=isInv?'Invoice#':isSalesQuote?'Quote#':isPO?'PO#':isPQ?'R.Quote No#':'Quote#';
  
  const billCompany=(isPO||isPQ)?(doc.supplierCompany||doc.supplier||'—'):((doc.client&&(doc.client.company||doc.client.name))||'—');
  const billContact=(isPO||isPQ)?(doc.supplierContact||''):((doc.client&&doc.client.contact)||'');
  const billEmail=(isPO||isPQ)?(doc.supplierEmail||doc.email||''):((doc.client&&doc.client.email)||'');
  const billAddr=(isPO||isPQ)?(doc.supplierAddress||''):((doc.client&&doc.client.address)||'');
  
  const ship=doc.shipTo||{};
  const shipCompany=ship.company||'';
  const shipContact=ship.contact||'';
  const shipEmail=ship.email||'';
  const shipAddr=ship.address||'';
  // Ship To is printed only when something was filled in; otherwise the rest of the page moves up into its space
  const hasShipTo=[shipCompany,shipContact,shipEmail,shipAddr].some(v=>String(v).trim());
  const yo=hasShipTo?0:67.5-88.447;
  
  const defaultBank=(co.banks||[]).find(b=>b.isDefault)||(co.banks||[])[0]||{};
  const addrLines=(co.address||'').split('\n');
  
  // Set line width for all borders
  const borderWidth=0.25/2.83465; // 0.25pt to mm
  pdf.setLineWidth(borderWidth);
  pdf.setDrawColor(158,158,158); // #9E9E9E
  
  let modernTableY=0;
  if(opts.modern){
    modernTableY=await drawModernHeader(pdf,{doc,co,typeTitle,isInv,isPO,isPQ,isSalesQuote,fixText,borderWidth,
      billLabel:isPO?'Vendor':isPQ?'Supplier':'Bill To',
      bill:{company:billCompany,address:billAddr,contact:billContact,email:billEmail},
      ship:{company:shipCompany,address:shipAddr,contact:shipContact,email:shipEmail}});
  }else{
    // Frame
    pdf.rect(12.025,17.965,186,261);
  
    // Logo - always read fresh from localStorage
    const pdfLogo=getLogo()||co.logo||'';
    if(pdfLogo){
      try{
        if(pdfLogo.startsWith('data:image/svg')){
          const pngLogo=await svgToPngDataUrl(pdfLogo,27.20,20.4);
          pdf.addImage(pngLogo,'PNG',16.031,20.511,27.20,20.4);
        }else{
          const imgFormat=pdfLogo.startsWith('data:image/png')?'PNG':pdfLogo.startsWith('data:image/jpeg')||pdfLogo.startsWith('data:image/jpg')?'JPEG':'PNG';
          pdf.addImage(pdfLogo,imgFormat,16.031,20.511,27.20,20.4);
        }
      }catch(e){console.error('Logo error:',e);}
    }
  
    // Company Name
    pdf.setFont('Arial','bold');
    pdf.setFontSize(12);
    pdf.text(fixText(co.name||'Green Med Ltd'),46.724,24.308+3); // +3 for baseline
  
    // Company Address
    pdf.setFont('Arial','normal');
    pdf.setFontSize(8);
    if(addrLines[0])pdf.text(fixText(addrLines[0]),46.724,29.105+2.5);
    if(addrLines[1])pdf.text(fixText(addrLines[1]),46.724,32.376+2.5);
    if(addrLines[2])pdf.text(fixText(addrLines[2]),46.724,35.642+2.5);
    if(addrLines[3])pdf.text(fixText(addrLines[3]),46.724,38.909+2.5);
  
    // Title
    pdf.setFont('Arial','bold');
    pdf.setFontSize(14);
    // Title: right-aligned, 3mm from right frame edge (198.025-3=195.025mm)
    pdf.setTextColor(17,17,17);
    pdf.text(typeTitle,195.025,24.384+4,{align:'right'});
  
    // Invoice# & Date (+PI No for invoices)
    pdf.setFontSize(10);
    pdf.text(docLabel,149.437,31.173+3);
    pdf.text(': '+(doc.number||''),175.122,31.173+3);
    pdf.text('Date',149.437,36.602+3);
    pdf.text(': '+fmtD(doc.date||td()),175.122,36.602+3);
    if(isInv&&doc.quoteNum){
      pdf.text('PI No#',149.437,42.031+3);
      pdf.text(': '+doc.quoteNum,175.122,42.031+3);
    }
  
    // Horizontal Line 1
    pdf.line(12.025,47.664,198.025,47.664);
  
    // Bill To / Supplier Section
    const billLabel=isPO?'Vendor':isPQ?'Supplier':'Bill To';
    pdf.setFont('Arial','bold');
    pdf.setFontSize(8);
    pdf.text(billLabel,16.031,49.546+2.5);
    pdf.setFont('Arial','normal');
    pdf.text(': '+fixText(billCompany),42.948,49.546+2.5);
  
    pdf.setFont('Arial','bold');
    pdf.text('Address',16.031,54.256+2.5);
    pdf.setFont('Arial','normal');
    pdf.text(': '+fixText(billAddr),42.948,54.256+2.5);
  
    pdf.setFont('Arial','bold');
    pdf.text('Contact Person',16.031,58.966+2.5);
    pdf.setFont('Arial','normal');
    pdf.text(': '+fixText(billContact),42.948,58.966+2.5);
  
    pdf.setFont('Arial','bold');
    pdf.text('e-mail',16.031,63.676+2.5);
    pdf.setFont('Arial','normal');
    pdf.text(': '+fixText(billEmail),42.948,63.676+2.5);
  
    // Separator line between Bill To and Ship To (if Ship To exists)
    if(hasShipTo){
      pdf.line(12.025,67.5,198.025,67.5); // Centered between sections
    }
  
    // Ship To Section
    if(hasShipTo){
      pdf.setFont('Arial','bold');
      pdf.text('Ship To',16.031,70.035+2.5);
      pdf.setFont('Arial','normal');
      pdf.text(': '+fixText(shipCompany),42.948,70.035+2.5);
    
      pdf.setFont('Arial','bold');
      pdf.text('Address',16.031,74.745+2.5);
      pdf.setFont('Arial','normal');
      pdf.text(': '+fixText(shipAddr),42.948,74.745+2.5);
    
      pdf.setFont('Arial','bold');
      pdf.text('Contact Person',16.031,79.455+2.5);
      pdf.setFont('Arial','normal');
      pdf.text(': '+fixText(shipContact),42.948,79.455+2.5);
    
      pdf.setFont('Arial','bold');
      pdf.text('e-mail',16.031,84.165+2.5);
      pdf.setFont('Arial','normal');
      pdf.text(': '+fixText(shipEmail),42.948,84.165+2.5);
    }
  
    // Horizontal Line 2
    pdf.line(12.025,88.447+yo,198.025,88.447+yo);
  
    // Project No & Terms
    pdf.setFont('Arial','bold');
    pdf.text('Project No',16.031,90.217+yo+2.5);
    pdf.setFont('Arial','normal');
    pdf.text(': '+fixText(doc.projectNumber||''),42.948,90.217+yo+2.5);
  
    pdf.setFont('Arial','bold');
    pdf.text('Terms',96,90.217+yo+2.5);
    pdf.setFont('Arial','normal');
    pdf.text(': '+fixText(doc.terms||''),122,90.217+yo+2.5);
  
    // Horizontal Line 3
    pdf.line(12.025,94.971+yo,198.025,94.971+yo);
  
  }

  // Table
  const tableX=12.025;
  const tableY=opts.modern?modernTableY:95.538+yo;
  const tableW=186;
  const headerH=opts.modern?7:5.421;
  const rowH=opts.modern?6.4:4.854;
  
  // Column widths: every column except Description is as wide as its content (measured in the PDF font), the text
  // columns up to a maximum after which they wrap, the number columns (Qty, Price, Amount) always in full on one line.
  // Description takes whatever is left — at least DESC_MIN; if the text columns would leave less, they give up width
  // in proportion (down to their header's width) and wrap more. Item is left out when no line has an item code.
  const items=doc.items||[];
  const PAD=5,DESC_MIN=55,WORD_MAX=28; // PAD: 2 mm before the text, 3 mm after it
  const tw=(s,bold)=>{pdf.setFont('Arial',bold?'bold':'normal');return pdf.getTextWidth(String(s||''));};
  pdf.setFontSize(8);
  const colDefs=[
    {key:'no',label:'#',align:'center',max:null,get:(it,i)=>String(i+1)},
    {key:'item',label:'Item',align:'left',wrap:true,max:20,get:it=>fixText(it.item)},
    {key:'desc',label:'Description',align:'left',wrap:true},
    {key:'brand',label:'Brand',align:'left',wrap:true,max:22,get:it=>fixText(it.brand)},
    {key:'model',label:'Model',align:'left',wrap:true,max:22,get:it=>fixText(it.model)},
    {key:'category',label:'Category',align:'left',wrap:true,max:22,get:it=>fixText(it.category)},
    {key:'qty',label:'Qty',align:'right',max:null,get:it=>fmtQty(it.qty,co)},
    {key:'unit',label:'Units',align:'center',wrap:true,max:12,get:it=>fixText(it.unit)},
    {key:'price',label:'Price',align:'right',max:null,get:it=>fmt(+(it.price||0))},
    {key:'amount',label:`Amount (${doc.currency||'GBP'})`,align:'right',max:null,get:it=>fmt(lt(it))},
  ].filter(c=>!['item','brand','model','category'].includes(c.key)||items.some(it=>String(it[c.key]||'').trim()));
  colDefs.forEach(c=>{
    if(c.key==='desc')return;
    c.min=tw(c.label,true)+PAD;
    const need=Math.max(c.min,...items.map((it,i)=>tw(c.get(it,i))+PAD));
    c.w=c.max?Math.max(c.min,Math.min(need,c.max)):need;
    // Width that fits the column's longest single word (words also break after a hyphen)
    if(c.wrap)c.word=Math.max(0,...items.map((it,i)=>Math.max(0,...c.get(it,i).replace(/-/g,'- ').split(/\s+/).map(w=>tw(w)+PAD))));
  });
  const others=()=>colDefs.reduce((s,c)=>s+(c.key==='desc'?0:c.w),0);
  const flex=colDefs.filter(c=>c.wrap&&c.key!=='desc');
  if(tableW-others()<DESC_MIN){
    const room=flex.reduce((s,c)=>s+(c.w-c.min),0);
    const f=room>0?Math.min(1,(DESC_MIN-(tableW-others()))/room):0;
    flex.forEach(c=>{c.w-=(c.w-c.min)*f;});
  }
  // A column whose longest word does not fit is widened to fit it — smallest widening first, each only in full
  // and only while Description keeps DESC_MIN; words still too long are broken with a hyphen (see wrapCell)
  flex.filter(c=>c.word>c.w&&c.word<=WORD_MAX).sort((a,b)=>(a.word-a.w)-(b.word-b.w)).forEach(c=>{
    if(tableW-others()-(c.word-c.w)>=DESC_MIN)c.w=c.word;
  });
  colDefs.find(c=>c.key==='desc').w=tableW-others();
  // Column positions (X coordinates from left of table)
  let currentX=0;
  const cols=colDefs.map(c=>{const col={...c,x:currentX};currentX+=c.w;return col;});

  // Cell text per row: left-aligned columns (item, description, brand…) wrap onto extra lines instead of
  // being cut off, and each row grows to fit its tallest cell
  const lineH=opts.modern?3.7:3.3;
  pdf.setFont('Arial','normal');
  pdf.setFontSize(8);
  // Wrapped cell text; a line that ends inside a word (a word too long for the column) gets a hyphen
  const wrapCell=(text,width)=>{
    const lines=pdf.splitTextToSize(text,width);
    let pos=0;
    for(let k=0;k<lines.length-1;k++){
      const at=text.indexOf(lines[k],pos);
      if(at<0)break;
      pos=at+lines[k].length;
      if(text[pos]&&!/\s/.test(text[pos])&&!/[-\s]$/.test(lines[k]))lines[k]+='-';
    }
    return lines;
  };
  const rows=items.map((it,i)=>{
    const data=cols.map(c=>c.key==='desc'?fixText(it.desc):c.get(it,i));
    const cells=cols.map((col,j)=>col.wrap?wrapCell(data[j],col.w-4):[data[j]]);
    const n=Math.max(...cells.map(c=>c.length));
    return{cells,h:Math.max(rowH,rowH+(n-1)*lineH)};
  });
  // Pages: every page has the same frame; a page that continues the document starts with a slim band
  // (company, document type and number) instead of the full letterhead
  const FRAME_TOP=17.965,FRAME_BOT=278.965;
  const newPage=()=>{
    pdf.addPage();
    pdf.setLineWidth(borderWidth);
    pdf.setDrawColor(158,158,158);
    pdf.setTextColor(17,17,17);
    if(!opts.modern)pdf.rect(12.025,FRAME_TOP,186,261);
    pdf.setFont('Arial','bold');
    pdf.setFontSize(9);
    pdf.text(fixText(co.name||'Green Med Ltd'),16.031,FRAME_TOP+5.3);
    pdf.text(typeTitle+'   '+docLabel+' '+(doc.number||''),195.025,FRAME_TOP+5.3,{align:'right'});
    pdf.line(12.025,FRAME_TOP+8,198.025,FRAME_TOP+8);
    return FRAME_TOP+8;
  };

  // Table header row (repeated at the top of every page the table runs onto)
  const drawTableHeader=top=>{
    pdf.setFont('Arial','bold');
    pdf.setFontSize(8);
    pdf.line(tableX,top+headerH,tableX+tableW,top+headerH);
    cols.forEach((col,i)=>{
      if(i<cols.length-1){
        pdf.line(tableX+col.x+col.w,top,tableX+col.x+col.w,top+headerH);
      }
      // Headers of the number columns (Qty, Units, Price, Amount) are centred over their values
      const ha=['qty','unit','price','amount'].includes(col.key)?'center':col.align;
      const textX=tableX+col.x+(ha==='center'?col.w/2:ha==='right'?col.w-3:2);
      pdf.text(col.label,textX,top+headerH/2+1,{align:ha});
    });
    pdf.setFont('Arial','normal');
    return top+headerH;
  };

  // Data rows; a row that does not fit moves to a new page, and each page's part of the table gets its own border
  let segTop=tableY;
  let y=drawTableHeader(tableY);
  rows.forEach(({cells,h})=>{
    if(y+h>FRAME_BOT&&y>segTop+headerH){
      pdf.rect(tableX,segTop,tableW,y-segTop);
      segTop=newPage();
      y=drawTableHeader(segTop);
    }
    // Row horizontal line
    pdf.line(tableX,y+h,tableX+tableW,y+h);

    // Row vertical lines
    cols.forEach((col,j)=>{
      if(j<cols.length-1){
        pdf.line(tableX+col.x+col.w,y,tableX+col.x+col.w,y+h);
      }
    });

    // Cell text centred vertically in the row: a cell with fewer lines than the tallest one (usually a wrapped
    // description) moves down by half the difference; wrapped lines continue below the first
    const n=Math.max(...cells.map(c=>c.length));
    cols.forEach((col,j)=>{
      const textX=tableX+col.x+(col.align==='center'?col.w/2:col.align==='right'?col.w-3:2);
      const dy=(n-cells[j].length)*lineH/2;
      cells[j].forEach((t,k)=>pdf.text(t,textX,y+dy+rowH/2+1+k*lineH,{align:col.align}));
    });
    y+=h;
  });
  pdf.rect(tableX,segTop,tableW,y-segTop);

  // Notes, totals, total in words and bank details stay together. They are laid out once without drawing to
  // measure them; if they (or the signature below them) would not fit, they start on a new page.
  const summary=(lastRowY,draw)=>{
    const P=draw?pdf:{
      text(){},line(){},setDrawColor(){},setLineWidth(){},
      setFont:(...a)=>pdf.setFont(...a),
      setFontSize:(...a)=>pdf.setFontSize(...a),
      splitTextToSize:(...a)=>pdf.splitTextToSize(...a)
    };
    const notesY=lastRowY+(opts.modern?9:3);

    let notesEndY;
    if(opts.modern){
      // Sales letterhead: "TERMS AND CONDITIONS" laid out like the Bill To block — green rule, heading, then the notes
      P.setDrawColor(150,194,112);
      P.setLineWidth(0.3);
      P.line(12.025,notesY,100.025,notesY);
      P.setLineWidth(borderWidth);
      P.setDrawColor(158,158,158);
      P.setFont('Arial','bold');
      P.setFontSize(9);
      P.text('TERMS AND CONDITIONS',13.025,notesY+6);
      // Terms lines and notes at 8 pt, like the item table and the bank details
      const TL=4.2;
      P.setFontSize(8);
      // Payment terms and delivery time (sales quotations) as bold-label lines, then the notes
      let ty=notesY+12.5;
      [['Payment Terms',doc.paymentTerms],['Delivery Time',doc.deliveryTime]].filter(([,v])=>String(v||'').trim()).forEach(([label,val])=>{
        P.setFont('Arial','bold');
        const lw=pdf.getTextWidth(label+': ');
        P.text(label+':',13.025,ty);
        P.setFont('Arial','normal');
        P.splitTextToSize(fixText(val),86-lw).forEach((t,k)=>{P.text(t,13.025+lw,ty);ty+=TL;});
      });
      P.setFont('Arial','normal');
      const noteLines=String(doc.notes||'').trim()?P.splitTextToSize(fixText(doc.notes),86):[];
      noteLines.forEach((t,k)=>P.text(t,13.025,ty+k*TL));
      ty+=noteLines.length*TL;
      notesEndY=ty>notesY+12.5?ty-TL:notesY+6;
    }else{
      P.setFont('Arial','bold');
      P.setFontSize(8);
      P.text('Notes :',13.651,notesY+2.5);
      P.setFont('Arial','normal');
      // Notes wrap before the totals column; the Total In Words line below moves down to clear them
      const noteLines=P.splitTextToSize(fixText(doc.notes||''),116);
      noteLines.forEach((t,k)=>P.text(t,24,notesY+2.5+k*3.3));
      notesEndY=notesY+2.5+(noteLines.length-1)*3.3;
    }

    // Sub Total & Total
    const subTotalY=notesY+(opts.modern?9.5:8);
    P.setFont('Arial','normal');
    P.setFontSize(8);
    P.text('Sub Total',146.775,subTotalY+2.5);
    P.text(fmt(totals.sub),195-3,subTotalY+2.5,{align:'right'});
    // Discount and VAT rows under the Sub Total, labels ending where "Sub Total" ends
    const labelEnd=146.775+pdf.getTextWidth('Sub Total');
    const extra=[
      ...(totals.disc>0?[[typeof totals.discRate==='number'&&totals.discRate>0?`Discount (${totals.discRate}%)`:'Discount','-'+fmt(totals.disc)]]:[]),
      ...totals.groups.map(g=>[`VAT (${g.rate}%)`,fmt(g.vat)])
    ];
    const step=opts.modern?5:4;
    extra.forEach(([l,v],k)=>{
      const ry=subTotalY+(k+1)*step;
      P.text(l,labelEnd,ry+2.5,{align:'right'});
      P.text(v,195-3,ry+2.5,{align:'right'});
    });

    const totalY=subTotalY+extra.length*step+(opts.modern?6:4.5);
    P.setFont('Arial','bold');
    P.setFontSize(9);
    P.text('Total',151.252,totalY+2.5);
    P.text(sym+fmt(total),195-3,totalY+2.5,{align:'right'});

    // Horizontal Line 4
    const totalWordsY=opts.modern?Math.max(totalY+9,notesEndY+7):Math.max(totalY+6,notesEndY+3.5);
    P.line(12.025,totalWordsY-1,198.025,totalWordsY-1);
    let endY=totalWordsY+4;

    // Total In Words - Arial 8pt bold (label) + Arial 8pt regular (value)
    // Show for sales_quote and po (purchase orders) regardless of currency
    if(doc.currency==='GBP'||(type==='sales_quote'||type==='po')){
      P.setFont('Arial','bold');
      P.setFontSize(8);
      P.text('Total In Words :',13.651,totalWordsY+2.5);
      P.setFont('Arial','normal');
      P.setFontSize(8);
      P.text(fixText(toW(total,doc.currency||'GBP')),39,totalWordsY+2.5);
    }

    // Bank Details - only for invoices and sales quotes, NOT for purchase quotes, and not when the document has no bank
    if(!isPQ&&!(opts.fullBank&&doc.bankId==='none')){
      // Horizontal Line 5
      const bankY=totalWordsY+(opts.modern?11:8);
      P.line(12.025,bankY-2,198.025,bankY-2);

      // Bank Details
      P.setFont('Arial','normal');
      P.setFontSize(8);
      let line6Y=bankY+12;
      if(opts.fullBank){
        // Two columns: account details on the left, currency and bank on the right (long values wrap)
        const b=docBank(doc,co);
        const lh=opts.modern?4.2:3.267;
        const col=(rows,lx,vx,w)=>{
          let y=bankY+(opts.modern?4:2.5);
          rows.forEach(([label,val])=>{
            // Colon in its own column like the Bill To block; wrapped lines align under the value
            P.setFont('Arial','bold');P.text(label,lx,y);
            P.setFont('Arial','normal');P.text(':',vx,y);
            const lines=val?P.splitTextToSize(fixText(val),w):[''];
            lines.forEach(t=>{P.text(t,vx+2,y);y+=lh;});
          });
          return y;
        };
        // Empty rows are left out (e.g. no IBAN: US banks don't use them), so nothing looks like a missing detail
        const filled=rows=>rows.filter(([,v])=>String(v||'').trim());
        const endL=col(filled([['Account Name',b.accountName||co.name||''],['Account No',b.accountNumber],['IBAN',b.iban],['SWIFT/BIC',b.bic]]),13.651,35,65);
        const endR=col(filled([['Currency',b.currency||doc.currency||'GBP'],['Bank Name',b.bankName],['Bank Address',b.bankAddress]]),108,128.5,64);
        line6Y=Math.max(endL,endR)-lh+(opts.modern?4.5:3);
      }else{
        const rows=[['Account Number',defaultBank.accountNumber],['IBAN',defaultBank.iban],['BIC',defaultBank.bic]].filter(([,v])=>String(v||'').trim()).map(([l,v])=>l+': '+v);
        rows.forEach((t,k)=>P.text(t,13.651,bankY+k*3.267+2.5));
      }

      // Horizontal Line 6 (dynamically positioned after bank details)
      P.line(12.025,line6Y,198.025,line6Y);
      endY=line6Y;
    }
    return endY;
  };

  // Footer position (fixed at bottom of page)
  const footerY=285.176;

  // Signature (if enabled) sits above the footer on the last page, so the summary must end above it there
  const pdfSignature=getSignature()||co.signature||'';
  const withSignature=!!(doc.signatureEnabled&&pdfSignature);
  // Sales quotations always get an "Accepted by Buyer" block (name, date, signature) on the left and the seller's
  // "Company Stamp" and "Authorised Signature" spaces on the right of the last page, the signature image (when added)
  // standing on its line
  const signBlock=isSalesQuote;
  const SIGN_TOP=footerY-42,SIGN_LINE=footerY-14,SIGN_W=46,STAMP_X=98,SIGN_X=150;
  const sigY=footerY-35;
  const summaryLimit=signBlock?SIGN_TOP-1:withSignature?sigY-1:FRAME_BOT-1;
  let summaryTop=y;
  if(summary(summaryTop,false)>summaryLimit)summaryTop=newPage();
  summary(summaryTop,true);

  if(signBlock){
    if(withSignature){
      try{
        const imgFormat=pdfSignature.startsWith('data:image/png')?'PNG':pdfSignature.startsWith('data:image/jpeg')||pdfSignature.startsWith('data:image/jpg')?'JPEG':'PNG';
        const h=SIGN_LINE-SIGN_TOP-1,w=h*45.93/29.59;
        pdf.addImage(pdfSignature,imgFormat,SIGN_X+(SIGN_W-w)/2,SIGN_TOP,w,h);
      }catch(e){console.error('Signature error:',e);}
    }
    pdf.setDrawColor(158,158,158);
    pdf.setLineWidth(borderWidth);
    pdf.setFont('Arial','normal');
    pdf.setFontSize(8);
    pdf.setTextColor(17,17,17);
    [[STAMP_X,'Company Stamp'],[SIGN_X,'Authorised Signature']].forEach(([x,label])=>{
      pdf.line(x,SIGN_LINE,x+SIGN_W,SIGN_LINE);
      pdf.text(label,x+SIGN_W/2,SIGN_LINE+4,{align:'center'});
    });
    // Buyer's acceptance on the left: heading, name and date lines, then the signature line level with the seller's
    const BUYER_X=14,BUYER_R=90;
    pdf.setFont('Arial','bold');
    pdf.text('ACCEPTED BY BUYER',BUYER_X,SIGN_TOP+3);
    pdf.setFont('Arial','normal');
    const buyerRows=[['Name',SIGN_TOP+10.5],['Date',SIGN_TOP+17.5]];
    const lineX=BUYER_X+Math.max(...buyerRows.map(([l])=>pdf.getTextWidth(l+': ')))+1; // both lines start together
    buyerRows.forEach(([label,ly])=>{
      pdf.text(label+':',BUYER_X,ly);
      pdf.line(lineX,ly+0.8,BUYER_R,ly+0.8);
    });
    pdf.line(BUYER_X,SIGN_LINE,BUYER_R,SIGN_LINE);
    pdf.text('Signature',(BUYER_X+BUYER_R)/2,SIGN_LINE+4,{align:'center'});
  }else if(withSignature){
    try{
      const imgFormat=pdfSignature.startsWith('data:image/png')?'PNG':pdfSignature.startsWith('data:image/jpeg')||pdfSignature.startsWith('data:image/jpg')?'JPEG':'PNG';
      pdf.addImage(pdfSignature,imgFormat,150,sigY,45.93,29.59);
    }catch(e){console.error('Signature error:',e);}
  }

  // Footer (FIXED position at bottom of every page) with the page number bottom-right: website, e-mail and phone,
  // each after a small line icon in the light brand green of the Bill To / Ship To rules, the row centred on the page
  const FOOT_GREEN=[150,194,112];
  const ICON=2.6,ICON_GAP=1.3,SEP=3.2;
  const icons={
    web:(cx,cy)=>{const r=ICON/2;pdf.circle(cx,cy,r,'S');pdf.ellipse(cx,cy,r*0.42,r,'S');pdf.line(cx-r,cy,cx+r,cy);},
    mail:(cx,cy)=>{const w=ICON,h=ICON*0.7,x=cx-w/2,y=cy-h/2;pdf.rect(x,y,w,h,'S');pdf.line(x,y,cx,cy+h*0.08);pdf.line(cx,cy+h*0.08,x+w,y);},
    tel:(cx,cy)=>{const w=ICON*0.62,h=ICON,x=cx-w/2,y=cy-h/2;pdf.roundedRect(x,y,w,h,0.35,0.35,'S');pdf.line(cx-w*0.18,y+h-0.45,cx+w*0.18,y+h-0.45);},
  };
  const footItems=[['web',co.website||'www.greenmed.uk'],['mail',co.email||'info@greenmed.uk'],['tel',co.phone||'+44 750 751 6818']]
    .map(([k,v])=>[k,fixText(v)]).filter(([,v])=>v.trim());
  const pageCount=pdf.internal.getNumberOfPages();
  for(let p=1;p<=pageCount;p++){
    pdf.setPage(p);
    pdf.setFont('Arial','normal');
    pdf.setFontSize(8);
    pdf.setTextColor(17,17,17);
    const ty=footerY+2.5,iy=ty-1.0;
    const widths=footItems.map(([,v])=>ICON+ICON_GAP+pdf.getTextWidth(v));
    let x=105-(widths.reduce((s,w)=>s+w,0)+SEP*2*(footItems.length-1))/2;
    footItems.forEach(([k,v],i)=>{
      if(i){pdf.setTextColor(170,170,170);pdf.text('|',x-SEP,ty,{align:'center'});pdf.setTextColor(17,17,17);}
      pdf.setDrawColor(...FOOT_GREEN);pdf.setLineWidth(0.25);
      icons[k](x+ICON/2,iy);
      pdf.text(v,x+ICON+ICON_GAP,ty);
      x+=widths[i]+SEP*2;
    });
    pdf.text(p+'/'+pageCount,198.025,ty,{align:'right'});
  }
  pdf.setDrawColor(158,158,158);
  pdf.setPage(pageCount);

  return pdf;
};

// PDF file name, e.g. "Sales Quote (SQ0001)". Supplier-side documents (they carry supplierCompany) are the received
// ones; an invoice printed with the full bank block is a Sales & Procurement sales invoice.
const pdfFileBase=(doc,type,opts)=>{
  const supplier=doc&&doc.supplierCompany!=null;
  const label=type==='sales_quote'?'Sales Quote':type==='po'?'Purchase Order':type==='received'?'Received Invoice'
    :type==='quote'?(supplier?'Received Quote':'Quote')
    :type==='invoice'?(supplier?'Received Invoice':opts&&opts.fullBank?'Sales Invoice':'Invoice'):'Document';
  const no=String((doc&&doc.number)||'').replace(/[\\/:*?"<>|]+/g,'-').trim()||'Draft';
  return`${label} (${no})`;
};
const savePDF=async(doc,co,type='invoice',opts)=>{
  try{
    const pdf=await buildStandardPDF(doc,co,type,opts);
    pdf.save(pdfFileBase(doc,type,opts)+'.pdf');
  }catch(e){
    uiAlert('PDF could not be generated: '+e.message);
    console.error('PDF generation failed:',e);
  }
};
// Builds one PDF per document and downloads them together as a ZIP. onProgress(i,n) runs before each PDF.
const downloadPDFZip=async(docs,co,type,opts,zipName,onProgress)=>{
  try{await ensureZIP();}catch(e){libLoadFailed();return false;}
  try{
    const zip=new JSZip();
    const used={};
    for(let i=0;i<docs.length;i++){
      if(onProgress)onProgress(i+1,docs.length);
      const pdf=await buildStandardPDF(docs[i],co,type,opts);
      const base=pdfFileBase(docs[i],type,opts);
      used[base]=(used[base]||0)+1;
      zip.file(base+(used[base]>1?' '+used[base]:'')+'.pdf',pdf.output('arraybuffer'));
    }
    const blob=await zip.generateAsync({type:'blob'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=`${zipName}_${td()}.zip`;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    return true;
  }catch(e){
    uiAlert('PDF could not be generated: '+e.message);
    console.error('PDF ZIP failed:',e);
    return false;
  }
};
// Downloads stored files (data URLs) together as one ZIP; files: [{name,dataUrl}]
const downloadFilesZip=async(files,zipName)=>{
  try{await ensureZIP();}catch(e){libLoadFailed();return false;}
  try{
    const zip=new JSZip();
    const used={};
    files.forEach(f=>{
      const m=/^data:[^;,]*(;base64)?,(.*)$/.exec(f.dataUrl||'');
      if(!m)return;
      used[f.name]=(used[f.name]||0)+1;
      const name=used[f.name]>1?f.name.replace(/(\.[^.]*)?$/,'_'+used[f.name]+'$1'):f.name;
      zip.file(name,m[2],m[1]?{base64:true}:{});
    });
    const blob=await zip.generateAsync({type:'blob'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    a.download=`${zipName}_${td()}.zip`;
    document.body.appendChild(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    return true;
  }catch(e){
    uiAlert('ZIP could not be created: '+e.message);
    console.error('ZIP failed:',e);
    return false;
  }
};
// YYYY-MM-DD cells are written as real Excel dates shown dd/mm/yyyy, so they sort and filter as dates
const xlDate=v=>{const m=typeof v==='string'&&/^(\d{4})-(\d{2})-(\d{2})$/.exec(v);return m?{t:'n',v:(Date.UTC(+m[1],+m[2]-1,+m[3])-Date.UTC(1899,11,30))/864e5,z:'dd/mm/yyyy'}:v;}; // Excel day number, no time part
const exportExcel=(rows,name)=>ensureXLSX().then(()=>{const ws=XLSX.utils.aoa_to_sheet(rows.map(r=>r.map(xlDate)));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Data');XLSX.writeFile(wb,`${name}-${td()}.xlsx`);},libLoadFailed);

// Preview component — mirrors buildStandardPDF layout exactly
function DocPage({doc,co,docType}){
  const sym=CURR[doc.currency]||'£';
  const total=dt(doc.items||[]);
  const isInv=docType==='invoice';
  const isPO=docType==='po';
  const isPQ=docType==='quote'; // Purchase Quote (Received Quote)
  const isSalesQuote=docType==='sales_quote'; // Sales Quotation
  const PX=3.7795; // mm to px
  const activeLogo=useLogo()||co.logo||''; // always fresh from localStorage
  const activeSignature=useSignature()||co.signature||''; // always fresh from localStorage

  const typeTitle=isInv?'COMMERCIAL INVOICE':isSalesQuote?'PROFORMA INVOICE':isPO?'PURCHASE ORDER':isPQ?'RECEIVED QUOTES':'PROFORMA INVOICE';
  const docLabel=isInv?'Invoice#':isSalesQuote?'Quote#':isPO?'PO#':isPQ?'R.Quote No#':'Quote#';
  const billLabel=isPO?'Vendor':isPQ?'Supplier':'Bill To';

  const billCompany=(isPO||isPQ)?(doc.supplierCompany||doc.supplier||'—'):((doc.client&&(doc.client.company||doc.client.name))||'—');
  const billContact=(isPO||isPQ)?(doc.supplierContact||''):((doc.client&&doc.client.contact)||'');
  const billEmail=(isPO||isPQ)?(doc.supplierEmail||doc.email||''):((doc.client&&doc.client.email)||'');
  const billAddr=(isPO||isPQ)?(doc.supplierAddress||''):((doc.client&&doc.client.address)||'');

  const hasShipTo=((doc.shipToEnabled||doc.shipTo)&&!isPO)||isPQ||isPO;
  const shipCompany=hasShipTo?((doc.shipTo&&doc.shipTo.company)||''):'';
  const shipContact=hasShipTo?((doc.shipTo&&doc.shipTo.contact)||''):'';
  const shipEmail=hasShipTo?((doc.shipTo&&doc.shipTo.email)||''):'';
  const shipAddr=hasShipTo?((doc.shipTo&&doc.shipTo.address)||''):'';

  const defaultBank=(co.banks||[]).find(b=>b.isDefault)||(co.banks||[])[0]||{};
  const addrLines=(co.address||'').split('\n');

  // Dynamic vertical positions (mm -> px)
  const headerH=5.421;
  const rowH=4.854;
  const nRows=(doc.items||[]).length;
  const tableY=95.538;
  const lastRowY=tableY+headerH+nRows*rowH;
  const notesY=lastRowY+3;
  const subTotalY=notesY+8;
  const totalY=subTotalY+4.5;
  const totalWordsY=totalY+6;
  const bankY=totalWordsY+8;
  const line6Y=bankY+12;
  const footerY=285.176;
  const pageH=Math.max(297,footerY+8);

  const mm=v=>Math.round(v*PX*10)/10;

  const HR=({top,color='#9E9E9E'})=>(
    <div style={{position:'absolute',left:mm(12.025),top:mm(top),width:mm(198.025-12.025),
      borderTop:`0.71px solid ${color}`,boxSizing:'border-box'}}/>
  );

  const LblVal=({top,lbl,val,lbw=24})=>(
    <>
      <div style={{position:'absolute',top:mm(top),left:mm(16.031),width:mm(lbw),
        fontSize:8,fontWeight:700,color:'#111',whiteSpace:'nowrap',lineHeight:'11px'}}>{lbl}</div>
      <div style={{position:'absolute',top:mm(top),left:mm(42.948),right:mm(12),
        fontSize:8,color:'#111',lineHeight:'11px',overflow:'hidden',whiteSpace:'nowrap',
        textOverflow:'ellipsis'}}>{val}</div>
    </>
  );

  return(
    <div style={{
      width:mm(210),minHeight:mm(pageH),background:'#fff',
      fontFamily:'Arial,sans-serif',color:'#111',fontSize:8,
      position:'relative',boxSizing:'border-box',overflow:'hidden'
    }}>
      {/* Outer frame */}
      <div style={{position:'absolute',left:mm(12.025),top:mm(17.965),
        width:mm(186),height:mm(261),border:'0.71px solid #9E9E9E',boxSizing:'border-box',
        pointerEvents:'none',zIndex:0}}/>

      {/* Logo */}
      {activeLogo&&<img src={activeLogo} alt="" style={{position:'absolute',
        left:mm(16.031),top:mm(20.511),width:mm(27.20),height:mm(20.4),objectFit:'contain'}}/>}

      {/* Company name */}
      <div style={{position:'absolute',left:mm(46.724),top:mm(27.308),
        fontSize:12,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>{co.name||'Green Med Ltd'}</div>

      {/* Company address lines */}
      {addrLines[0]&&<div style={{position:'absolute',left:mm(46.724),top:mm(31.605),fontSize:8,color:'#111',lineHeight:'11px'}}>{addrLines[0]}</div>}
      {addrLines[1]&&<div style={{position:'absolute',left:mm(46.724),top:mm(34.876),fontSize:8,color:'#111',lineHeight:'11px'}}>{addrLines[1]}</div>}
      {addrLines[2]&&<div style={{position:'absolute',left:mm(46.724),top:mm(38.142),fontSize:8,color:'#111',lineHeight:'11px'}}>{addrLines[2]}</div>}
      {addrLines[3]&&<div style={{position:'absolute',left:mm(46.724),top:mm(41.409),fontSize:8,color:'#111',lineHeight:'11px'}}>{addrLines[3]}</div>}

      {/* Doc title - right-aligned, 3mm from right frame edge */}
      <div style={{position:'absolute',right:mm(210-195.025),top:mm(28.384),
        fontSize:14,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>{typeTitle}</div>

      {/* Invoice# row */}
      <div style={{position:'absolute',left:mm(149.437),top:mm(34.173),fontSize:10,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>{docLabel}</div>
      <div style={{position:'absolute',left:mm(175.122),top:mm(34.173),fontSize:10,color:'#111',whiteSpace:'nowrap'}}>: {doc.number||''}</div>

      {/* Date row */}
      <div style={{position:'absolute',left:mm(149.437),top:mm(39.602),fontSize:10,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>Date</div>
      <div style={{position:'absolute',left:mm(175.122),top:mm(39.602),fontSize:10,color:'#111',whiteSpace:'nowrap'}}>: {fmtD(doc.date||td())}</div>

      {/* PI No# row (invoices only, when converted from quote) */}
      {isInv&&doc.quoteNum&&<>
        <div style={{position:'absolute',left:mm(149.437),top:mm(45.031),fontSize:10,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>PI No#</div>
        <div style={{position:'absolute',left:mm(175.122),top:mm(45.031),fontSize:10,color:'#111',whiteSpace:'nowrap'}}>: {doc.quoteNum}</div>
      </>}

      {/* HR1 */}
      <HR top={47.664}/>

      {/* Bill To / Supplier */}
      <LblVal top={49.546} lbl={billLabel} val={': '+billCompany}/>
      <LblVal top={54.256} lbl="Address" val={': '+billAddr}/>
      <LblVal top={58.966} lbl="Contact Person" val={': '+billContact} lbw={36}/>
      <LblVal top={63.676} lbl="e-mail" val={': '+billEmail}/>

      {/* Ship To (conditional) */}
      {hasShipTo&&<><HR top={67.5}/>
        <LblVal top={70.035} lbl="Ship To" val={': '+shipCompany}/>
        <LblVal top={74.745} lbl="Address" val={': '+shipAddr}/>
        <LblVal top={79.455} lbl="Contact Person" val={': '+shipContact} lbw={36}/>
        <LblVal top={84.165} lbl="e-mail" val={': '+shipEmail}/>
      </>}

      {/* HR2 */}
      <HR top={88.447}/>

      {/* Project / Terms */}
      <div style={{position:'absolute',left:mm(16.031),top:mm(90.217),fontSize:8,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>Project No</div>
      <div style={{position:'absolute',left:mm(42.948),top:mm(90.217),fontSize:8,color:'#111',whiteSpace:'nowrap'}}>: {doc.projectNumber||''}</div>
      <div style={{position:'absolute',left:mm(96),top:mm(90.217),fontSize:8,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>Terms</div>
      <div style={{position:'absolute',left:mm(122),top:mm(90.217),fontSize:8,color:'#111',whiteSpace:'nowrap'}}>: {doc.terms||''}</div>

      {/* HR3 */}
      <HR top={94.971}/>

      {/* Items table */}
      {(()=>{
        const hasBrand=(doc.items||[]).some(it=>it.brand);
        const hasModel=(doc.items||[]).some(it=>it.model);
        const hasCategory=(doc.items||[]).some(it=>it.category);
        
        // Calculate max content lengths and widths (% of table)
        const maxBrandLen=hasBrand?Math.max(5,...(doc.items||[]).map(it=>(it.brand||'').length)):0;
        const maxModelLen=hasModel?Math.max(5,...(doc.items||[]).map(it=>(it.model||'').length)):0;
        const maxCategoryLen=hasCategory?Math.max(6,...(doc.items||[]).map(it=>(it.category||'').length)):0;
        
        // Convert to % (rough: 1 char ≈ 0.8% of table width for 8pt font)
        const brandW=hasBrand?Math.min(Math.max(6.4,maxBrandLen*0.8),13.5):0;
        const modelW=hasModel?Math.min(Math.max(6.4,maxModelLen*0.8),13.5):0;
        const categoryW=hasCategory?Math.min(Math.max(7.5,maxCategoryLen*0.8),13.5):0;
        
        const extraWidth=brandW+modelW+categoryW;
        const descWidth=Math.max(18.8,44.87-extraWidth); // Min 18.8% for description
        
        const headers=['#','Item','Description'];
        if(hasBrand)headers.push('Brand');
        if(hasModel)headers.push('Model');
        if(hasCategory)headers.push('Category');
        headers.push('Qty','Units','Price','Amount');
        
        const colCount=headers.length;
        
        return(<div style={{position:'absolute',left:mm(12.025),top:mm(tableY),
          width:mm(186),border:'0.71px solid #9E9E9E',boxSizing:'border-box',overflow:'hidden'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:8,tableLayout:'fixed'}}>
            <colgroup>
              <col style={{width:'4.99%'}}/>
              <col style={{width:'10.11%'}}/>
              <col style={{width:`${descWidth}%`}}/>
              {hasBrand&&<col style={{width:`${brandW}%`}}/>}
              {hasModel&&<col style={{width:`${modelW}%`}}/>}
              {hasCategory&&<col style={{width:`${categoryW}%`}}/>}
              <col style={{width:'7.97%'}}/>
              <col style={{width:'7.97%'}}/>
              <col style={{width:'10.96%'}}/>
              <col style={{width:'13.12%'}}/>
            </colgroup>
            <thead>
              <tr>
                {headers.map((h,i)=>(
                  <th key={h} style={{
                    fontSize:8,fontWeight:700,color:'#111',
                    borderRight:i<colCount-1?'0.71px solid #9E9E9E':'none',
                    borderBottom:'0.71px solid #9E9E9E',
                    height:mm(headerH),lineHeight:mm(headerH)+'px',
                    padding:'0 3px',overflow:'hidden',whiteSpace:'nowrap',
                    textAlign:i===0?'center':i>=headers.indexOf('Qty')?'right':'left'
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(doc.items||[]).map((it,i)=>{
                const rowData=[String(i+1),it.item||'',it.desc||''];
                if(hasBrand)rowData.push(it.brand||'');
                if(hasModel)rowData.push(it.model||'');
                if(hasCategory)rowData.push(it.category||'');
                rowData.push(fmtQty(it.qty,co),it.unit||'',fmt(+(it.price||0)),fmt(lt(it)));
                
                return(<tr key={it.id||i}>
                  {rowData.map((v,j)=>(
                    <td key={j} style={{
                      fontSize:8,color:'#111',
                      borderRight:j<colCount-1?'0.71px solid #9E9E9E':'none',
                      borderBottom:'0.71px solid #9E9E9E',
                      height:mm(rowH),lineHeight:mm(rowH)+'px',
                      padding:'0 3px',overflow:'hidden',whiteSpace:'nowrap',
                      textAlign:j===0?'center':j>=rowData.indexOf(rowData[rowData.length-4])?'right':'left',
                      fontWeight:j===colCount-1?600:j===1?500:400
                    }}>{v}</td>
                  ))}
                </tr>);
              })}
            </tbody>
          </table>
        </div>);
      })()}

      {/* Notes */}
      <div style={{position:'absolute',left:mm(13.651),top:mm(notesY),fontSize:8,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>Notes :</div>
      <div style={{position:'absolute',left:mm(24),top:mm(notesY),right:mm(12),fontSize:8,color:'#111',overflow:'hidden',whiteSpace:'nowrap',textOverflow:'ellipsis'}}>{doc.notes||''}</div>

      {/* Sub Total */}
      <div style={{position:'absolute',left:mm(146.775),top:mm(subTotalY),fontSize:8,color:'#111',whiteSpace:'nowrap'}}>Sub Total</div>
      <div style={{position:'absolute',right:mm(13),top:mm(subTotalY),fontSize:8,color:'#111',whiteSpace:'nowrap',textAlign:'right'}}>{fmt(total)}</div>

      {/* Total */}
      <div style={{position:'absolute',left:mm(151.252),top:mm(totalY),fontSize:9,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>Total</div>
      <div style={{position:'absolute',right:mm(13),top:mm(totalY),fontSize:9,fontWeight:700,color:'#111',whiteSpace:'nowrap',textAlign:'right'}}>{sym}{fmt(total)}</div>

      {/* HR4 */}
      <HR top={totalWordsY-1}/>

      {/* Total In Words */}
      {(doc.currency==='GBP'||isSalesQuote||isPO)&&<>
        <div style={{position:'absolute',left:mm(13.651),top:mm(totalWordsY),fontSize:8,fontWeight:700,color:'#111',whiteSpace:'nowrap'}}>Total In Words :</div>
        <div style={{position:'absolute',left:mm(39),top:mm(totalWordsY),fontSize:8,color:'#111',whiteSpace:'nowrap'}}>{toW(total,doc.currency||'GBP')}</div>
      </>}

      {/* Bank Details - only for invoices and sales quotes, NOT for purchase quotes */}
      {!isPQ&&<>
        {/* HR5 */}
        <HR top={bankY-2}/>

        {/* Bank Details */}
        <div style={{position:'absolute',left:mm(13.651),top:mm(bankY),fontSize:8,color:'#111',lineHeight:'11px'}}>Account Number: {defaultBank.accountNumber||''}</div>
        {String(defaultBank.iban||'').trim()&&<div style={{position:'absolute',left:mm(13.651),top:mm(bankY+3.267),fontSize:8,color:'#111',lineHeight:'11px'}}>IBAN: {defaultBank.iban}</div>}
        <div style={{position:'absolute',left:mm(13.651),top:mm(bankY+(String(defaultBank.iban||'').trim()?6.533:3.267)),fontSize:8,color:'#111',lineHeight:'11px'}}>BIC: {defaultBank.bic||''}</div>

        {/* HR6 */}
        <HR top={line6Y}/>
      </>}

      {/* Signature - if enabled and available */}
      {doc.signatureEnabled&&activeSignature&&(()=>{
        const sigY=footerY-35;
        return(<>
          <img src={activeSignature} alt="Signature" style={{position:'absolute',left:mm(150),top:mm(sigY),width:mm(45.93),height:mm(29.59),objectFit:'contain'}}/>
        </>);
      })()}

      {/* Footer */}
      <div style={{position:'absolute',left:mm(50.694),top:mm(footerY),fontSize:8,color:'#111',display:'flex',gap:0,alignItems:'center',whiteSpace:'nowrap'}}>
        <span>web: {co.website||'www.greenmed.uk'}</span>
        <span style={{margin:'0 4px'}}>|</span>
        <span>e-mail: {co.email||'info@greenmed.uk'}</span>
        <span style={{margin:'0 4px'}}>|</span>
        <span>Tel: {co.phone||'+44 750 751 6818'}</span>
      </div>
    </div>
  );
}

// itemNote (optional): it=>text shown in small print under a line's description (in-app only, never on the PDF)
function DocSummaryBody({doc,co,docType,itemNote}){
  const isSrc=docType==='src_quote'||docType==='src_invoice'; // group company's source quote / invoice (supplier side, no ship-to)
  const sym=CURR[doc.currency]||'£';
  const totals=docTotals(doc);
  const total=totals.total;
  const isInv=docType==='invoice';
  const isPO=docType==='po';
  const isPQ=docType==='quote';

  // On-screen summary only, so it follows the interface language; the PDF is built by buildStandardPDF and stays English
  const typeLabel=tr(isSrc?(docType==='src_quote'?'Sub-supplier Quote':'Sub-supplier Invoice'):isInv?'Commercial Invoice':docType==='sales_quote'?'Sales Quotation':isPO?'Purchase Order':isPQ?'Received Quote':'Document');

  const partyLabel=(isPO||isPQ||isSrc)?tr('Supplier'):tr('Bill To');
  const partyCompany=(isPO||isPQ||isSrc)?(doc.supplierCompany||doc.supplier||'—'):((doc.client&&(doc.client.company||doc.client.name))||'—');
  const partyContact=(isPO||isPQ||isSrc)?(doc.supplierContact||''):((doc.client&&doc.client.contact)||'');
  const partyEmail=(isPO||isPQ||isSrc)?(doc.supplierEmail||doc.email||''):((doc.client&&doc.client.email)||'');
  const partyAddr=(isPO||isPQ||isSrc)?(doc.supplierAddress||''):((doc.client&&doc.client.address)||'');

  const hasShipTo=!isSrc&&(((doc.shipToEnabled||doc.shipTo)&&!isPO)||isPQ||isPO);
  const shipTo=doc.shipTo||{};

  const statusMap={draft:'b-draft',sent:'b-sent',approved:'b-approved',paid:'b-paid',received:'b-received',locked:'b-locked',declined:'b-declined',cancelled:'b-cancelled','po-created':'b-po-created',pending:'b-pending',closed:'b-closed',overdue:'b-overdue'};
  const statusClass=statusMap[doc.status]||'b-draft';
  const statusLabel=doc.status?((SM[doc.status]&&SM[doc.status].l)||(doc.status.charAt(0).toUpperCase()+doc.status.slice(1).replace(/-/g,' '))):tr('Draft');

  return(
        <div className="pv2-wrap" lang={LANG}>

          <div className="pv2-hdr">
            <div className="pv2-hdr-left">
              <div className="pv2-type-label">{typeLabel}</div>
              <div className="pv2-docnum">{doc.number||'—'}</div>
            </div>
            <div className="pv2-hdr-right">
              <div className="pv2-hdr-badges">
                {isInv&&doc.quoteNum&&<span className="pv2-linked">{tr('From {0}',doc.quoteNum)}</span>}
                {doc.status&&<span className={`bdg ${statusClass}`}>{statusLabel}</span>}
              </div>
              <div className="pv2-hdr-meta">
                <span><b>{fmtD(doc.date||td())}</b></span>
                <span className="pv2-hdr-sep">·</span>
                <span>{doc.currency||'GBP'} ({sym})</span>
                {(doc.validity||(docType==='sales_quote'&&doc.validUntil))&&<><span className="pv2-hdr-sep">·</span><span>{tr('Valid until')} <b>{doc.validity||fmtD(doc.validUntil)}</b></span></>}
                {doc.project&&<><span className="pv2-hdr-sep">·</span><span>{doc.project}</span></>}
              </div>
            </div>
          </div>

          <div className="pv2-meta">
            <div className="pv2-meta-card">
              <div className="pv2-meta-label">{partyLabel}</div>
              <div className="pv2-meta-value lg">{partyCompany}</div>
              {partyContact&&<div className="pv2-meta-sub">{partyContact}</div>}
              {partyEmail&&<div className="pv2-meta-sub">{partyEmail}</div>}
              {partyAddr&&<div className="pv2-meta-sub addr">{partyAddr}</div>}
            </div>
            {hasShipTo&&(shipTo.company||shipTo.contact)&&(
              <div className="pv2-meta-card">
                <div className="pv2-meta-label">{tr('Ship To')}</div>
                {shipTo.company&&<div className="pv2-meta-value lg">{shipTo.company}</div>}
                {shipTo.contact&&<div className="pv2-meta-sub">{shipTo.contact}</div>}
                {shipTo.email&&<div className="pv2-meta-sub">{shipTo.email}</div>}
                {shipTo.address&&<div className="pv2-meta-sub addr">{shipTo.address}</div>}
              </div>
            )}
          </div>

          <div className="pv2-section">
            <div className="pv2-sec-title">{tr('Line Items')}</div>
            <div style={{borderRadius:8,overflow:'hidden',border:'1px solid var(--g200)'}}>
              <table className="pv2-tbl">
                <thead><tr>
                  <th style={{width:'13%'}}>{tr('Item')}</th>
                  <th style={{width:'37%'}}>{tr('Description')}</th>
                  <th style={{width:'9%',textAlign:'right'}}>{tr('Qty')}</th>
                  <th style={{width:'8%'}}>{tr('Unit')}</th>
                  <th style={{width:'14%',textAlign:'right'}}>{tr('Unit Price')}</th>
                  <th style={{width:'14%',textAlign:'right',paddingRight:16}}>{tr('Total')}</th>
                </tr></thead>
                <tbody>{(doc.items||[]).map((it,i)=>(
                  <tr key={it.id||i}>
                    <td style={{fontFamily:'monospace',fontSize:11,color:'var(--g500)',whiteSpace:'nowrap'}}>{it.item||'—'}</td>
                    <td style={{color:'var(--g800)',whiteSpace:'pre-line'}}>{it.desc||'—'}{isSrc&&it.brand&&<span className="it-brand"> · {it.brand}</span>}{itemNote&&itemNote(it)&&<div className="pv2-itemnote">{itemNote(it)}</div>}</td>
                    <td style={{textAlign:'right',color:'var(--g700)'}}>{it.qty||'1'}</td>
                    <td style={{fontSize:11,color:'var(--g400)'}}>{it.unit||''}</td>
                    <td style={{textAlign:'right',fontWeight:500,color:'var(--g800)',fontVariantNumeric:'tabular-nums'}}>{sym}{fmt(+(it.price||0))}</td>
                    <td style={{textAlign:'right',fontWeight:700,color:'var(--dk)',paddingRight:16,fontVariantNumeric:'tabular-nums'}}>{sym}{fmt(lt(it))}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <div className="pv2-totals">
              {(totals.groups.length>0||totals.disc>0)&&<div className="pv2-vat"><span>{tr('Sub Total')} {sym}{fmt(totals.sub)}</span>{totals.disc>0&&<span>{discLabel(totals)} −{sym}{fmt(totals.disc)}</span>}{totals.groups.map(g=><span key={g.rate}>{tr('VAT ({0}%)',g.rate)} {sym}{fmt(g.vat)}</span>)}</div>}
              <div className="pv2-totbox">
                <span className="pv2-totlbl">{tr('Total')}</span>
                <span className="pv2-totamt">{sym}{fmt(total)}</span>
              </div>
            </div>
          </div>

          {(doc.paymentTerms||doc.deliveryTime)&&(
            <div className="pv2-section">
              <div className="pv2-sec-title">{tr('Terms')}</div>
              <div className="pv2-notes">
                {doc.paymentTerms&&<div style={{whiteSpace:'pre-line'}}><b>{tr('Payment Terms')}:</b> {doc.paymentTerms}</div>}
                {doc.deliveryTime&&<div><b>{tr('Delivery Time')}:</b> {doc.deliveryTime}</div>}
              </div>
            </div>
          )}
          {doc.notes&&(
            <div className="pv2-section">
              <div className="pv2-sec-title">{tr('Notes')}</div>
              <div className="pv2-notes">{doc.notes}</div>
            </div>
          )}

        </div>
  );
}

function Preview({doc,co,docType,onBack,onEdit,pdfOpts}){
  return(
    <div>
      <div className="pvbar no-print">
        <SidebarToggle className="sb-toggle-form"/><Btn v="bgh bsm" onClick={onBack}><Ico n="back"/>{tr("Back")}</Btn>
        {onEdit&&<Btn v="bgh bsm" onClick={onEdit}><Ico n="edit"/>{tr("Edit")}</Btn>}
        <div style={{flex:1}}/>
        <Btn v="bp bsm" onClick={()=>savePDF(doc,co,docType,pdfOpts)}><Ico n="dl"/>{tr("Save PDF")}</Btn>
      </div>
      <div className="pv2-outer">
        <DocSummaryBody doc={doc} co={co} docType={docType}/>
      </div>
    </div>
  );
}

// noPdf: records that are only filed, never printed (source quotes / invoices)
function DocQuickModal({doc,co,docType,onClose,onEdit,onDelete,extraActions,pdfOpts,itemNote,noPdf}){
  useEscape(onClose);
  // Number and status are already at the top of the summary card, so the dialog has no header bar of its own;
  // it closes with Close, Escape or a click outside
  return(
    <div className="gdlg-bg" style={{zIndex:2000,padding:20}} onClick={onClose}>
      <div className="glass gmodal gq" role="dialog" aria-modal="true" aria-label={doc.number||undefined} onClick={e=>e.stopPropagation()}>
        <div className="gq-b">
          <DocSummaryBody doc={doc} co={co} docType={docType} itemNote={itemNote}/>
        </div>
        <div className="gq-f">
          {onDelete&&<Btn v="bgh bsm gq-del" onClick={onDelete}><Ico n="trash"/>{tr("Delete")}</Btn>}
          <div style={{flex:1}}/>
          <Btn v="bgh bsm" onClick={onClose}>{tr("Close")}</Btn>
          {onEdit&&<Btn v="bgh bsm" onClick={onEdit}>{tr("Edit")}</Btn>}
          {(extraActions||[]).map((a,i)=><Btn key={i} v="bgh bsm" onClick={a.onClick}>{a.label}</Btn>)}
          {!noPdf&&<Btn v="bp bsm" onClick={()=>savePDF(doc,co,docType,pdfOpts)}><Ico n="dl"/>{tr("Download PDF")}</Btn>}
        </div>
      </div>
    </div>
  );
}

// Generic line items editor
// match (optional): {options:[{key,label}]} adds a "Customer Item" column whose select stores the chosen key
// in item.sqKey. Several lines may pick the same customer item (the parts of a set); each option says how many
// other lines already point at it.
// "Discount (10%)" for one rate across the lines, plain "Discount" when they differ
// Settings → PDF Templates: decimal places of the Qty column on the PDFs (c: the settings draft, s: its setter)
function QtyDecimalsField({c,s}){
  return(<div className="st-qty">
    <Fld label={tr("Quantity decimal places")}>
      <select className="fi" value={qtyDec(c)} onChange={e=>s('qtyDecimals',+e.target.value)}>
        {QTY_DECIMALS.map(d=><option key={d} value={d}>{d} — {fmtQty(600,{qtyDecimals:d})}</option>)}
      </select>
    </Fld>
    <p className="st-note st-qty-note">{tr("How many digits the Qty column shows after the decimal point on PDFs.")}</p>
  </div>);
}
const discLabel=t=>typeof t.discRate==='number'&&t.discRate>0?tr("Discount ({0}%)",t.discRate):tr("Discount");
// totals: docTotals(...) of the document, to show Sub Total / Discount / VAT per rate / Total when they apply
// vat: {def} adds a VAT % column (empty = the document's default rate, shown as the placeholder)
// disc: {def} adds a Disc. % column the same way
// brand: adds a Brand column after the description
// multi: the description takes several lines (Shift+Enter), see LineText
// charge (optional): {cats:[{id,label}], guess:desc=>category id ('' for none) or undefined} lets a line be a charge
// (packing, freight…) instead of a product: kind 'charge' with an expense category (expCatId). "Add Charge" adds one;
// its Customer Item column then lists the expense categories instead of the customer items, since a charge is never
// matched to a customer line. A line whose description reads like a charge becomes one by itself (kindAuto) until a
// choice is made in that column.
// reorder: a grip at the start of each line moves it, by dragging or with Alt+↑ / Alt+↓
// split (with match): a line may be split across several customer items by quantity (sqSplit: [{key, qty}], sqKey the
// first of them), e.g. a supplier's 2 microscopes for customer items #24 and #7; a transfer turns it into one line each.
// expense: {groups:[{label?, names:[category name]}]} — an expense invoice: the Item column becomes the line's
// expense category (it.category, an expense category name), picked from the Expenses list
function ItemsEditor({items,setItems,currency,readOnly,match,totals,vat,disc,brand,multi,charge,reorder,split,expense}){
  const sym=CURR[currency]||'£';
  const si=(id,f,v)=>setItems(items.map(i=>i.id===id?{...i,[f]:v}:i));
  const addL=()=>setItems([...items,{id:uid(),item:'',desc:'',qty:'1',unit:'',price:'',...(expense?{category:''}:{})}]);
  const rmL=id=>setItems(items.filter(i=>i.id!==id));
  const total=dt(items);
  // The optional columns (Brand, Disc. %, VAT %) take their width from the description
  const opt=(vat?6:0)+(disc?6:0);
  const rates=[...(disc?[['Disc. %','6%']]:[]),...(vat?[['VAT %','6%']]:[])];
  const mcol=!!(match||charge),mHead=match?(charge?'Customer Item / Charge':'Customer Item'):'Charge';
  const heads=brand
    ?[['Item','12%'],['Description',Math.max(49-11-(mcol?18:0)-opt,10)+'%'],['Brand','11%'],...(mcol?[[mHead,'18%']]:[]),
      ['Qty','7%'],['Unit','7%'],['Unit Price','11%'],...rates,['Total','10%'],['','4%']]
    :mcol
    ?[['Item','11%'],['Description',Math.max(22-opt,12)+'%'],[mHead,'20%'],['Qty','7%'],['Unit','7%'],['Unit Price','11%'],...rates,['Total','10%'],['','4%']]
    :expense
    ?[['Expense','24%'],['Description',(18-opt)+'%'],['Qty','8%'],['Unit','9%'],['Unit Price','12%'],...rates,['Total','11%'],['','4%']]
    :[['Item','13%'],['Description',(27-opt)+'%'],['Qty','8%'],['Unit','9%'],['Unit Price','12%'],...rates,['Total','11%'],['','4%']];
  // Line moving: the line being dragged, and the line it would land before / after
  const canMove=reorder&&!readOnly&&items.length>1;
  const[drag,setDrag]=useState(null);
  const[over,setOver]=useState(null); // {id, after}
  const moveTo=(id,toIdx)=>{const from=items.findIndex(i=>i.id===id);if(from<0)return;const n=items.filter(i=>i.id!==id);n.splice(Math.max(0,Math.min(toIdx,n.length)),0,items[from]);setItems(n);};
  const dropOn=(target,after)=>{
    if(!drag||drag===target){setDrag(null);setOver(null);return;}
    const rest=items.filter(i=>i.id!==drag);const t=rest.findIndex(i=>i.id===target);
    moveTo(drag,t+(after?1:0));setDrag(null);setOver(null);
  };
  const gripKey=(e,it)=>{
    if(!e.altKey||(e.key!=='ArrowUp'&&e.key!=='ArrowDown'))return;
    e.preventDefault();
    const i=items.findIndex(x=>x.id===it.id),j=i+(e.key==='ArrowUp'?-1:1);
    if(j<0||j>=items.length)return;
    moveTo(it.id,j);
    const btn=e.currentTarget;setTimeout(()=>btn.focus(),0);
  };
  const rowDrag=it=>!canMove?{}:{
    className:(drag===it.id?'ie-dragging ':'')+(over&&over.id===it.id&&drag!==it.id?(over.after?'ie-drop-after':'ie-drop-before'):''),
    onDragOver:e=>{if(!drag)return;e.preventDefault();e.dataTransfer.dropEffect='move';const r=e.currentTarget.getBoundingClientRect(),after=e.clientY>r.top+r.height/2;
      if(!over||over.id!==it.id||over.after!==after)setOver({id:it.id,after});},
    onDrop:e=>{e.preventDefault();dropOn(it.id,over&&over.id===it.id?over.after:false);}
  };
  const keysOf=x=>x.sqSplit&&x.sqSplit.length>1?x.sqSplit.map(a=>a.key):x.sqKey?[x.sqKey]:[];
  const usedKeys=it=>items.reduce((m,x)=>{if(x.id!==it.id)keysOf(x).forEach(k=>{m[k]=(m[k]||0)+1;});return m;},{});
  // Split dialog: the line being split and its draft rows
  const[splitDlg,setSplitDlg]=useState(null); // {id, rows:[{key,qty}]}
  const SPLIT='__split__';
  const openSplit=it=>setSplitDlg({id:it.id,rows:it.sqSplit&&it.sqSplit.length>1?it.sqSplit.map(a=>({...a})):[{key:it.sqKey||'',qty:String(it.qty||'1')},{key:'',qty:''}]});
  const saveSplit=()=>{const ok=splitDlg.rows.filter(r=>r.key&&+r.qty>0);
    setItems(items.map(i=>i.id!==splitDlg.id?i:ok.length>1?{...i,sqKey:ok[0].key,sqSplit:ok.map(r=>({key:r.key,qty:String(+r.qty)}))}:{...i,sqKey:ok[0]?ok[0].key:'',sqSplit:undefined}));
    setSplitDlg(null);};
  const setDesc=(it,v)=>setItems(items.map(i=>{
    if(i.id!==it.id)return i;
    const n={...i,desc:v};
    if(!charge||i.sqKey||(i.kind&&!i.kindAuto))return n;
    const g=charge.guess(v);
    return g===undefined?(i.kindAuto?{...n,kind:'',kindAuto:false,expCatId:''}:n):{...n,kind:'charge',kindAuto:true,expCatId:g};
  }));
  const pickLine=(it,v)=>{if(v===SPLIT){openSplit(it);return;}setItems(items.map(i=>i.id!==it.id?i:{...i,kind:i.kind||'',kindAuto:false,sqKey:v,sqSplit:undefined}));};
  // A charge's category; PRODUCT turns it back into a product line
  const PRODUCT='__product__';
  const pickCat=(it,v)=>setItems(items.map(i=>i.id!==it.id?i:v===PRODUCT?{...i,kind:'product',kindAuto:false,expCatId:''}:{...i,kind:'charge',kindAuto:false,expCatId:v}));
  const addCharge=()=>setItems([...items,{id:uid(),item:'',desc:'',qty:'1',unit:'',price:'',kind:'charge',expCatId:''}]);
  return(<>
    <div className="iw">
      <table className="ie">
        <thead><tr>{canMove&&<th className="ie-grip-col"/>}{heads.map(([h,w],i)=><th key={i} style={{textAlign:['Qty','Unit Price','Disc. %','VAT %','Total'].includes(h)?'right':'left',width:w}}>{h&&tr(h)}</th>)}</tr></thead>
        <tbody onKeyDown={readOnly?undefined:onLineEnter(items,setItems,()=>({id:uid(),item:'',desc:'',qty:'1',unit:'',price:''}))}>{items.map(it=><tr key={it.id} data-line={it.id} {...rowDrag(it)}>
          {canMove&&<td className="ie-grip-col">
            <button type="button" className="ie-grip" draggable title={tr("Drag to move (Alt+↑ / Alt+↓)")} aria-label={tr("Move line")}
              onDragStart={e=>{setDrag(it.id);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',it.id);const tr_=e.currentTarget.closest('tr');if(tr_)e.dataTransfer.setDragImage(tr_,16,tr_.offsetHeight/2);}}
              onDragEnd={()=>{setDrag(null);setOver(null);}} onKeyDown={e=>gripKey(e,it)}>
              <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true"><circle cx="3" cy="3" r="1.3"/><circle cx="7" cy="3" r="1.3"/><circle cx="3" cy="8" r="1.3"/><circle cx="7" cy="8" r="1.3"/><circle cx="3" cy="13" r="1.3"/><circle cx="7" cy="13" r="1.3"/></svg>
            </button></td>}
          <td>{expense
            ?<select className="ie-exp" value={it.category||''} onChange={e=>si(it.id,'category',e.target.value)} disabled={readOnly} aria-label={tr("Expense")} title={it.category||''}
              style={{width:'100%',color:it.category?'var(--g800)':'var(--g400)'}}>
              <option value="">{tr("— Select expense —")}</option>
              {expense.groups.map((g,gi)=>g.label?<optgroup key={gi} label={g.label}>{g.names.map(n=><option key={n} value={n}>{n}</option>)}</optgroup>:g.names.map(n=><option key={n} value={n}>{n}</option>))}
              {it.category&&!expense.groups.some(g=>g.names.includes(it.category))&&<option value={it.category}>{tr("{0} (deleted)",it.category)}</option>}
            </select>
            :<input value={it.item||''} onChange={e=>si(it.id,'item',e.target.value)} placeholder={tr("Product...")} readOnly={readOnly}/>}</td>
          <td>{multi
            ?<LineText value={it.desc||''} onChange={e=>setDesc(it,e.target.value)} placeholder={tr("Description...")} readOnly={readOnly}/>
            :<input value={it.desc||''} onChange={e=>setDesc(it,e.target.value)} placeholder={tr("Description...")} readOnly={readOnly}/>}</td>
          {brand&&<td><input value={it.brand||''} onChange={e=>si(it.id,'brand',e.target.value)} placeholder={tr("Brand...")} readOnly={readOnly}/></td>}
          {mcol&&<td>{(()=>{const used=usedKeys(it),opts=match?match.options:[];
            if(charge&&it.kind==='charge'){const cat=charge.cats.find(c=>c.id===it.expCatId);return(
              <div className="ie-charge"><span className="ie-charge-tag">{tr("Charge")}</span>
                <select value={it.expCatId||''} onChange={e=>pickCat(it,e.target.value)} disabled={readOnly} title={cat?cat.label.trim():tr("Expense category")}
                  style={{color:it.expCatId?'var(--g800)':'var(--g400)'}} aria-label={tr("Expense category")}>
                  <option value="">{tr("— Category —")}</option>
                  {charge.cats.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
                  {it.expCatId&&!cat&&<option value={it.expCatId}>{tr("(category deleted)")}</option>}
                  {!readOnly&&<option value={PRODUCT}>{tr("↩ Make it a product line")}</option>}
                </select></div>);}
            if(!match)return <span style={{color:'var(--g300)',padding:'0 8px'}}>—</span>;
            if(split&&it.sqSplit&&it.sqSplit.length>1){const sum=it.sqSplit.reduce((t,a)=>t+(+a.qty||0),0),off=sum!==(+it.qty||0);
              const lbl=k=>{const o=opts.find(o=>o.key===k);return o?o.label.split(' ')[0]:'?';};return(
              <button type="button" className={'ie-split'+(off?' off':'')} onClick={()=>openSplit(it)} disabled={readOnly} title={it.sqSplit.map(a=>((opts.find(o=>o.key===a.key)||{}).label||a.key)+' ×'+a.qty).join('\n')}>
                {it.sqSplit.map(a=>lbl(a.key)+' ×'+a.qty).join(' · ')}{off&&' ⚠'}</button>);}
            return(
            <select value={it.sqKey||''} onChange={e=>pickLine(it,e.target.value)} disabled={readOnly} title={(opts.find(o=>o.key===it.sqKey)||{}).label||''}
              style={{width:'100%',color:it.sqKey?'var(--g800)':'var(--g400)'}}>
              <option value="">{tr("— Not matched —")}</option>
              {opts.map(o=><option key={o.key} value={o.key}>{o.label}{used[o.key]?` (${tr("+{0} line(s)",used[o.key])})`:''}</option>)}
              {it.sqKey&&!opts.some(o=>o.key===it.sqKey)&&<option value={it.sqKey}>{tr("(item no longer in quotation)")}</option>}
              {split&&!readOnly&&<option value={SPLIT}>{tr("Split across several items…")}</option>}
            </select>);})()}</td>}
          <td><input type="number" value={it.qty} onChange={e=>si(it.id,'qty',e.target.value)} min="0" step=".01" style={{textAlign:'right'}} readOnly={readOnly}/></td>
          <td><input value={it.unit||''} onChange={e=>si(it.id,'unit',e.target.value)} placeholder="pcs" readOnly={readOnly}/></td>
          <td><input type="number" value={it.price} onChange={e=>si(it.id,'price',e.target.value)} min="0" step=".01" placeholder="0.00" style={{textAlign:'right'}} readOnly={readOnly}/></td>
          {disc&&<td><input value={it.discRate||''} onChange={e=>si(it.id,'discRate',e.target.value.replace(/[^\d.,]/g,''))} placeholder={disc.def||'0'} inputMode="decimal" style={{textAlign:'right'}} readOnly={readOnly} aria-label={tr("Disc. %")}/></td>}
          {vat&&<td><input value={it.vatRate||''} onChange={e=>si(it.id,'vatRate',e.target.value.replace(/[^\d.,]/g,''))} placeholder={vat.def||'0'} inputMode="decimal" style={{textAlign:'right'}} readOnly={readOnly} aria-label={tr("VAT %")}/></td>}
          <td className="lt">{sym}{fmt(lt(it))}</td>
          {!readOnly&&<td style={{textAlign:'center'}}>{items.length>1&&<button className="dlb" onClick={()=>rmL(it.id)}>×</button>}</td>}
        </tr>)}</tbody>
      </table>
    </div>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center'}}>
      {!readOnly?<div style={{display:'flex',gap:8}}><Btn v="bgh bsm" onClick={addL}><Ico n="plus"/>{tr("Add Line")}</Btn>
        {charge&&<Btn v="bgh bsm" onClick={addCharge}><Ico n="plus"/>{tr("Add Charge")}</Btn>}</div>:<div/>}
      {splitDlg&&match&&(()=>{const it=items.find(i=>i.id===splitDlg.id);if(!it)return null;const opts=match.options;
        const rows=splitDlg.rows,setRow=(i,p)=>setSplitDlg(d=>({...d,rows:d.rows.map((r,j)=>j===i?{...r,...p}:r)}));
        const sum=rows.reduce((t,r)=>t+(r.key?+r.qty||0:0),0),qty=+it.qty||0,dup=rows.filter(r=>r.key).some((r,i,a)=>a.findIndex(x=>x.key===r.key)!==i);
        return(<div className="mt-overlay" onClick={()=>setSplitDlg(null)}>
          <div className="mt-dialog" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
            <div className="mt-dialog-h"><div><div className="mt-dialog-k">{tr("Split across several items")}</div><div className="mt-dialog-t">{it.desc||it.item||'—'} · {it.qty} {it.unit||''}</div>
              <div className="mt-dialog-n">{tr("The line stays one line here; a transfer turns it into one line per customer item.")}</div></div>
              <button className="ab" onClick={()=>setSplitDlg(null)} aria-label={tr("Close")}><Ico n="x"/></button></div>
            <div className="mt-dialog-b">
              {rows.map((r,i)=><div key={i} className="ie-split-row">
                <select className="fi" value={r.key} onChange={e=>setRow(i,{key:e.target.value})} aria-label={tr("Customer Item")}>
                  <option value="">{tr("— Customer item —")}</option>{opts.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}</select>
                <input className="fi" type="number" min="0" step="1" value={r.qty} onChange={e=>setRow(i,{qty:e.target.value})} placeholder="0" aria-label={tr("Qty")}/>
                <button type="button" className="ab danger" onClick={()=>setSplitDlg(d=>({...d,rows:d.rows.filter((_,j)=>j!==i)}))} aria-label={tr("Remove")} title={tr("Remove")}><Ico n="x"/></button>
              </div>)}
              <div><Btn v="bgh bsm" type="button" onClick={()=>setSplitDlg(d=>({...d,rows:[...d.rows,{key:'',qty:''}]}))}><Ico n="plus"/>{tr("Add item")}</Btn></div>
              <div className={sum===qty?'ie-split-sum ok':'ie-split-sum'}>{tr("Total {0} / {1}",sum,qty)}{sum===qty?' ✓':sum<qty?' — '+tr("the rest is transferred unmatched"):' — '+tr("more than the line's quantity")}</div>
              {dup&&<div className="mt-none">{tr("A customer item is picked twice")}</div>}
            </div>
            <div className="mt-dialog-f">
              {it.sqSplit&&it.sqSplit.length>1&&<Btn v="bgh bsm" onClick={()=>{setItems(items.map(i=>i.id!==it.id?i:{...i,sqSplit:undefined}));setSplitDlg(null);}} style={{marginRight:'auto'}}>{tr("Remove split")}</Btn>}
              <Btn v="bgh bsm" onClick={()=>setSplitDlg(null)}>{tr("Cancel")}</Btn>
              <Btn v="bp bsm" disabled={dup||sum>qty||!rows.some(r=>r.key&&+r.qty>0)} onClick={saveSplit}>{tr("Save")}</Btn>
            </div>
          </div>
        </div>);})()}
      {totals&&(totals.groups.length>0||totals.disc>0)
        ?<div className="totbox totbox-vat">
          <span className="totlbl">{tr("Sub Total")}</span><span className="totsub">{sym}{fmt(totals.sub)}</span>
          {totals.disc>0&&<><span className="totlbl">{discLabel(totals)}</span><span className="totsub">−{sym}{fmt(totals.disc)}</span></>}
          {totals.groups.map(g=><React.Fragment key={g.rate}><span className="totlbl">{tr("VAT ({0}%)",g.rate)}</span><span className="totsub">{sym}{fmt(g.vat)}</span></React.Fragment>)}
          <span className="totlbl">{tr("Total")}</span><span className="totamt">{sym}{fmt(totals.total)}</span>
        </div>
        :<div className="totbox"><span className="totlbl">{tr("Total")}</span><span className="totamt">{sym}{fmt(total)}</span></div>}
    </div>
  </>);
}
