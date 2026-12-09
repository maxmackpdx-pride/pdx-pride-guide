export function prefetchOutzide(){
 if(typeof document==='undefined')return;
 for(const file of ['places.json','bundle-areas.json','terrain/basemap.json']){
  const href='/outzide-map/'+file;
  if(document.querySelector(`link[data-outz-catalog="${file}"]`))continue;
  const link=document.createElement('link');link.rel='prefetch';link.as='fetch';link.href=href;link.dataset.outzCatalog=file;document.head.appendChild(link);
 }
}
