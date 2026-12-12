/* A share never copies the current location or a session object. */
(() => {
  'use strict';
  const base=new URL('./',document.currentScript.src);
  const home=new URL('../',base), root='https://www.zaylist.com/';
  const themes={placez:['Placez','#C1FB68'],needz:['Needz','#7DE9EA'],gigz:['Gigz','#CC9CFF'],glitz:['Glitz','#FFCE88'],outzide:['OutZide','#FFA05B'],eventz:['Eventz','#FF80BB']};
  function publicUrl({world,id,url,board}){
    const valid=/^[a-z0-9_-]+$/i.test(id);
    if(!valid||!Object.hasOwn(themes,world))return;
    const paths={placez:'/directory/'+id,needz:'/needz?resource='+id,eventz:'/events/'+id,outzide:'/outzide/share/'+id,gigz:'/boardz?board=gigz&post=gigz:'+id};
    if(world==='glitz'&&['giftz','sellz'].includes(board))paths.glitz='/boardz?board='+board+'&post='+board+':'+id;
    if(!paths[world])return;
    const target=new URL(paths[world],root);
    if(url&&['placez','eventz'].includes(world)){
      const path=new URL(url,root).pathname;
      if(path===target.pathname||path.startsWith(target.pathname+'/'))target.pathname=path;
    }
    target.searchParams.set('via','share');
    return target.href;
  }
  async function embed(path){
    if(!path)return '';
    if(/^data:image\/(png|webp|jpeg);base64,/i.test(path))return path;
    const u=new URL(path,home);
    if(u.origin!==home.origin)return '';
    const r=await fetch(u,{credentials:'omit',referrerPolicy:'no-referrer'});
    if(!r.ok||!r.headers.get('content-type')?.startsWith('image/'))return '';
    const blob=await r.blob();
    if(blob.size>5500000)return '';
    return new Promise((done,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>done(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);
    });
  }
  async function png(record,key,url){
    const {world,title,detail,image}=record,[label,color]=themes[world];
    const [brand,photo,code]=await Promise.all([
      embed('/brand/family/zaylist-primary.svg'),
      embed(image).catch(()=>''),
      window.encodeZayQr(url)
    ]);
    const visual=photo||await embed('/brand/family/'+({placez:'our-placez',needz:'needz',glitz:'our-boardz',gigz:'gigz',eventz:'zaylist-primary',outzide:'outz'}[world])+'.svg').catch(()=>'');
    const canvas=document.createElement('canvas');
    canvas.width=1080;canvas.height=1350;
    const ctx=canvas.getContext('2d');
    const measure=(s,sz,weight)=>{ctx.font=weight+' '+sz+'px Arial,sans-serif';return ctx.measureText(s).width};
    const mark=!photo||/\.svg(\?|$)/i.test(image)||world==='needz';
    const svg=window.ZayShareArt({world,label,color,title,detail:detail||label,mark,brand,visual,code,measure});
    const img=new Image();
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
    await img.decode();
    ctx.drawImage(img,0,0);
    return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('No PNG')),'image/png'));
  }
  function sheet(record,key,url){
    document.querySelector('#zsDialog')?.close();
    const d=document.createElement('dialog');
    d.id='zsDialog';d.setAttribute('aria-labelledby','zsTitle');
    const [label,color]=themes[record.world];
    d.style.setProperty('--zs-tone',color);
    d.innerHTML='<section><header><h2 id="zsTitle">Share '+label+'</h2><button type="button" aria-label="Close" autofocus>×</button></header>'+
      '<div class="zs-art"><div>Making your card…</div></div><p class="zs-name"></p><div class="zs-buttons"><button data-act="send">Share link</button><button data-act="copy">Copy link</button>'+
      '<a download="ZayList-'+label+'.png" hidden>Save image</a><button data-act="art" hidden>Share image</button></div>'+
      '<p class="zs-note" role="status"></p><input aria-label="Share link" readonly hidden></section>';
    const q=s=>d.querySelector(s);
    const message=t=>{q('.zs-note').textContent=t};
    q('.zs-name').textContent=record.title;
    message('The QR code opens this '+({needz:'resource',placez:'place',gigz:'portfolio',eventz:'event',glitz:'listing',outzide:'destination'}[record.world])+'.');
    if(!navigator.share)q('[data-act=send]').hidden=true;
    let blobUrl,file;
    const fallback=async()=>{
      try{await navigator.clipboard.writeText(url);message('Link copied.')}
      catch{const input=q('input');input.value=url;input.hidden=false;input.focus();input.select();message('Select and copy this link.')}
    };
    d.addEventListener('close',()=>{if(blobUrl)URL.revokeObjectURL(blobUrl);d.remove()},{once:true});
    d.onkeydown=e=>{if(e.key==='Escape')e.stopPropagation()};
    d.onclick=async e=>{
      e.stopPropagation();
      if(e.target===d||e.target.closest('header button'))return d.close();
      const action=e.target.closest('[data-act]')?.dataset.act;
      if(!action)return;
      if(action==='copy')return fallback();
      try{
        if(action==='art'&&file)await navigator.share({files:[file],title:record.title});
        else await navigator.share({title:record.title,url});
      }catch(error){
        if(error.name==='AbortError')return;
        if(action==='art')message('Save the image to share it from Photos.');
        else await fallback();
      }
    };
    document.body.append(d);d.showModal();
    png(record,key,url).then(blob=>{
      if(!d.open)return;
      blobUrl=URL.createObjectURL(blob);
      const img=new Image();img.alt=record.title+' on ZayList · Scan to open';img.src=blobUrl;
      q('.zs-art').replaceChildren(img);
      const a=q('a');a.href=blobUrl;a.hidden=false;
      if(typeof File!=='undefined'){
        file=new File([blob],a.download,{type:blob.type});
        if(navigator.canShare?.({files:[file]}))q('[data-act=art]').hidden=false;
      }
    }).catch(()=>{q('.zs-art').hidden=true;message('Image unavailable. You can still share the link.')});
  }
  function unavailable(){
    const el=document.createElement('div');el.className='zs-error';el.role='status';
    el.textContent='This item is unavailable. Try again when you’re online.';
    (document.querySelector('dialog[open]')||document.body).append(el);
    setTimeout(()=>el.remove(),4200);
  }
  async function open(item){
    const {world,id}=item,key=world+'/'+id;
    try{
      const url=publicUrl(item);
      const safe=url&&item;
      if(!safe?.title)return unavailable();
      sheet({...safe,world},key,url);
    }catch{unavailable()}
  }
  window.ZayShare={open};
})();
