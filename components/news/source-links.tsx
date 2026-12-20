import type { Group } from "@/lib/supply-news/model";

export function SourceLinks({ group }: { group: Group }) {
  return (
    <div className="flex min-w-0 max-w-full flex-wrap gap-x-4 [overflow-wrap:anywhere]">
      {group.links.map((story, i) => (
        <a
          key={story.id}
          className="inline-flex min-h-11 max-w-full min-w-0 items-center text-sm font-medium text-line-now underline underline-offset-4"
          href={story.canonical_url}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
          aria-label={story.source + " 원문 새 창에서 열기 · " + story.title}
        >
          {story.source}{group.links.filter((x) => x.source === story.source).length > 1 ? " " + (i + 1) : ""} ↗
        </a>
      ))}
    </div>
  );
}
