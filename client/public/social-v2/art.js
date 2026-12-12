/* One self-contained 4:5 illustration for a saved image or a file share. */
(() => {
  const escape = s=>String(s).replace(/[<>&"']/g,c=>({'&':'&amp;','"':'&quot;',"'":'&apos;','<':'&lt;','>':'&gt;'}[c]));
  function square([size,payload]){
    const bytes=atob(payload), scale=Math.floor(291/(size+8)), edge=(size+8)*scale;
    let path='';
    for(let i=0;i<size*size;i++)if(bytes.charCodeAt(i>>3)&(1<<(i%8))){
      path+='M'+(i%size+4)+' '+(Math.floor(i/size)+4)+'h1v1h-1Z';
    }
    return '<g transform="translate('+(1016-edge)+' '+(1286-edge)+') scale('+scale+')" shape-rendering="crispEdges"><rect width="'+(size+8)+'" height="'+(size+8)+'" fill="white"/><path fill="#000" d="'+path+'"/></g>';
  }
  function type(text,y,start,maxLines,width,color,measure,weight=700){
    let size=start, lines;
    do{
      lines=[''];
      for(const word of text.trim().split(/\s+/)){
        const i=lines.length-1, test=(lines[i]+' '+word).trim();
        if(lines[i]&&measure(test,size,weight)>width)lines.push(word);
        else lines[i]=test;
      }
      if(lines.length<=maxLines&&lines.every(l=>measure(l,size,weight)<=width))break;
      size-=2;
    }while(size>=26);
    if(lines.length>maxLines){lines.length=maxLines;lines[maxLines-1]+='…';}
    return lines.map((line,i)=>'<text x="64" y="'+(y+size*(i+0.85))+'" fill="'+color+'" font-size="'+size+'" font-weight="'+weight+'"'+(measure(line,size,weight)>width?' textLength="'+width+'" lengthAdjust="spacingAndGlyphs"':'')+'>'+escape(line)+'</text>').join('');
  }
  const tag={placez:'Let’s go.',eventz:'Come with me.',needz:'Start here.',outzide:'Get outside.',gigz:'Meet the talent.',glitz:'Look what I found.'};
  function draw({world,label,color,title,detail,mark,visual,brand,code,measure}){
    const rings=Array.from({length:16},(_,i)=>'<circle cx="540" cy="490" r="'+(226+i*26)+'"/>').join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1080" height="1350" viewBox="0 0 1080 1350">'+
      '<defs><radialGradient id="light"><stop stop-color="'+color+'" stop-opacity=".27"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></radialGradient>'+
      '<clipPath id="crop"><rect x="64" y="159" width="952" height="520" rx="32"/></clipPath></defs>'+
      '<rect width="1080" height="1350" fill="#09090e"/><circle cx="540" cy="420" r="655" fill="url(#light)"/>'+
      '<g fill="none" stroke="'+color+'" opacity=".14" stroke-width="2" clip-path="url(#crop)">'+rings+'</g>'+
      '<image xlink:href="'+escape(brand)+'" x="58" y="42" width="262" height="90"/>'+
      (visual?'<image clip-path="url(#crop)" xlink:href="'+escape(visual)+'" x="64" y="'+(mark?184:159)+'" width="952" height="'+(mark?470:520)+'" preserveAspectRatio="xMidYMid '+(mark||world==='eventz'?'meet':'slice')+'"/>':'')+
      '<g font-family="Arial, Liberation Sans, sans-serif"><text x="1016" y="104" font-size="35" font-weight="700" letter-spacing="5" text-anchor="end" fill="'+color+'">'+escape(label.toUpperCase())+'</text>'+
      type(title,710,99,2,950,'white',measure)+type(detail,927,42,2,950,'#e2e2e9',measure,400)+
      '<path stroke="#ffffff" opacity=".24" stroke-width="2" d="M64 1047H682"/>'+
      type(tag[world],1095,64,1,615,color,measure)+
      '<text x="64" y="1232" font-size="35" fill="white">Scan to open '+escape(label)+' on ZayList</text>'+
      '<path d="M620 1220h50m-18-18 18 18-18 18" stroke="'+color+'" fill="none" stroke-width="5" stroke-linejoin="round"/></g>'+
      square(code)+'</svg>';
  }
  if(typeof module!=='undefined'&&module.exports)module.exports=draw;
  else window.ZayShareArt=draw;
})();
