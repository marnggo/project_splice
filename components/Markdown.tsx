import { Fragment, memo } from 'react';
import { cn } from '@/lib/cn';
import { parseBlocks, parseInline } from '@/lib/markdown';

function Inline({ text }: { text: string }) {
  return parseInline(text).map((t, i) =>
    t.kind === 'strong' ? (
      <strong key={i} className="font-medium text-ink">{t.text}</strong>
    ) : t.kind === 'em' ? (
      <em key={i}>{t.text}</em>
    ) : t.kind === 'code' ? (
      <code key={i} className="rounded-md bg-inset px-1 py-px font-mono text-[0.85em] text-ink">{t.text}</code>
    ) : (
      <Fragment key={i}>{t.text}</Fragment>
    ),
  );
}

/** Renders step output. Safe for half-streamed text; never injects HTML. */
export const Markdown = memo(function Markdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn('max-w-[68ch] space-y-3 text-[15px] leading-[1.55] text-dim', className)}>
      {parseBlocks(text).map((b, i) => {
        switch (b.kind) {
          case 'heading':
            return b.level === 1 ? (
              <h3 key={i} className="pt-1 text-[17px] font-medium tracking-[-0.01em] text-ink"><Inline text={b.text} /></h3>
            ) : (
              <h4 key={i} className="pt-1.5 text-[15px] font-medium text-ink"><Inline text={b.text} /></h4>
            );
          case 'para':
            return <p key={i}><Inline text={b.text} /></p>;
          case 'quote':
            return (
              <blockquote key={i} className="border-l border-ink pl-3 text-ink">
                <Inline text={b.text} />
              </blockquote>
            );
          case 'list': {
            const List = b.ordered ? 'ol' : 'ul';
            return (
              <List key={i} className={cn('space-y-1 pl-5', b.ordered ? 'list-decimal' : b.items[0]?.checked == null && 'list-disc')}>
                {b.items.map((it, j) =>
                  it.checked == null ? (
                    <li key={j} className="pl-0.5 marker:text-faint"><Inline text={it.text} /></li>
                  ) : (
                    <li key={j} className="-ml-5 flex list-none gap-2">
                      <span
                        aria-label={it.checked ? 'done' : 'to do'}
                        className={cn(
                          'mt-[5px] size-3 shrink-0 rounded-[3px] border',
                          it.checked ? 'border-ink bg-ink' : 'border-muted',
                        )}
                      />
                      <span><Inline text={it.text} /></span>
                    </li>
                  ),
                )}
              </List>
            );
          }
          case 'code':
            return (
              <pre key={i} className="overflow-x-auto rounded-[12px] bg-inset p-4 font-mono text-[12px] leading-[1.5] text-ink">
                {b.text}
              </pre>
            );
          case 'table':
            return (
              <div key={i} className="overflow-x-auto rounded-[12px] border border-line">
                <table className="w-full border-collapse text-left text-[13px] tabular-nums">
                  <thead className="bg-inset text-ink">
                    <tr>{b.head.map((h, j) => <th key={j} className="px-2.5 py-1.5 font-medium"><Inline text={h} /></th>)}</tr>
                  </thead>
                  <tbody>
                    {b.rows.map((r, j) => (
                      <tr key={j} className="border-t border-line">
                        {r.map((c, k) => <td key={k} className="px-2.5 py-1.5 align-top"><Inline text={c} /></td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
        }
      })}
    </div>
  );
});
