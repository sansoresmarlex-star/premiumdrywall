// Shared script for every page (index.html, gallery.html, faq.html).
// Every lookup is guarded: gallery.html and faq.html have no form and no service list.
(function(){
  var t=document.getElementById('menuToggle'),l=document.getElementById('navLinks');
  if(t&&l){
    t.addEventListener('click',function(){var open=l.classList.toggle('open');t.setAttribute('aria-expanded',open?'true':'false')});
    l.querySelectorAll('a').forEach(function(a){a.addEventListener('click',function(){l.classList.remove('open');t.setAttribute('aria-expanded','false')})});
    // Escape closes the mobile menu and hands focus back to the button
    document.addEventListener('keydown',function(e){
      if(e.key==='Escape'&&l.classList.contains('open')){ l.classList.remove('open'); t.setAttribute('aria-expanded','false'); t.focus(); }
    });
  }
  var yr=document.getElementById('year');
  if(yr) yr.textContent=new Date().getFullYear();

  // Floating call button: hidden until the visitor scrolls ~300px, so it never covers
  // the hero text at load. It is position:fixed, so showing it moves nothing.
  var fab=document.querySelector('.fab');
  if(fab){
    var fabCheck=function(){ fab.classList.toggle('wait',(window.scrollY||window.pageYOffset)<300); };
    fabCheck();
    window.addEventListener('scroll',fabCheck,{passive:true});
  }

  // Landing page only: mark the nav link for the section being read (aria-current="location",
  // styled in site.css). Only in-page links (#id) whose section exists are watched; links to
  // other pages are left alone, and so is a link already marked aria-current="page".
  if(l&&'IntersectionObserver' in window){
    var links={}, any=false;
    l.querySelectorAll('a[href^="#"]').forEach(function(a){
      var id=a.getAttribute('href').slice(1);
      if(id&&document.getElementById(id)){ links[id]=a; any=true; }
    });
    if(any){
      var spy=new IntersectionObserver(function(entries){
        entries.forEach(function(en){
          var a=links[en.target.id];
          if(!a) return;
          if(en.isIntersecting){ for(var k in links) links[k].removeAttribute('aria-current'); a.setAttribute('aria-current','location'); }
          else a.removeAttribute('aria-current');
        });
      },{rootMargin:'-45% 0px -50% 0px'});
      for(var id in links) spy.observe(document.getElementById(id));
    }
  }

  // Clicking a service row, or opening the page with ?service=Demolition, picks that
  // service in the estimate form. Names must match an <option> in #service.
  var svcSel=document.getElementById('service');
  function pickService(name){
    if(!svcSel||!name) return;
    for(var i=0;i<svcSel.options.length;i++){
      if(svcSel.options[i].text.toLowerCase()===name.toLowerCase()){ svcSel.selectedIndex=i; return; }
    }
  }
  if(svcSel){
    document.querySelectorAll('.svc[data-service]').forEach(function(a){
      // The row links to the form itself (#estimateForm), not the top of the contact section,
      // so on a phone the picked service is on screen when the scroll ends.
      a.addEventListener('click',function(){
        pickService(a.getAttribute('data-service'));
        svcSel.classList.remove('picked'); void svcSel.offsetWidth; svcSel.classList.add('picked');
      });
    });
    try{ pickService(new URLSearchParams(location.search).get('service')); }catch(e){}
  }

  // After FormSubmit sends the email, bounce back here with ?sent=1 and show a thank-you
  // Default is the production URL (works with JS off); override so local/staging returns here too.
  var nx=document.getElementById('nextUrl');
  if(nx && location.protocol.indexOf('http')===0) nx.value=location.origin+location.pathname+'?sent=1#contact';
  var sn=document.getElementById('sentNote');
  if(sn && location.search.indexOf('sent=1')>-1){
    sn.classList.add('show');
    try{ history.replaceState(null,'',location.pathname+'#contact'); }catch(e){}
    // Do not rely on the browser's #contact jump: on a phone it can land short of the note
    // (the page is still laying out), and the customer never sees the confirmation.
    var showSent=function(){ try{ sn.scrollIntoView({block:'center',behavior:'instant'}); }catch(e){ sn.scrollIntoView(); } };
    showSent(); window.addEventListener('load',showSent);
  }

  // Estimate form photo uploader
  (function(){
    var inp=document.getElementById('photos'), zone=document.getElementById('dropZone'),
        list=document.getElementById('fileList'), err=document.getElementById('fileErr'),
        form=document.getElementById('estimateForm');
    if(!inp||!zone||!list||!err||!form) return;
    // FormSubmit rejects any submission whose attachments sum over 10MB. Phone photos
    // run 3-5MB each, so they are downscaled below before they count against it.
    var MAX_FILES=5, MAX_TOTAL=10*1024*1024, MAX_DIM=1800, QUALITY=.82, busy=false;
    function fmt(b){ return b<1048576 ? Math.max(1,Math.round(b/1024))+' KB' : (b/1048576).toFixed(1)+' MB'; }
    function fileIcon(){ return '<svg class="ic" aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" stroke-width="1.7"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/></svg>'; }
    function render(){
      list.innerHTML=''; err.textContent='';
      var files=inp.files, total=0;
      for(var i=0;i<files.length;i++){
        total+=files[i].size;
        var li=document.createElement('li');
        li.innerHTML=fileIcon()+'<span class="fn"></span><span class="fs">'+fmt(files[i].size)+'</span>';
        li.querySelector('.fn').textContent=files[i].name;
        list.appendChild(li);
      }
      if(files.length>MAX_FILES) err.textContent='Please attach '+MAX_FILES+' files or fewer.';
      else if(total>MAX_TOTAL) err.textContent='Photos total '+fmt(total)+'. Please keep under 10 MB (try fewer images).';
    }
    // Only images and PDFs; 0-byte entries are dropped folders.
    function usable(f){ return f.size>0 && (/^image\//.test(f.type) || /\.pdf$/i.test(f.name)); }
    function setFiles(arr){
      try{ var dt=new DataTransfer(); arr.forEach(function(f){ dt.items.add(f); }); inp.files=dt.files; return true; }
      catch(e){ return false; } // Safari <14.1 can't assign FileList, originals stand
    }
    // Downscale an oversized photo so the whole request stays under FormSubmit's ceiling.
    function shrink(f){
      return new Promise(function(res){
        if(!/^image\/(jpe?g|png|webp)$/i.test(f.type)) return res(f);
        var url=URL.createObjectURL(f), img=new Image();
        img.onload=function(){
          var w=img.naturalWidth, h=img.naturalHeight, s=Math.min(1,MAX_DIM/Math.max(w,h));
          if(s===1 && f.size<=1200*1024){ URL.revokeObjectURL(url); return res(f); }
          try{
            var c=document.createElement('canvas');
            c.width=Math.round(w*s); c.height=Math.round(h*s);
            c.getContext('2d').drawImage(img,0,0,c.width,c.height);
            c.toBlob(function(b){
              URL.revokeObjectURL(url);
              if(!b || b.size>=f.size) return res(f);
              try{ res(new File([b],f.name.replace(/\.(png|webp|heic)$/i,'.jpg'),{type:'image/jpeg'})); }
              catch(e){ res(f); }
            },'image/jpeg',QUALITY);
          }catch(e){ URL.revokeObjectURL(url); res(f); }
        };
        img.onerror=function(){ URL.revokeObjectURL(url); res(f); };
        img.src=url;
      });
    }
    function intake(incoming,merge){
      var good=[], skipped=[];
      for(var i=0;i<incoming.length;i++){ (usable(incoming[i])?good:skipped).push(incoming[i]); }
      var all=(merge?Array.prototype.slice.call(inp.files):[]).concat(good);
      function warn(){ if(skipped.length) err.textContent='Skipped (not an image or PDF): '+skipped.map(function(f){return f.name;}).join(', '); }
      if(!all.length){ render(); warn(); return; }
      busy=true; list.innerHTML='<li>Optimizing photos…</li>'; err.textContent='';
      Promise.all(all.map(shrink)).then(function(out){
        busy=false; setFiles(out); render(); warn();
      });
    }
    inp.addEventListener('change',function(){ if(!busy) intake(inp.files,false); });
    // drag & drop
    ['dragenter','dragover'].forEach(function(e){ zone.addEventListener(e,function(ev){ev.preventDefault();zone.classList.add('drag');}); });
    ['dragleave','drop'].forEach(function(e){ zone.addEventListener(e,function(ev){ev.preventDefault();zone.classList.remove('drag');}); });
    zone.addEventListener('drop',function(ev){ if(ev.dataTransfer&&ev.dataTransfer.files.length&&!busy) intake(ev.dataTransfer.files,true); });
    // block submit if over limits, then guard against a double send
    form.addEventListener('submit',function(ev){
      if(busy){ ev.preventDefault(); err.textContent='Still optimizing your photos. One moment.'; return; }
      var files=inp.files, total=0;
      for(var i=0;i<files.length;i++) total+=files[i].size;
      if(files.length>MAX_FILES || total>MAX_TOTAL){ ev.preventDefault(); render(); err.scrollIntoView({block:'center'}); return; }
      var b=form.querySelector('button[type=submit]');
      if(b&&!b.disabled){
        var label=b.textContent;
        b.disabled=true; b.textContent='Sending…';
        setTimeout(function(){ b.disabled=false; b.textContent=label; },10000); // recover if the POST fails
      }
    });
  })();
})();
