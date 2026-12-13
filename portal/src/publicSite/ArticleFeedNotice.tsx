export interface FeedState {
  pending: boolean;
  failed: boolean;
  retry: () => void;
}

export function ArticleFeedNotice({ feed, label }: { feed?: FeedState; label: string }) {
  if (feed?.pending) return <p role="status">جارٍ تحميل {label}…</p>;
  if (feed?.failed) return <div role="status" className="feed-notice">
    تعذّر تحديث {label}. <button type="button" className="text-link" onClick={feed.retry}>إعادة المحاولة</button>
  </div>;
  return null;
}
