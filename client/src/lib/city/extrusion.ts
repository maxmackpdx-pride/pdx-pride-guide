import type { FilterSpecification } from 'maplibre-gl';

// Combining a legacy property filter with a spatial expression would turn
// the property name into a literal. Preserve the original text for removal.
function expression(filter:unknown):unknown {
  if(!Array.isArray(filter))return filter;
  const [op,property,...rest]=filter;
  if(op==='all'||op==='any'||op==='none'){
    const parts=filter.slice(1).map(expression);
    return op==='none'?['!', ['any',...parts]]:[op,...parts];
  }
  if(typeof property!=='string'||rest.some(Array.isArray))return filter;
  const read=property==='$type'?['geometry-type']:property==='$id'?['id']:['get',property];
  if(op==='in'||op==='!in'){
    const match=['in',read,['literal',rest]];
    return op==='in'?match:['!',match];
  }
  if(op==='has'||op==='!has'){
    const has=property==='$type'?true:property==='$id'?['!=',['id'],null]:['has',property];
    return op==='has'?has:['!',has];
  }
  if(rest.length===1 && ['==','!=','<','<=','>','>='].includes(op)){
    const test=[op,read,rest[0]];
    if(op==='=='||op==='!=')return test;
    return ['case',['==',['typeof',read],typeof rest[0]],test,false];
  }
  return filter;
}
export function outsideOnly(prior:FilterSpecification|null,outside:FilterSpecification):FilterSpecification {
  return prior===null?outside:['all',expression(prior),outside] as FilterSpecification;
}
