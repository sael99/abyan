import {HomeImagesReady} from './homeImages';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';

const firstSceneSrcSet = '/images/abyan/green-road-768.webp 768w, /images/abyan/green-road-960.webp 960w';
export const abyanTunnelImage = { src: '/images/abyan/green-road-960.webp', srcSet: firstSceneSrcSet, sizes: '100vw' };

export const abyanScenes=[
 {id:'green-road',label:'نفق أبين',src:'/images/abyan/green-road.jpg',alt:'طريق تحيط به الأشجار والخضرة في أبين'},
 {id:'fortresses',label:'حصون أبين',src:'/images/abyan/fortresses.jpg',alt:'حصون حجرية على مرتفع أمام السماء في أبين'},
 {id:'alqarah',label:'القارة — صورة جوية',src:'/images/abyan/alqarah.jpg',alt:'صورة جوية للقارة تظهر المباني والمرتفعات المحيطة بها'},
] as const;

type Connection={saveData?:boolean;addEventListener?:(name:string,listener:()=>void)=>void;removeEventListener?:(name:string,listener:()=>void)=>void};
type SceneState={index:number;previous:number|null;ready:boolean};
const SceneContext=createContext<SceneState|null>(null);

export function AbyanSceneProvider({children,imagesReady=true}:{children:ReactNode;imagesReady?:boolean}){
 const [index,setIndex]=useState(0),[previous,setPrevious]=useState<number|null>(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false);
 const [restricted,setRestricted]=useState(true),[visible,setVisible]=useState(()=>!document.hidden);
 const current=useRef(0),loaded=useRef(new Set<number>()),failed=useRef(new Set<number>()),sequence=useRef(0),mounted=useRef(true);
 const autoAllowed=useRef(false);autoAllowed.current=!restricted&&visible;
 const operation=useRef<(target:number,initial?:boolean)=>Promise<void>>(async()=>{});

 useEffect(()=>{
  mounted.current=true;
  const motion=matchMedia('(prefers-reduced-motion: reduce)'),connection=(navigator as Navigator&{connection?:Connection}).connection;
  // Honour explicit preferences; an estimated slow connection must not require manual selection.
  const refresh=()=>{const limited=motion.matches||!!connection?.saveData;if(limited)autoAllowed.current=false;setRestricted(limited);};
  const visibility=()=>{if(document.hidden)autoAllowed.current=false;setVisible(!document.hidden);};
  refresh();motion.addEventListener('change',refresh);connection?.addEventListener?.('change',refresh);document.addEventListener('visibilitychange',visibility);
  return()=>{mounted.current=false;sequence.current++;motion.removeEventListener('change',refresh);connection?.removeEventListener?.('change',refresh);document.removeEventListener('visibilitychange',visibility);};
 },[]);

 async function change(target:number,initial=false){
  const request=++sequence.current;setBusy(true);
  try{
   if(!loaded.current.has(target))await new Promise<void>((resolve,reject)=>{
    const photo=new Image();let done=false;
    const finish=(ok:boolean)=>{if(done)return;done=true;clearTimeout(timeout);photo.onload=null;photo.onerror=null;ok?resolve():reject(Error('image'));};
    const timeout=window.setTimeout(()=>finish(false),20000);
    photo.onload=()=>finish(true);photo.onerror=()=>finish(false);
    if(target===0){photo.fetchPriority='high';photo.sizes=abyanTunnelImage.sizes;photo.srcset=abyanTunnelImage.srcSet;}
    photo.src=target===0?abyanTunnelImage.src:abyanScenes[target].src;
   });
   loaded.current.add(target);failed.current.delete(target);
   if(!mounted.current||request!==sequence.current||(!initial&&!autoAllowed.current))return;
   setPrevious(ready?current.current:null);current.current=target;setIndex(target);setReady(true);
  }catch{
   // Keep the current photograph and skip the failed one on the following rotation.
   failed.current.add(target);
  }finally{if(mounted.current&&request===sequence.current)setBusy(false);}
 }
 operation.current=change;
 useEffect(()=>{if(imagesReady)void operation.current(0,true);},[imagesReady]);
 useEffect(()=>{if(previous===null)return;const timer=setTimeout(()=>setPrevious(null),1000);return()=>clearTimeout(timer);},[previous,index]);
 useEffect(()=>{
  if(!imagesReady||restricted||!visible||busy)return;
  const timer=setTimeout(()=>{
   for(let step=1;step<abyanScenes.length;step++){
    const next=(current.current+step)%abyanScenes.length;
    if(!failed.current.has(next)){void operation.current(next);return;}
   }
  },12000);
  return()=>clearTimeout(timer);
 },[imagesReady,restricted,visible,busy,index]);
 return <SceneContext.Provider value={{index,previous,ready}}>{children}</SceneContext.Provider>;
}

export function AbyanBackdrop({ featured, resolveImage }: {
  featured?: { id: string; position: string };
  resolveImage?: (image: { id: string }) => string;
} = {}){
 const state=useContext(SceneContext);if(!state)throw Error('Abyan scene provider missing');
 const {index,previous,ready}=state;
 const imagesReady=useContext(HomeImagesReady);
 const source = featured ? (resolveImage ? resolveImage(featured) : '/api/public/homepage/images/' + featured.id) : '';
 if (!imagesReady) return null;
 if (featured && source) return <div className="abyan-backdrop" aria-hidden="true"><img className="abyan-backdrop-image is-active" src={source} srcSet={resolveImage?undefined:[480,960,1600].map(width=>source+'?width='+width+' '+width+'w').join(', ')} sizes="100vw" fetchPriority="high" alt="" style={{ objectPosition: featured.position }}/></div>;
 return <div className="abyan-backdrop" aria-hidden="true" data-scene={abyanScenes[index].id}>
  {previous!==null&&previous!==index&&<img className="abyan-backdrop-image is-previous" {...(previous===0?abyanTunnelImage:{src:abyanScenes[previous].src})} alt=""/>}
  {ready&&<img key={abyanScenes[index].id} className="abyan-backdrop-image is-active" {...(index===0?abyanTunnelImage:{src:abyanScenes[index].src})} fetchPriority={index===0?'high':'auto'} alt=""/>}
 </div>;
}
