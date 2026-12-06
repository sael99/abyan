import type {PortalAppearance} from './portalContent';
export interface HomeImage {id:string;alt:string;position:'center'|'left'|'right'}
export interface HomeItem {id:string;title:string;description:string;href:string;image:HomeImage|null}
export interface HomeSection {id:string;visible:boolean;text:Record<string,string>;image:HomeImage|null;items:HomeItem[];sourceIds:string[]}
export interface Homepage {revision:number;sections:HomeSection[];header:HomeSection;footer:HomeSection}
const item=(id:string,title:string,description='',href=''):HomeItem=>({id,title,description,href,image:null});
const section=(id:string,text:Record<string,string>,items:HomeItem[]=[]):HomeSection=>({id,visible:true,text,items,image:null,sourceIds:[]});
export const announcementSection=():HomeSection=>section('announcements',{eyebrow:'الإعلانات',title:'الإعلانات والمواعيد المهمة',description:'',linkLabel:'جميع الإعلانات',linkHref:'/announcements',empty:'لا توجد إعلانات منشورة حالياً.'});

/** Adapt the earlier nine-section schema without changing saved text, images or revision. */
export function upgradeHomepage(home:Homepage,articleKinds:Record<string,string>={}):Homepage {
 if(home.sections.some(s=>s.id==='announcements'))return home;
 const announcements=announcementSection();
 const news=home.sections.find(s=>s.id==='news');
 announcements.visible=news?.visible??true;
 announcements.sourceIds=(news?.sourceIds??[]).filter(id=>articleKinds[id]==='announcement');
 const sections=home.sections.map(s=>s.id==='news'?{...s,sourceIds:s.sourceIds.filter(id=>articleKinds[id]!=='announcement')}:s);
 const index=sections.findIndex(s=>s.id==='news');sections.splice(index<0?sections.length:index+1,0,announcements);
 return {...home,sections};
}
export const sectionNames:Record<string,string>={hero:'الافتتاحية',quick:'الوصول السريع',intro:'التعريف بالبوابة',services:'الخدمات',news:'الأخبار',announcements:'الإعلانات',offices:'المكاتب والمديريات',steps:'خطوات تقديم الطلب',faq:'الأسئلة الشائعة',cta:'الروابط المساندة',header:'ترويسة الصفحة',footer:'تذييل الصفحة'};
export const fieldNames:Record<string,string>={eyebrow:'العنوان التمهيدي',title:'العنوان',accent:'تكملة العنوان',description:'النص التعريفي',note:'الملاحظة',linkLabel:'نص الرابط',linkHref:'وجهة الرابط',bottom:'النص السفلي',scrollLabel:'نص رابط اكتشاف البوابة',centerTitle:'عنوان الرسم',centerText:'وصف الرسم',brand:'اسم البوابة',subtitle:'الاسم الفرعي',utility:'النص الرسمي العلوي',badge:'شارة النسخة',staff:'نص دخول الموظفين',search:'عبارة البحث',track:'نص متابعة الطلب',copyright:'نص حقوق الصفحة',empty:'رسالة عدم وجود محتوى'};
export function homepageDefaults(appearance:PortalAppearance):Homepage{
 const hero=section('hero',{eyebrow:'السلطة المحلية لمحافظة أبين',title:appearance.title,description:appearance.introduction,note:'',bottom:'بوابة أبين الرقمية',scrollLabel:'آخر أخبار المحافظة'},[item('report','إرسال بلاغ','','/services/complaints/apply?kind=report'),item('track','متابعة بلاغ','','/services/track')]);hero.image=appearance.imageId?{id:appearance.imageId,alt:appearance.imageAlt,position:appearance.position}:null;
 const home:Homepage={revision:appearance.revision,sections:[hero,
 section('quick',{title:'منصة البلاغات'},[item('report','إرسال بلاغ','أبلغ عن مشكلة خدمية وحدد موقعها عند الحاجة.','/services/complaints/apply?kind=report'),item('track','متابعة بلاغ','راجع الرد واستكمل المعلومات من المكان نفسه.','/services/track')]),
 section('intro',{eyebrow:'أبين، أقرب إليك',title:'المعلومة في متناولك.',accent:'والخدمة تبدأ من هنا.',description:'مساحة تجمع معلومات المحافظة وخدماتها وجهاتها؛ لتصل إلى ما تحتاجه، وتعرف خطوتك التالية، وتتواصل مع المكتب المختص.'},[item('offices','تعرّف إلى الجهات'),item('services','استكشف الخدمات'),item('track','تابع طلبك')]),
 section('services',{eyebrow:'مصممة حول احتياجك',title:'لكل خطوة، خدمة.',description:'',note:'الخدمات متاحة تدريجياً. تعرّف إلى حالة الخدمة ومتطلباتها قبل التقديم.',linkLabel:'جميع الخدمات',linkHref:'/services',empty:'لا توجد خدمات منشورة حالياً.'}),
 section('news',{eyebrow:'أخبار المحافظة',title:'آخر أخبار المحافظة',description:'',linkLabel:'جميع الأخبار',linkHref:'/news',empty:'تُعرض الأخبار هنا بعد نشرها.'}),
 announcementSection(),
 section('offices',{eyebrow:'المكاتب والمديريات',title:'اعرف الجهة.',accent:'واختصر الطريق.',description:'تعرّف إلى مكاتب المحافظة وفروعها في المديريات، واطّلع على المعلومات والخدمات المرتبطة بكل جهة.',linkLabel:'استعرض دليل الجهات',linkHref:'/offices',centerTitle:'محافظة أبين',centerText:'جهات تتكامل لخدمتك'},[item('directorates','المديريات','','/offices?category=directorate'),item('executive','المكاتب التنفيذية','','/offices?category=executive'),item('branches','فروع المكاتب','','/offices?category=branch')]),
 section('steps',{eyebrow:'خطوات واضحة',title:'من تقديم الطلب،',accent:'إلى متابعة الرد.',description:'ابدأ بالشكاوى والمقترحات المتاحة في النسخة الحالية.',linkLabel:'التعرّف إلى خدمة الشكاوى',linkHref:'/services/complaints'},[item('one','تعرّف إلى الخدمة','راجع المتطلبات والجهة المسؤولة وحالة إتاحة التقديم.'),item('two','قدّم طلبك','أدخل الموضوع والتفاصيل ورقم الجوال، واحتفظ برقم الطلب.'),item('three','تابع واستكمل','راجع حالة الطلب، وأضف المعلومات المطلوبة، واطّلع على الرد.')]),
 section('faq',{eyebrow:'قبل أن تبدأ',title:'أسئلة شائعة',description:''},[item('tracking','كيف أتابع طلبي؟','افتح صفحة متابعة الطلب وأدخل رقم الطلب ورقم الجوال الذي استخدمته عند التقديم.'),item('coming','ماذا تعني علامة «قريباً»؟','تعني أن معلومات الخدمة معروضة للتعريف، وأن التقديم غير متاح حتى اعتماد وتنفيذ مسارها.'),item('supplement','كيف أستكمل المعلومات الناقصة؟','إذا طُلب منك استكمال بيانات، ستظهر الرسالة وخانة الرد ضمن صفحة متابعة الطلب نفسه.'),item('office','أين أجد معلومات المكتب المختص؟','استخدم دليل المكاتب والمديريات للبحث عن الجهة والاطلاع على معلوماتها المنشورة.')]),
 section('cta',{eyebrow:'روابط مساندة',title:'معلومات تساعدك',accent:'',description:''},[item('services','دليل الخدمات','','/services'),item('offices','المكاتب والمديريات','','/offices'),item('contact','المساعدة والتواصل','','/contact')])],
 header:section('header',{brand:'بوابة أبين الرقمية',subtitle:'السلطة المحلية لمحافظة أبين',utility:'الجمهورية اليمنية · السلطة المحلية بمحافظة أبين',badge:'نسخة تجريبية',staff:'دخول الموظفين',search:'ابحث في دليل الخدمات',track:'متابعة بلاغ',note:'معلومة واضحة. خدمة أقرب.'},[item('home','الرئيسية','','/'),item('reports','البلاغات','','/services/complaints/apply?kind=report'),item('news','الأخبار','','/news'),item('announcements','الإعلانات','','/announcements'),item('contact','تواصل معنا','','/contact')]),
 footer:section('footer',{brand:'محافظة أبين',description:'البوابة الرقمية للمعلومات والخدمات والتواصل مع الجهات المختصة.',note:'تصور تجريبي؛ لم يُربط بالدومين الرسمي بعد.',copyright:'محافظة أبين · الجمهورية اليمنية',bottom:'النسخة التجريبية للبوابة الرقمية'},[item('about','عن أبين','المحافظة','/about'),item('offices','المكاتب والمديريات','المحافظة','/offices'),item('news','الأخبار والإعلانات','المحافظة','/news'),item('services','دليل الخدمات','خدمات المستفيد','/services'),item('track','متابعة طلب','خدمات المستفيد','/services/track'),item('complaints','الشكاوى والمقترحات','خدمات المستفيد','/services/complaints/apply'),item('privacy','الخصوصية والمساعدة','روابط مهمة','/privacy'),item('contact','تواصل معنا','روابط مهمة','/contact'),item('staff','دخول الموظفين','روابط مهمة','/staff')])};
 const order=['hero','quick','news','announcements','cta','services','offices','intro','steps','faq'];
 home.sections.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id));
 home.sections=home.sections.map(s=>['services','offices','intro','steps','faq'].includes(s.id)?{...s,visible:false}:s);
 return home;
}
export function homeImageIds(home:Homepage,visibleOnly=false){return [...new Set([home.header,...home.sections,home.footer].filter(s=>!visibleOnly||s.visible).flatMap(s=>[s.image?.id,...s.items.map(i=>i.image?.id)]).filter((id):id is string=>!!id))];}
