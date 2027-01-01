import type { Map as NativeMap } from 'maplibre-gl';
import { readCoverage } from './contract';
import './city.css';

type Ownership=(active:boolean)=>void;
// This callback is only given to the full, public host, after MapLibre load.
// Do not pass the user's route, identity, selection, or any private data.
export function attachCity(map:NativeMap, own:Ownership) {
  const root=map.getContainer();
  let stopped=false, cancel:AbortController|undefined;
  let release:(()=>void)|undefined;
  const retry=document.createElement('button');
  retry.type='button'; retry.className='city-retry';
  retry.textContent='Retry city map';
  function reset() {
    cancel?.abort();cancel=undefined;
    release?.();release=undefined;retry.remove();
    delete root.dataset.cityCoverage;
  }
  function failed() {
    if(stopped)return;
    reset();own(false);
    root.dataset.cityCoverage='error';
    root.appendChild(retry);
  }
  async function open() {
    reset();
    const controller=new AbortController();
    cancel=controller;
    const timer=window.setTimeout(()=>controller.abort(),12000);
    try {
      const coverage=await readCoverage(controller.signal);
      if(stopped || cancel!==controller || !coverage)return;
      const {installCity}=await import('./installCity');
      if(stopped || cancel!==controller)return;
      if(controller.signal.aborted)throw Error('City startup timeout');
      release=installCity(map,coverage,own,()=>queueMicrotask(()=>{
        if(!stopped && cancel===controller)failed();
      }));
    } catch {
      if(!stopped && cancel===controller)failed();
    } finally {window.clearTimeout(timer);}
  }
  function dispose() {
    if(stopped)return;
    stopped=true;map.off('remove',dispose);reset();
    retry.removeEventListener('click',open);
  }
  retry.addEventListener('click',open);
  map.on('remove',dispose);
  void open();
  return dispose;
}
