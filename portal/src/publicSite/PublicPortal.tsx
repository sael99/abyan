import type { PublishedBulletin } from '../../../shared/bulletins';
import {HomeImagesReady,useHomeImagesReady} from './homeImages';
import {HomeSections,HomeHeader,HomeFooter} from './HomeSections';
import {AbyanSceneProvider,AbyanBackdrop} from './AbyanScenes';
import type { Homepage } from './homepage';
import { homepage, publicContent, citizenHomepage } from './publishedContent';
import { createContext, useContext, useEffect, useState, lazy, Suspense, type ReactNode } from 'react';
import { ArrowLeft, ArrowUpLeft, Building2, ChevronLeft, ClipboardList, FileCheck2, Files, Landmark, MapPin, Menu, MessageSquare, Search, ShieldCheck, Truck, BriefcaseBusiness, X, Clock3 } from 'lucide-react';
const CitizenPortal=lazy(()=>import('../CitizenPortal'));
const LetterVerificationModal=lazy(()=>import('../../../src/components/LetterVerificationModal').then(module=>({default:module.LetterVerificationModal})));
import {NewsCard,AnnouncementCard,ArticleMetadata,deadlineStatus,orderAnnouncements} from './ArticleCards';
import { ArticleFeedNotice, type FeedState } from './ArticleFeedNotice';
import { OfficesContext } from '../../../src/context/OfficesContext';
import type { Office } from '../../../src/types';
import type { PortalContent, PortalService, PortalArticle } from './portalContent';

const ContentContext=createContext<PortalContent>(publicContent);
import './portal.css';
import './fonts.css';
import './focus.css';
import './abyan-warm-glass.css';
import './abyan-identity.css';
import './abyan-bronze.css';
import './abyan-lagoon.css';

function ArticleCover({article}:{article:PortalArticle}) {const image=article.images?.[0];return image?<img className="article-cover" loading="lazy" src={'/api/public/articles/'+article.id+'/images/'+image.id} alt={image.alt}/>:null;}
const iconMap = { message: MessageSquare, building: Building2, briefcase: BriefcaseBusiness, truck: Truck, files: Files };
const abyanAgricultureSource = 'https://mokhacenter.org/wp-content/uploads/2024/08/%D8%A2%D8%AB%D8%A7%D8%B1-%D8%AA%D8%BA%D9%8A%D8%B1-%D8%A7%D9%84%D9%85%D9%86%D8%A7%D8%AE-%D9%88%D8%A7%D9%84%D8%AD%D8%B1%D8%A8-%D8%B9%D9%84%D9%89-%D8%A7%D9%84%D9%82%D8%B7%D8%A7%D8%B9-%D8%A7%D9%84%D8%B2%D8%B1%D8%A7%D8%B9%D9%8A-%D9%81%D9%8A-%D9%85%D8%AD%D8%A7%D9%81%D8%B8%D8%A9-%D8%A3%D8%A8%D9%8A%D9%86.pdf#page=41';

const path = decodeURIComponent(window.location.pathname).replace(/\/$/, '') || '/';
function normalize(value: string) { return value.normalize('NFKC').replace(/[أإآ]/g,'ا').replace(/[\u064B-\u065F]/g,'').toLowerCase(); }
function ServiceIcon({ type }: { type: string }) { const Icon = iconMap[type as keyof typeof iconMap] ?? Files; return <Icon size={25} strokeWidth={1.4} />; }
function SectionHeading({eyebrow, title, href, link}: {eyebrow:string;title:string;href?:string;link?:string}) { return <div className="section-heading"><div><span className="eyebrow">{eyebrow}</span><h2>{title}</h2></div>{href && <a className="text-link" href={href}>{link}<ArrowLeft size={18}/></a>}</div>; }
function PageHeading({title, description}: {title:string;description:string}) { return <div className="page-heading"><div className="crumb"><a href="/">الرئيسية</a><ChevronLeft size={13}/><span>{title}</span></div><h1>{title}</h1><p>{description}</p></div>; }
function ServiceCard({service}: {service: PortalService}) {return <a className="service-card" href={'/services/'+service.id}><div className="card-top"><span className="service-icon"><ServiceIcon type={service.icon}/></span><span className={'availability '+(service.active?'available':'')}>{service.active?'متاحة للتجربة':'قريباً'}</span></div><h3>{service.title}</h3><p>{service.description}</p><span className="card-bottom">تفاصيل الخدمة <ArrowUpLeft size={20}/></span></a>;}
function Services({offices}: {offices:Office[]}) { const {services:serviceCatalog}=useContext(ContentContext); const [query,setQuery]=useState(new URLSearchParams(location.search).get('q')??'');const [category,setCategory]=useState('');const [office,setOffice]=useState('');const [available,setAvailable]=useState(false);const categories=[...new Set(serviceCatalog.map(s=>s.category))];const filtered=serviceCatalog.filter(s=>(!category||s.category===category)&&(!office||s.officeId===office)&&(!available||s.active)&&normalize(s.title+' '+s.description).includes(normalize(query)));return <><PageHeading title="دليل الخدمات الإلكترونية" description="تعرّف إلى الخدمة ومتطلباتها والجهة المسؤولة قبل بدء طلبك."/><div className="shell section"><form className="search-panel" onSubmit={e=>e.preventDefault()}><label className="search-input"><Search size={20}/><input aria-label="ابحث عن خدمة" placeholder="ابحث عن تصريح، معاملة، أو خدمة…" value={query} onChange={e=>setQuery(e.target.value)}/></label><label>الجهة<select value={office} onChange={e=>setOffice(e.target.value)}><option value="">جميع الجهات</option>{offices.filter(o=>serviceCatalog.some(s=>s.officeId===o.id)).map(o=><option key={o.id} value={o.id}>{o.nameAr}</option>)}</select></label><label className="check-label"><input type="checkbox" checked={available} onChange={e=>setAvailable(e.target.checked)}/>المتاحة فقط</label></form><div className="filter-tabs"><button aria-pressed={!category} onClick={()=>setCategory('')}>جميع الخدمات</button>{categories.map(c=><button key={c} aria-pressed={category===c} onClick={()=>setCategory(c)}>{c}</button>)}</div><p className="result-count" role="status">{filtered.length} خدمات تطابق بحثك</p><div className="service-grid">{filtered.map(s=><ServiceCard key={s.id} service={s}/>)}</div>{!filtered.length&&<div className="empty-state">لا توجد خدمات تطابق اختيارك. جرّب كلمة أخرى أو غيّر التصفية.</div>}<p className="notice">الخدمات المعلّمة «قريباً» غير مفعّلة للتقديم. تُعتمد متطلباتها ورسومها ومددها قبل إطلاقها.</p></div></>; }
function ServiceDetail({id,offices}: {id:string;offices:Office[]}) {const {services:serviceCatalog}=useContext(ContentContext);const s=serviceCatalog.find(s=>s.id===id);if(!s)return <NotFound/>;return <><PageHeading title={s.title} description={s.description}/><div className="shell section detail-grid"><article className="paper-panel"><span className={'availability '+(s.active?'available':'')}>{s.active?'متاحة للتجربة':'قريباً'}</span><h2>عن الخدمة</h2><p>{s.description}</p><h3>المتطلبات</h3>{s.requirements.length?<ul>{s.requirements.map(item=><li key={item}>{item}</li>)}</ul>:<p>تُعلن المتطلبات بعد اعتمادها من الجهة المختصة.</p>}<h3>خطوات الخدمة</h3>{s.steps.length?<ol>{s.steps.map((step,i)=><li key={i}>{step}</li>)}</ol>:<p>مسار التقديم والمراجعة والاعتماد قيد الإعداد؛ لا تستقبل هذه الخدمة طلبات حالياً.</p>}</article><aside className="service-facts"><h2>بطاقة الخدمة</h2><dl><dt>الجهة المسؤولة</dt><dd>{offices.find(o=>o.id===s.officeId)?.nameAr??'قيد اعتماد الجهة المختصة'}</dd><dt>المستفيدون</dt><dd>{s.audience}</dd><dt>الرسوم</dt><dd>{s.fees}</dd><dt>مدة المعالجة</dt><dd>{s.duration}</dd><dt>النطاق الجغرافي</dt><dd>{s.coverage}</dd></dl>{s.active?<a className="primary-button" href="/services/complaints/apply">بدء الطلب <ArrowLeft size={18}/></a>:<button className="primary-button" disabled>التقديم غير متاح حالياً</button>}<a className="text-link" href="/services">العودة إلى دليل الخدمات</a></aside></div></>; }
function isDirectorate(office:Office){return office.category==='directorate'&&office.kind!=='branch'&&!office.parentOfficeId;}
function Offices({offices,error}: {offices:Office[];error:string}) {
 const params=new URLSearchParams(location.search),requestedCategory=params.get('category');
 const directorates=true;
 const [query,setQuery]=useState(params.get('q')??'');
 const [category,setCategory]=useState(['governor','executive','branch'].includes(requestedCategory??'')?requestedCategory!:'');
 const [district,setDistrict]=useState('');
 const districts=offices.filter(isDirectorate);
 const directory=offices.filter(o=>directorates?isDirectorate(o):!isDirectorate(o));
 const results=directory.filter(o=>(directorates||!category||(category==='branch'?o.kind==='branch':o.category===category&&o.kind!=='branch'))&&(!district||o.districtId===district)&&normalize(o.nameAr).includes(normalize(query)));
 return <><PageHeading title={directorates?'مديريات محافظة أبين':'دليل المكاتب والإدارات'} description={directorates?'تعرّف إلى المديريات الإحدى عشرة في محافظة أبين، واختر المديرية للاطلاع على بياناتها.':'تعرّف إلى مكاتب المحافظة وإداراتها وفروعها، واطّلع على الخدمات المرتبطة بكل جهة.'}/>
  <div className="shell section">
   <nav className="directory-nav" aria-label="أدلة المحافظة">
    <a href="/directorates" className={directorates?'primary-button':'outline-button'} aria-current={directorates?'page':undefined}>المديريات</a>
   </nav>
   <form className="search-panel" onSubmit={event=>event.preventDefault()}>
    <label className="search-input"><Search aria-hidden="true"/><input aria-label={directorates?'ابحث عن مديرية':'ابحث عن مكتب أو إدارة'} placeholder={directorates?'اسم المديرية…':'اسم المكتب أو الإدارة…'} value={query} onChange={e=>setQuery(e.target.value)}/></label>
    {!directorates&&<><label>نوع الجهة<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">جميع المكاتب والإدارات والفروع</option><option value="governor">ديوان المحافظة</option><option value="executive">المكاتب والإدارات</option><option value="branch">فروع المكاتب</option></select></label>
    <label>المديرية<select value={district} onChange={e=>setDistrict(e.target.value)}><option value="">جميع المديريات</option>{districts.map(o=><option key={o.id} value={o.id}>{o.nameAr.replace(/^إدارة السلطة المحلية بمديرية\s+/,'')}</option>)}</select></label></>}
    {(query||(!directorates&&(category||district)))&&<button type="button" className="text-link" onClick={()=>{setQuery('');setCategory('');setDistrict('');}}>مسح البحث والتصفية</button>}
   </form>
   {error&&<p role="alert">{error}</p>}
   <p role="status" className="result-count">{results.length} {directorates?'مديرية':'جهة'}</p>
   <div className="office-grid">{results.map(o=><a href={'/offices/'+encodeURIComponent(o.id)} key={o.id}><MapPin size={23} aria-hidden="true"/><span><small>{directorates?'مديرية':o.kind==='branch'?'فرع مكتب':'مكتب / إدارة'}</small><h3>{directorates?o.nameAr.replace(/^إدارة السلطة المحلية بمديرية\s+/,'مديرية ').replace(/\s*\(يافع\)/g,''):o.nameAr}</h3>{!directorates&&o.parentOfficeId&&<p>{offices.find(p=>p.id===o.parentOfficeId)?.nameAr}</p>}</span><ArrowUpLeft size={18} aria-hidden="true"/></a>)}</div>
   {!results.length&&!error&&<p className="empty-state">{directorates?'لا توجد مديريات تطابق البحث.':'لا توجد مكاتب أو إدارات تطابق البحث والتصفية.'}</p>}
  </div></>;
}

function OfficeDetail({offices,id,error}: {offices:Office[];id:string;error:string}) {const {services:serviceCatalog,officeProfiles}=useContext(ContentContext);const profile=officeProfiles.find(o=>o.id===id);const office=offices.find(o=>o.id===id);if(!office)return <><PageHeading title="دليل الجهات" description={error||'جارٍ تحميل بيانات الجهة…'}/><div className="shell"><a href="/directorates">العودة إلى الجهات</a></div></>;const services=serviceCatalog.filter(s=>s.officeId===id);const branches=offices.filter(o=>o.parentOfficeId===id);return <><PageHeading title={isDirectorate(office)?office.nameAr.replace(/\s*\(يافع\)/g,''):office.nameAr} description="بيانات الجهة والخدمات المرتبطة بها."/><div className="shell section"><nav className="directory-nav"><a className="outline-button" href={isDirectorate(office)?'/directorates':'/offices?category=all'}>{isDirectorate(office)?'العودة إلى المديريات':'العودة إلى المكاتب والإدارات'}</a></nav><div className="paper-panel"><h2>بيانات الجهة</h2><p>رمز الجهة: <b dir="ltr">{office.code}</b></p>{office.parentOfficeId&&<p>المكتب الرئيسي: <a href={'/offices/'+office.parentOfficeId}>{offices.find(o=>o.id===office.parentOfficeId)?.nameAr}</a></p>}{office.districtId&&<p>المديرية: {offices.find(o=>o.id===office.districtId)?.nameAr}</p>}{profile?<><p>{profile.description}</p><dl>{[["العنوان",profile.address],["الهاتف",profile.phone],["البريد الإلكتروني",profile.email],["ساعات العمل",profile.workingHours]].filter(([,value])=>value).map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></>:<p>يضاف وصف الاختصاص ووسائل التواصل بعد اعتماد البيانات الرسمية.</p>}</div><h2 className="subheading">الخدمات المرتبطة</h2><div className="service-grid">{services.map(s=><ServiceCard key={s.id} service={s}/>)}</div>{!services.length&&<p className="notice">لا توجد خدمات منشورة لهذه الجهة حالياً.</p>}{branches.length>0&&<><h2 className="subheading">فروع المكتب</h2><div className="office-grid">{branches.map(o=><a key={o.id} href={'/offices/'+o.id}><MapPin/><h3>{o.nameAr}</h3><ArrowLeft/></a>)}</div></>}</div></>; }
function NotFound() {return <><PageHeading title="الصفحة غير موجودة" description="قد يكون الرابط غير صحيح. يمكنك العودة للرئيسية أو البحث في دليل الخدمات."/><div className="shell section"><a href="/" className="primary-button">العودة إلى الرئيسية</a></div></>;}
function Articles({ announcements = false, feed }: { announcements?: boolean; feed: FeedState }) {
  const { articles } = useContext(ContentContext);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const guides = !announcements && new URLSearchParams(location.search).get('type') === 'guides';
  const label = announcements ? 'الإعلانات' : guides ? 'أدلة استخدام البوابة' : 'أخبار السلطة المحلية';
  const relevant = announcements
    ? orderAnnouncements(articles.filter(a => a.kind === 'announcement'))
    : articles.filter(a => a.kind === (guides ? 'guide' : 'news'));
  const results = relevant.filter(a => normalize([a.title, a.summary, a.category, a.issuer].join(' ')).includes(normalize(query))
    && (!announcements || status === 'all' || deadlineStatus(a) === status));
  const settled = guides || (!feed.pending && !feed.failed);
  return <><PageHeading title={announcements ? 'الإعلانات والمواعيد المهمة' : label} description={announcements
    ? 'الإعلانات السارية مرتّبة بحسب أقرب موعد نهائي.' : guides ? 'إرشادات التقديم والمتابعة واستخدام الخدمات.' : 'أخبار المحافظة ومكاتبها ومديرياتها.'}/>
    <div className="shell section">
      {!announcements && <nav className="editorial-tabs" aria-label="أقسام النشر">
        <a href="/news" aria-current={!guides ? 'page' : undefined}>أخبار السلطة المحلية</a>
        <a href="/news?type=guides" aria-current={guides ? 'page' : undefined}>أدلة استخدام البوابة</a>
      </nav>}
      <form className="search-panel" onSubmit={e=>e.preventDefault()}>
        <label className="search-input"><Search size={20} aria-hidden="true"/><input aria-label={'البحث في '+label} placeholder="ابحث بالعنوان أو الموضوع…" value={query} onChange={e=>setQuery(e.target.value)}/></label>
        {announcements && <label>الموعد<select value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="all">جميع الإعلانات</option><option value="active">سارية بموعد محدّد</option><option value="undated">بلا موعد محدّد</option><option value="expired">انتهى موعدها</option>
        </select></label>}
        {(query || status !== 'all') && <button type="button" className="text-link" onClick={()=>{setQuery('');setStatus('all');}}>مسح البحث والتصفية</button>}
      </form>
      {!guides && <ArticleFeedNotice feed={feed} label={label}/>}
      {(settled || results.length > 0) && <p className="result-count" role="status">عدد النتائج: {results.length.toLocaleString('ar-YE')}</p>}
      <div className={announcements ? 'announcements-list' : 'editorial-grid'}>
        {results.map(a=>announcements ? <AnnouncementCard article={a} key={a.id}/> : <NewsCard article={a} key={a.id}/>)}
      </div>
      {settled && !results.length && <p className="empty-state">{query || status !== 'all' ? 'لا توجد نتائج تطابق البحث والتصفية.' : 'لا توجد مواد منشورة في هذا القسم حالياً.'}</p>}
    </div></>;
}

function PublicPortalContent() {
  const [offices,setOffices]=useState<Office[]>([]);const [error,setError]=useState('');
  const [officesLoaded, setOfficesLoaded] = useState(false);
  const [officesAttempt, setOfficesAttempt] = useState(0);
  const [verify,setVerify]=useState(path==='/verify'||new URLSearchParams(location.search).has('verify'));
  const needsOffices=path==='/directorates'||path.startsWith('/services')||path.startsWith('/offices')||path==='/citizen';
  useEffect(()=>{
    document.title='بوابة أبين الرقمية — السلطة المحلية لمحافظة أبين';
    if(!needsOffices)return;
    const controller=new AbortController();
    const timeout = window.setTimeout(() => {
      controller.abort();
      setError('تعذّر تحميل دليل الجهات. تحقق من الاتصال وأعد المحاولة.');
    }, 15000);
    setError('');
    setOfficesLoaded(false);
    fetch('/api/offices',{signal:controller.signal}).then(async response => {
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!Array.isArray(data?.offices)) throw Error();
      if (!controller.signal.aborted) {
        setOffices(data.offices);
        setOfficesLoaded(true);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setError('تعذّر تحميل دليل الجهات. تحقق من الاتصال وأعد المحاولة.');
    }).finally(() => window.clearTimeout(timeout));
    return () => { window.clearTimeout(timeout); controller.abort(); };
  },[needsOffices, officesAttempt]);
  const [published, setPublished] = useState<PublishedBulletin[]>([]);
  const [pendingArticles, setPendingArticles] = useState(true);
  const [articlesError, setArticlesError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const feed: FeedState = { pending: pendingArticles, failed: articlesError, retry: () => {
    setPendingArticles(true);
    setArticlesError(false);
    setAttempt(n => n + 1);
  }};
  const readsArticles = path === '/' || /^\/(news|announcements)(\/|$)/.test(path);
  useEffect(() => {
    if (!readsArticles) return;
    const controller = new AbortController();
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const response = await fetch('/api/public/bulletins', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Bulletins unavailable');
        const { articles } = await response.json() as { articles: PublishedBulletin[] };
        if (!Array.isArray(articles)) throw new Error('Invalid bulletins');
        if (!controller.signal.aborted) {
          setPublished(articles);
          setArticlesError(false);
        }
      } catch {
        if (!controller.signal.aborted) setArticlesError(true);
      } finally {
        loading = false;
        if (!controller.signal.aborted) setPendingArticles(false);
      }
    }
    void load();
    window.addEventListener('focus', load);
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 15000);
    return () => {
      controller.abort();
      window.removeEventListener('focus', load);
      window.clearInterval(timer);
    };
  }, [readsArticles, attempt]);
  const [directory, setDirectory] = useState<PortalContent>();
  const [liveHome, setLiveHome] = useState<Homepage>();
  const [preview, setPreview] = useState<{ home: Homepage; images: Record<string, string> }>();
  const isPreview = path === '/' && new URLSearchParams(location.search).get('homepagePreview') === '1' && window.parent !== window;
  useEffect(() => {
    if (isPreview) {
      const receive = (event: MessageEvent) => {
        if (event.origin === location.origin && event.source === window.parent && event.data?.type === 'homepage-preview') {
          setPreview({ home: event.data.home, images: event.data.images ?? {} });
        }
      };
      window.addEventListener('message', receive);
      window.parent.postMessage({ type: 'homepage-preview-ready' }, location.origin);
      return () => window.removeEventListener('message', receive);
    }
    const controller = new AbortController();
    fetch('/api/public/homepage', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : undefined).then(home => { if (home) setLiveHome(citizenHomepage(home)); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [isPreview]);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/public/portal-content', { cache: 'no-store', signal: controller.signal })
      .then(response => response.ok ? response.json() : undefined).then(value => { if (value) setDirectory(value); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  const portalContent: PortalContent = {
    ...publicContent,
    ...(directory ? { services: directory.services, officeProfiles: directory.officeProfiles } : {}),
    articles: [...published, ...publicContent.articles].filter(article =>
      article.kind !== 'announcement' || !/^(?:مناقصة تجريبية|إعلان توظيف تجريبي) \d{2} — /.test(article.title)
    ),
  };
  const imageUrl = preview ? (image: { id: string }) => preview.images[image.id] ?? '' : undefined;
  const chrome = preview?.home ?? liveHome ?? homepage;
  const updates=portalContent.articles;
  let content:ReactNode;
  if(path==='/')content=<HomeSections home={chrome} content={portalContent} feed={feed} imageUrl={imageUrl}/>;
  else if(path==='/services')content=<Services offices={offices}/>;
  else if(['/citizen','/services/complaints/apply','/services/track'].includes(path)){
    const tracking=path==='/services/track';
    content=<><PageHeading title={tracking?'متابعة طلب':'الشكاوى والمقترحات والبلاغات'} description={tracking?'أدخل رقم الطلب ورقم الجوال المستخدم عند تقديمه لمعرفة حالته والخطوة التالية.':'أدخل موضوع طلبك وتفاصيله ورقم الجوال للمتابعة.'}/><div className="shell section citizen-space">{error&&<p role="alert">{error}</p>}<Suspense fallback={<p role="status">جارٍ تحميل النموذج…</p>}><CitizenPortal embedded/></Suspense></div></>;
  }
  else if(path.startsWith('/services/'))content=<ServiceDetail id={path.split('/')[2]} offices={offices}/>;
  else if(path==='/offices'||path==='/directorates')content=<Offices offices={offices} error={error}/>;
  else if (path.startsWith('/offices/')) {
    const id = path.split('/')[2];
    if (error) content = <div className="shell section">
      <p role="alert">{error}</p>
      <button type="button" className="primary-button" onClick={() => setOfficesAttempt(value => value + 1)}>إعادة المحاولة</button>
      <a className="text-link" href="/directorates">العودة إلى المديريات</a>
    </div>;
    else if (!officesLoaded) content = <p role="status">جارٍ تحميل المديرية…</p>;
    else content = offices.some(office => office.id === id && isDirectorate(office))
      ? <OfficeDetail offices={offices} id={id} error={error}/> : <NotFound/>;
  }
  else if(path==='/news')content=<Articles feed={feed}/>;
  else if(path==='/announcements')content=<Articles announcements feed={feed}/>;
  else if(path.startsWith('/news/')||path.startsWith('/announcements/')){
    const article=updates.find(u=>u.id===path.split('/')[2] && (path.startsWith('/announcements/') ? u.kind === 'announcement' : u.kind !== 'announcement'));
    content=article?<><PageHeading title={article.title} description={article.summary}/><article className="shell section reading-panel"><ArticleMetadata article={article}/><div className="article-gallery">{article.images?.map(image=>{const url='/api/public/articles/'+article.id+'/images/'+image.id;return <figure key={image.id}><img loading="lazy" decoding="async" width="960" height="600" src={url+'?width=960'} srcSet={`${url}?width=480 480w, ${url}?width=960 960w, ${url}?width=1600 1600w`} sizes="(max-width: 860px) calc(100vw - 40px), 820px" alt={image.alt}/><figcaption>{image.alt}</figcaption></figure>;})}</div>{article.body.filter(p => article.kind !== 'announcement' || !/^تاريخ انتهاء (?:الإعلان|الاعلان)\s*[:：]\s*$/.test(p.trim())).map((p,index)=><p key={index}>{p}</p>)}<a className="text-link" href={article.kind==='announcement'?'/announcements':article.kind==='guide'?'/news?type=guides':'/news'}>العودة إلى {article.kind==='announcement'?'الإعلانات':article.kind==='guide'?'الأدلة':'الأخبار'} <ArrowLeft size={18}/></a></article></>:pendingArticles?<p className="shell section" role="status">جارٍ تحميل المادة…</p>:articlesError?<div className="shell section"><ArticleFeedNotice feed={feed} label="المادة"/></div>:<NotFound/>;
  }
  else if (path === '/about') content = <>
    <PageHeading title="عن محافظة أبين" description="نبذة عن المحافظة ومديرياتها والقطاع الزراعي والخدمات الرقمية المخطط لها."/>
    <div className="shell section">
      <div className="detail-grid">
        <article className="paper-panel">
          <h2>أبين ومقوماتها</h2>
          <p>تقع أبين في جنوب اليمن، شرق عدن، وتطل على البحر العربي. زنجبار مركز المحافظة، التي تضم 11 مديرية. وتُعد دلتا أبين ووادي بنا من أبرز مناطقها الزراعية، ومن محاصيلها القطن والخضروات والفواكه والحبوب.</p>
          <h3>الشريط الساحلي والثروة السمكية</h3>
          <p>يمتد ساحل أبين على البحر العربي من زنجبار مرورًا بشُقرة وصولًا إلى أحور. وتنتشر على الساحل مراكز للإنزال السمكي تُستقبل فيها مصيدات الصيادين. ويتيح تنوع الموارد البحرية فرصًا لتطوير الصيد وتجهيز الأسماك وحفظها ونقلها، إلى جانب الاستزراع السمكي.</p>
          <a className="text-link" href="/directorates">تعرّف إلى المديريات <ArrowLeft size={18} aria-hidden="true"/></a>
        </article>
        <section className="service-facts" aria-labelledby="abyan-facts">
          <h2 id="abyan-facts">أبين بالأرقام</h2>
          <dl>
            <dt>المساحة الإدارية</dt><dd><a className="about-stat-source" href="https://www.yemeninvestment.org/why_abyan.php"><strong>16,943 كم²</strong></a></dd>
            <dt>عدد السكان · تقدير 2026</dt><dd><a className="about-stat-source" href="https://www.ipcinfo.org/fileadmin/user_upload/ipcinfo/docs/IPC_Yemen_GoY_Acute_Food_Insecurity_Mar_Dec2026_Snapshot.pdf#page=2"><strong>654,100 نسمة</strong></a></dd>
            <dt>الأراضي الصالحة للزراعة · 2022</dt><dd><a className="about-stat-source" href={abyanAgricultureSource}><strong>60,756 هكتارًا</strong></a></dd>
            <dt>المساحة المحصولية · 2022</dt><dd><a className="about-stat-source" href={abyanAgricultureSource}><strong>37,782 هكتارًا</strong></a></dd>
          </dl>
        </section>
      </div>
      <section aria-labelledby="planned-digital-services">
        <h2 className="subheading" id="planned-digital-services">الخدمات الرقمية المخطط لها</h2>
        <div className="paper-panel">
          <p>تتضمن خطة التوسع تقديم الطلبات وإرفاق المستندات ومتابعة حالة المعاملة إلكترونيًا. تُتاح الخدمات للتقديم بعد اعتماد إجراءاتها من الجهات المختصة.</p>
          <ul>
            <li><strong>تراخيص البناء</strong> لتقديم طلب الإصدار وإرفاق المخططات والوثائق ومتابعة المراجعة.</li>
            <li><strong>تراخيص مزاولة المهنة</strong> لتقديم طلبات الإصدار والتجديد ومتابعة استكمال المتطلبات.</li>
            <li><strong>خدمات المنشآت والسجل التجاري</strong> للاطلاع على المتطلبات وتقديم الطلبات المتاحة لدى الجهات المختصة.</li>
            <li><strong>الشهادات والإفادات والمواعيد</strong> لطلب الوثائق ومتابعة إصدارها وحجز موعد عند الحاجة إلى مراجعة المكتب.</li>
          </ul>
          <a className="text-link" href="/services">عرض دليل الخدمات <ArrowLeft size={18} aria-hidden="true"/></a>
        </div>
      </section>
    </div>
  </>;
  else if(path==='/contact')content=<><PageHeading title="تواصل معنا" description="اختر قناة التواصل المناسبة لموضوعك."/><div className="shell section contact-grid"><article className="paper-panel"><MessageSquare/><h2>تقديم شكوى أو مقترح</h2><p>قدّم شكوى أو مقترحًا وتابع الرد من المكان نفسه.</p><a className="primary-button" href="/services/complaints/apply">تقديم شكوى أو مقترح</a><a className="text-link" href="/services/complaints/apply">شكوى أو مقترح</a></article><article className="paper-panel"><Search/><h2>طلب سبق تقديمه</h2><p>راجع حالته أو استكمل البيانات المطلوبة عبر صفحة المتابعة.</p><a className="text-link" href="/services/track">متابعة بلاغ أو طلب <ArrowLeft size={18}/></a></article><article className="paper-panel"><Landmark/><h2>الاتصال الرسمي</h2><p>تظهر وسائل التواصل المعتمدة ضمن صفحة الجهة عند نشرها.</p><a className="text-link" href="/offices">دليل المديريات <ArrowLeft size={18}/></a></article></div></>;
  else if(path==='/privacy')content=<><PageHeading title="الخصوصية والمساعدة" description="إرشادات تقديم الطلبات ومتابعتها."/><article className="shell section reading-panel"><h2>بيانات الطلب</h2><p>تُستخدم البيانات المدخلة لمعالجة الطلب ومتابعته. تظهر للمستفيد حالته والرد المنشور وطلبات الاستكمال، وتبقى الإفادات الداخلية ضمن بيئة الموظفين.</p><h2>حماية المتابعة</h2><p>احتفظ برقم الطلب ورقم الجوال المستخدم للتقديم ولا تشاركهما مع الآخرين.</p><a href="/contact" className="text-link">المساعدة والتواصل <ArrowLeft size={18}/></a></article></>;
  else if(path==='/verify')content=<><PageHeading title="التحقق من وثيقة" description="تحقّق من صحة مرجع الوثيقة الصادرة عبر نظام المراسلات."/><div className="shell section"><button className="primary-button" onClick={()=>setVerify(true)}><FileCheck2/> فتح التحقق من وثيقة</button></div></>;
  else content=<NotFound/>;
  return <ContentContext.Provider value={portalContent}><OfficesContext.Provider value={offices}><div className="public-portal redesign public-focus is-inner abyan-theme abyan-local-identity" lang="ar" dir="rtl"><AbyanBackdrop featured={path === '/' ? chrome.sections.find(section => section.id === 'hero' && section.visible)?.image ?? undefined : undefined} resolveImage={imageUrl}/><a className="skip-link" href="#main-content">انتقل إلى المحتوى</a><div className="ag-shell"><HomeHeader section={chrome.header} imageUrl={imageUrl}><main id="main-content" tabIndex={-1}>{content}</main><HomeFooter section={chrome.footer} imageUrl={imageUrl}/></HomeHeader></div>{verify&&<div className="public-verification"><Suspense fallback={<p role="status">جارٍ تحميل التحقق…</p>}><LetterVerificationModal initialRef={new URLSearchParams(location.search).get('verify')??''} onClose={()=>setVerify(false)}/></Suspense></div>}</div></OfficesContext.Provider></ContentContext.Provider>;
}
export default function PublicPortal(){
  const imagesReady=useHomeImagesReady(path==='/');
  return <HomeImagesReady.Provider value={imagesReady}><AbyanSceneProvider imagesReady={imagesReady}><PublicPortalContent/></AbyanSceneProvider></HomeImagesReady.Provider>;
}
