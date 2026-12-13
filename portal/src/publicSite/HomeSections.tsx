import {ArticleFeedNotice,type FeedState} from './ArticleFeedNotice';
import {HomeImagesReady} from './homeImages';
import {useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowLeft,ArrowUpLeft,ClipboardList,Files,House,Landmark,MapPin,Megaphone,Menu,MessageSquare,PanelRightClose,PanelRightOpen,Newspaper,ShieldCheck,X} from 'lucide-react';
import type {Homepage,HomeSection,HomeImage,HomeItem} from './homepage';
import type {PortalContent,PortalService} from './portalContent';
import {NewsCard,AnnouncementCard,orderAnnouncements} from './ArticleCards';
import { correspondenceLink } from './publishedContent';
const platformMark = <img className="portal-map-mark" src="/abyan-map-icon-180.png" width="44" height="44" alt="" />;
export type HomeImageUrl=(image:HomeImage)=>string;
export const publicHomeImage:HomeImageUrl=image=>'/api/public/homepage/images/'+image.id;
function Photo({image,url=publicHomeImage,className='section-photo'}:{image:HomeImage|null;url?:HomeImageUrl;className?:string}){const imagesReady=useContext(HomeImagesReady);return image&&imagesReady?<img className={className} src={url(image)} alt={image.alt} style={{objectPosition:image.position}} loading="lazy"/>:null;}
function Head({s}:{s:HomeSection}){return <div className="section-heading"><div><span className="eyebrow">{s.text.eyebrow}</span><h2>{s.text.title}</h2>{s.text.accent&&<h2><em>{s.text.accent}</em></h2>}{s.text.description&&<p>{s.text.description}</p>}</div>{s.text.linkHref&&s.text.linkLabel&&<a className="text-link" href={s.text.linkHref}>{s.text.linkLabel}<ArrowLeft size={18} aria-hidden="true"/></a>}</div>;}
function Buttons({items,url}:{items:HomeItem[];url:HomeImageUrl}){return <div className="hero-actions">{items.map((item,index)=><a key={item.id} href={item.href||'#main-content'} className={index===0?'primary-button ag-primary':'outline-button ag-secondary'}><Photo image={item.image} url={url} className="home-nav-image"/><span>{item.title}{item.description&&<small>{item.description}</small>}</span><ArrowLeft size={18} aria-hidden="true"/></a>)}</div>;}
export function HomeSections({home,content,feed,imageUrl=publicHomeImage}:{home:Homepage;content:PortalContent;feed?:FeedState;imageUrl?:HomeImageUrl}){
 const feedSettled=!feed?.pending&&!feed?.failed;
 const sections=home.sections.filter(s=>s.visible);
 const newsIndex=sections.findIndex(s=>s.id==='news');
 const pairedNews=newsIndex>=0&&(sections[newsIndex-1]?.id==='announcements'||sections[newsIndex+1]?.id==='announcements');
 const photo=(s:HomeSection)=> <Photo image={s.image} url={imageUrl}/>;
 const itemPhoto=(i:HomeItem)=> <Photo image={i.image} url={imageUrl} className="home-item-photo"/>;
 const choose=<T extends {id:string}>(data:T[],ids:string[])=>ids.length?ids.map(id=>data.find(i=>i.id===id)).filter((i):i is T=>!!i):data.slice(0,3);
 function render(s:HomeSection):ReactNode{const t=s.text;
 switch(s.id){
 case 'hero':return <section className="welcome-section ag-welcome"><div className="shell welcome-grid"><div className="welcome-copy"><span className="eyebrow">{t.eyebrow}</span><h1>{t.title}</h1><p>{t.description}</p><Buttons items={s.items} url={imageUrl}/>{t.note&&!isPreviewNote(t.note)&&<p className="welcome-note">{t.note}</p>}</div></div></section>;
 case 'quick': {
   const isStaff=(item:HomeItem)=>['correspondence','operations','staff'].includes(item.id)||['/staff','/correspondence','/operations'].includes(item.href.replace(/\/$/,''));
   const staff=s.items.filter(isStaff);
   const link=(i:HomeItem)=><a key={i.id} href={i.href||'#main-content'}>{i.image?itemPhoto(i):<ClipboardList/>}<span><small>{i.description}</small><strong>{i.title}</strong></span><ArrowUpLeft/></a>;
   return <section className="shell home-quick-section">{photo(s)}<div className="quick-links" aria-label={t.title}>{s.items.filter(i=>!isStaff(i)).map(link)}</div>
     {staff.length>0&&<details className="staff-shortcuts"><summary>دخول الموظفين</summary><div className="quick-links">{staff.map(link)}</div></details>}
   </section>;
 }
 case 'intro':return <section className="shell section intro-section"><span className="eyebrow">{t.eyebrow}</span><h2>{t.title}<br/><em>{t.accent}</em></h2><p>{t.description}</p>{photo(s)}<div className="intro-pillars">{s.items.map(i=><span key={i.id}>{i.image?itemPhoto(i):<Landmark/>}{i.href?<a href={i.href}>{i.title}</a>:i.title}{i.description&&<small>{i.description}</small>}</span>)}</div></section>;
 case 'services':{const services=choose(content.services,s.sourceIds);return <section className="services-band"><div className="shell section"><Head s={s}/>{photo(s)}<div className="service-grid home-services">{services.map(service=><HomeServiceCard key={service.id} service={service}/>)}</div>{!services.length&&<p>{t.empty}</p>}<p className="service-disclaimer">{t.note}</p></div></section>;}
 case 'news':{const articles=choose(content.articles.filter(a=>a.kind==='news'),s.sourceIds).slice(0,3);return <section className="news-band"><div className="shell section"><Head s={s}/>{photo(s)}<ArticleFeedNotice feed={feed} label="أخبار المحافظة"/><div className="editorial-grid">{articles.map((a,index)=><NewsCard key={a.id} article={a} featured={pairedNews&&index===0}/>)}</div>{feedSettled&&!articles.length&&<p className="empty-state">{t.empty}</p>}</div></section>;}
 case 'announcements':{const selected=content.articles.filter(a=>a.kind==='announcement'&&(!s.sourceIds.length||s.sourceIds.includes(a.id)));const articles=orderAnnouncements(selected).slice(0,3);return <section className="announcements-band"><div className="shell section"><Head s={s}/>{photo(s)}<ArticleFeedNotice feed={feed} label="الإعلانات"/><div className="announcements-list">{articles.map(a=><AnnouncementCard key={a.id} article={a}/>)}</div>{feedSettled&&!articles.length&&<p className="empty-state">{t.empty}</p>}</div></section>;}
 case 'offices':return <section className="shell section supporting-section"><Head s={s}/>{s.image&&photo(s)}<div className="home-office-links">{s.items.map(i=><a key={i.id} href={i.href||'/offices'}>{i.image?itemPhoto(i):<MapPin aria-hidden="true"/>}<span><strong>{i.title}</strong>{i.description&&<small>{i.description}</small>}</span><ArrowUpLeft size={18} aria-hidden="true"/></a>)}</div></section>;
 case 'steps':return <section className="steps-band"><div className="shell section"><Head s={s}/>{photo(s)}<div className="steps-grid">{s.items.map((i,index)=><article key={i.id}>{itemPhoto(i)}<span className="step-number">{String(index+1).padStart(2,'0')}</span><h3>{i.href?<a href={i.href}>{i.title}</a>:i.title}</h3><p>{i.description}</p></article>)}</div></div></section>;
 case 'faq':return <section className="shell section faq-section"><Head s={s}/>{photo(s)}{s.items.map(i=><details key={i.id}><summary>{i.title}<span aria-hidden="true">+</span></summary>{itemPhoto(i)}<p>{i.description}</p>{i.href&&<a href={i.href} className="text-link">{i.title}<ArrowLeft size={16}/></a>}</details>)}</section>;
 case 'cta':return <section className="closing-cta home-cta"><div className="shell"><span className="eyebrow">{t.eyebrow}</span><h2>{t.title}<br/><em>{t.accent}</em></h2><p>{t.description}</p>{photo(s)}<Buttons items={s.items} url={imageUrl}/></div></section>;
 default:return null;
 }}
 const wrapped=(s:HomeSection)=><div id={'home-'+s.id} data-home-section={s.id} key={s.id}>{render(s)}</div>;
 const layout:ReactNode[]=[];
 for(let index=0;index<sections.length;index++){
  const current=sections[index],next=sections[index+1];
  // Pair only adjacent visible editorial sections so CMS ordering and hiding stay authoritative.
  if(next&&((current.id==='news'&&next.id==='announcements')||(current.id==='announcements'&&next.id==='news'))){
   layout.push(<div className="ag-editorial-layout" data-leading-section={current.id} key={current.id+'-'+next.id}>{wrapped(current)}{wrapped(next)}</div>);index++;
  }else layout.push(wrapped(current));
 }
 return <>{!sections.some(s=>s.id==='hero')&&<h1 className="sr-only">{home.header.text.brand||'البوابة الرقمية لمحافظة أبين'}</h1>}{layout}</>;
}
function HomeServiceCard({service:s}:{service:PortalService}){return <a className="service-card" href={'/services/'+s.id}><div className="card-top"><span className="service-icon"><Files size={25}/></span><span className={'availability '+(s.active?'available':'')}>{s.active?'متاحة للتجربة':'قريباً'}</span></div><h3>{s.title}</h3><p>{s.description}</p><span className="card-bottom">تفاصيل الخدمة <ArrowUpLeft size={20}/></span></a>;}
const isPreviewNote = (text: string) => /تجريبي|نسخة اختبار|الدومين الرسمي/.test(text);

export function HomeHeader({section:s,imageUrl=publicHomeImage,children}:{section:HomeSection;imageUrl?:HomeImageUrl;children:ReactNode}) {
  const [collapsed,setCollapsed]=useState(true);
  const [menuOpen,setMenuOpen]=useState(false);
  const drawer=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const desktop=matchMedia('(min-width: 761px)');
    const closeOnDesktop=()=>{if(desktop.matches)drawer.current?.close();};
    desktop.addEventListener('change',closeOnDesktop);
    return ()=>desktop.removeEventListener('change',closeOnDesktop);
  },[]);
  if(!s.visible)return <>{children}</>;
  const t=s.text;
  const path=location.pathname.replace(/\/$/,'')||'/';
  const activeHref=s.items.map(item=>item.href?.split('?')[0]||'/')
    .filter(href=>href===path||(href!=='/'&&path.startsWith(href+'/')))
    .sort((a,b)=>b.length-a.length)[0];
  const mark=s.image
    ? <Photo image={s.image} url={imageUrl} className="home-brand-image"/>
    : platformMark;
  const links=(compact:boolean)=>s.items.map(item=>{
    const href=item.href?.split('?')[0]||'/';
    const Icon=href==='/'?House:href==='/news'?Newspaper:href==='/announcements'?Megaphone:href==='/contact'?MessageSquare:href.startsWith('/offices')||href.startsWith('/directorates')?MapPin:ClipboardList;
    return <a key={item.id} className="bronze-nav-link" href={item.href||'/'} aria-current={href===activeHref?'page':undefined}
      aria-label={item.title} title={compact?item.title:undefined}>
      {item.image?<Photo image={item.image} url={imageUrl} className="home-nav-image"/>:<Icon size={20} strokeWidth={1.7} aria-hidden="true"/>}
      <span className="bronze-link-label">{item.title}{item.description&&<small>{item.description}</small>}</span>
    </a>;
  });
  const shortcuts=<div className="portal-menu-shortcuts">
    <a className="bronze-nav-link" href="/services/track" title={t.track} aria-label={t.track}><ArrowUpLeft size={20} aria-hidden="true"/><span className="bronze-link-label">{t.track}</span></a>
    <a className="bronze-nav-link" href={correspondenceLink} title={t.staff} aria-label={t.staff}><ShieldCheck size={20} aria-hidden="true"/><span className="bronze-link-label">{t.staff}</span></a>
  </div>;
  const railAction=collapsed?'توسيع شريط التنقل':'طي شريط التنقل';
  const RailIcon=collapsed?PanelRightOpen:PanelRightClose;
  return <div className={'bronze-layout'+(collapsed?' bronze-compact':'')}>
    <aside className="bronze-sidebar">
      <a className="bronze-brand-mark" href="/" aria-label={t.brand+' — الرئيسية'}>{mark}</a>
      <button type="button" className="bronze-rail-toggle" onClick={()=>setCollapsed(value=>!value)} aria-expanded={!collapsed} aria-controls="desktop-portal-nav" aria-label={railAction} title={railAction}><RailIcon size={20} strokeWidth={1.7} aria-hidden="true"/></button>
      <nav id="desktop-portal-nav" aria-label="التنقل الرئيسي">{links(collapsed)}{shortcuts}</nav>
      {t.note&&!isPreviewNote(t.note)&&<small className="bronze-rail-note">{t.note}</small>}
    </aside>
    <div className="bronze-content">
      <button type="button" className="bronze-menu-toggle" aria-controls="portal-mobile-menu" aria-expanded={menuOpen} onClick={()=>{drawer.current?.showModal();setMenuOpen(true);}}>{mark}<Menu size={20} aria-hidden="true"/>القائمة</button>
      {children}
    </div>
    <dialog id="portal-mobile-menu" ref={drawer} className="bronze-drawer" aria-label="قائمة التنقل" onClose={()=>setMenuOpen(false)} onClick={event=>{if(event.target===event.currentTarget)drawer.current?.close();}}>
      <div className="bronze-drawer-content">
        <div className="bronze-drawer-header"><a className="bronze-brand-mark" href="/" aria-label={t.brand+' — الرئيسية'}>{mark}</a><button type="button" onClick={()=>drawer.current?.close()} aria-label="إغلاق القائمة"><X size={22} aria-hidden="true"/></button></div>
        <nav aria-label="التنقل الرئيسي">{links(false)}{shortcuts}</nav>
        {t.note&&!isPreviewNote(t.note)&&<small>{t.note}</small>}
      </div>
    </dialog>
  </div>;
}
export function HomeFooter({section:s,imageUrl=publicHomeImage}:{section:HomeSection;imageUrl?:HomeImageUrl}){if(!s.visible)return null;const t=s.text;const groups=[...new Set(s.items.map(i=>i.description))];return <footer className="public-footer"><div className="shell footer-grid"><div><div className="footer-brand">{s.image?<Photo image={s.image} url={imageUrl} className="home-brand-image"/>:platformMark}<strong>{t.brand}</strong></div><p>{t.description}</p>{t.note&&!isPreviewNote(t.note)&&<small>{t.note}</small>}</div>{groups.map(group=><div key={group}>{group&&<h2>{group}</h2>}{s.items.filter(i=>i.description===group).map(i=><a key={i.id} href={i.href||'/'}><Photo image={i.image} url={imageUrl} className="home-nav-image"/>{i.title}</a>)}</div>)}</div><div className="shell footer-bottom"><span>{t.copyright}</span>{t.bottom&&!isPreviewNote(t.bottom)&&<span>{t.bottom}</span>}</div></footer>;}

export function Landscape() { return <div className="landscape" aria-label="تكوين تجريدي مستوحى من الأرض والساحل، وليس شعاراً رسمياً" role="img"><svg viewBox="0 0 650 460" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="650" height="460" fill="#A18369"/><path d="M-80 80Q140 170 350 55T750 120V470H-80Z" fill="#917351"/><path d="M-60 180Q150 80 360 230T750 210V470H-60Z" fill="#705E46"/><path d="M-60 300Q180 240 390 330T750 290V470H-60Z" fill="#2A2319"/><path d="M-40 335Q180 275 390 365T710 325" fill="none" stroke="#F3BB65" strokeOpacity=".9" strokeWidth="3"/><circle cx="490" cy="80" r="30" fill="#FEFCF9"/></svg></div>; }
