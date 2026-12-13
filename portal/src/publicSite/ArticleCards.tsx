import { useContext } from 'react';
import { HomeImagesReady } from './homeImages';
import { ArrowLeft, CalendarDays, Clock3, Megaphone } from 'lucide-react';
import type { PortalArticle } from './portalContent';

export function formatPublicDate(value?: string) {
  if (!value) return '';
  const date = new Date(value.length === 10 ? value + 'T12:00:00+03:00' : value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('ar-YE', { dateStyle: 'medium', timeZone: 'Asia/Aden' }).format(date);
}

export function deadlineStatus(article: PortalArticle, now = Date.now()) {
  const date = article.deadline;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return 'undated';
  const end = Date.parse(date + 'T23:59:59.999+03:00');
  if (!Number.isFinite(end) || new Date(end).toISOString().slice(0, 10) !== date) return 'undated';
  return now > end ? 'expired' : 'active';
}

export function orderAnnouncements(articles: PortalArticle[], now = Date.now()) {
  const order = { active: 0, undated: 1, expired: 2 };
  return [...articles].sort((a, b) => {
    const first = deadlineStatus(a, now), second = deadlineStatus(b, now);
    if (first !== second) return order[first] - order[second];
    if (first === 'undated') return 0;
    const byDate = a.deadline!.localeCompare(b.deadline!);
    return first === 'expired' ? -byDate : byDate;
  });
}

export function ArticleImage({ article, full = false }: { article: PortalArticle; full?: boolean }) {
  const imagesReady = useContext(HomeImagesReady);
  const image = article.images?.[0];
  if (!image) return null;
  const url = '/api/public/articles/' + article.id + '/images/' + image.id;
  return <img className="article-cover" loading="lazy" decoding="async"
    src={imagesReady ? url + '?width=480' : undefined}
    srcSet={imagesReady ? `${url}?width=480 480w, ${url}?width=960 960w` : undefined}
    sizes={full ? '(max-width: 700px) calc(100vw - 40px), 54vw' : '(max-width: 700px) calc(100vw - 40px), (max-width: 1000px) 45vw, 380px'}
    width="960" height="600" alt={image.alt} />;
}

export function ArticleMetadata({ article }: { article: PortalArticle }) {
  const published = formatPublicDate(article.publishedAt);
  const status = deadlineStatus(article);
  return <div className="article-meta">
    {article.kind === 'announcement' && <strong className={'announcement-deadline ' + status}><Clock3 size={17} aria-hidden="true" />
      {status === 'undated' ? 'لم يُحدّد موعد نهائي' : <>{status === 'expired' ? 'انتهى الموعد في ' : 'سارٍ حتى '}<time dateTime={article.deadline}>{new Intl.DateTimeFormat('ar-YE', {dateStyle:'long', timeZone:'Asia/Aden'}).format(new Date(article.deadline + 'T12:00:00+03:00'))}</time></>}
    </strong>}
    <span>{article.kind === 'announcement' ? 'إعلان' : article.kind === 'guide' ? 'دليل إرشادي' : 'خبر'}{article.category ? ' · ' + article.category : ''}</span>
    {published && <span><CalendarDays size={15} aria-hidden="true" />نُشر <time dateTime={article.publishedAt}>{published}</time></span>}
    {article.kind === 'announcement' && article.issuer && <span>الجهة المعلنة: {article.issuer}</span>}
  </div>;
}

export function NewsCard({ article, featured = false }: { article: PortalArticle; featured?: boolean }) {
  return <article className={'news-card ' + (article.images?.length ? 'with-image' : 'without-image')}>
    <a href={'/news/' + article.id} className="news-card-link">
      <ArticleImage article={article} full={featured} />
      <div className="news-card-copy"><ArticleMetadata article={article} /><h3>{article.title}</h3><p>{article.summary}</p><span className="text-link">{article.kind==='guide'?'قراءة الدليل':'قراءة الخبر'} <ArrowLeft size={18} aria-hidden="true" /></span></div>
    </a>
  </article>;
}

export function AnnouncementCard({ article }: { article: PortalArticle }) {
  return <article className="announcement-row"><span className="announcement-icon" aria-hidden="true"><Megaphone size={23} /></span><div><ArticleMetadata article={article} /><h3><a href={'/announcements/' + article.id}>{article.title}</a></h3><ArticleImage article={article} /><p>{article.summary}</p><a className="text-link" href={'/announcements/' + article.id}>عرض التفاصيل <ArrowLeft size={18} aria-hidden="true" /></a></div></article>;
}
