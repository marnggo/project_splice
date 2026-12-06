import { cn } from '@/lib/cn';
import type { ToolName } from '@/lib/run/types';

// 8×8 pixel icons, drawn once as bitmaps. '#' = lit pixel.
const BITMAPS = {
  globe: ['..####..', '.#.##.#.', '#..##..#', '########', '#..##..#', '########', '.#.##.#.', '..####..'],
  doc: ['#####...', '#...##..', '#....##.', '#.###.#.', '#.....#.', '#.###.#.', '#.....#.', '#######.'],
  spark: ['...#....', '...#....', '..###...', '#######.', '..###...', '...#....', '...#..#.', '......#.'],
  check: ['........', '......##', '.....##.', '#...##..', '##.##...', '.###....', '..#.....', '........'],
  // A splice: two strands joined by a slash, "-/-".
  logo: ['.....##.', '.....##.', '....##..', '##.##.##', '##.##.##', '..##....', '.##.....', '.##.....'],
  search: ['.####...', '#....#..', '#....#..', '#....#..', '#....#..', '.####...', '.....##.', '......##'],
  trash: ['..####..', '########', '.#....#.', '.#.##.#.', '.#.##.#.', '.#.##.#.', '.#....#.', '..####..'],
  pause: ['........', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '.##..##.', '........'],
  play: ['.#......', '.##.....', '.###....', '.####...', '.####...', '.###....', '.##.....', '.#......'],
  dots: ['........', '........', '........', '##.##.##', '##.##.##', '........', '........', '........'],
  chevron: ['........', '........', '#......#', '##....##', '.##..##.', '..####..', '...##...', '........'],
  arrow: ['........', '....#...', '....##..', '#######.', '#######.', '....##..', '....#...', '........'],
  pencil: ['.....##.', '....####', '...####.', '..####..', '.####...', '####....', '###.....', '##......'],
  rewind: ['........', '..#...#.', '.##..##.', '###.###.', '###.###.', '.##..##.', '..#...#.', '........'],
  alert: ['...##...', '...##...', '...##...', '...##...', '...##...', '........', '...##...', '...##...'],
} as const;

export type PixelName = keyof typeof BITMAPS;

const PATHS = Object.fromEntries(
  Object.entries(BITMAPS).map(([k, rows]) => [
    k,
    rows.flatMap((row, y) => [...row].map((c, x) => (c === '#' ? `M${x} ${y}h1v1h-1z` : ''))).join(''),
  ]),
) as Record<PixelName, string>;

export function Pixel({ name, className }: { name: PixelName; className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 8 8" shapeRendering="crispEdges" className={cn('size-3 shrink-0', className)}>
      <path d={PATHS[name]} fill="currentColor" />
    </svg>
  );
}

export const TOOL_PIXEL: Record<ToolName, PixelName> = { web_search: 'globe', read_page: 'doc', synthesize: 'spark' };

/** A key cap. Inherits color, so it reads on light and dark surfaces alike. */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        'inline-grid h-5 min-w-5 shrink-0 place-items-center rounded-full border border-current/45 px-1.5 font-mono text-[9px] font-medium uppercase tracking-[0.06em]',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** The small "something is running" ring: a track and a turning red arc. */
export function Ring({ size = 14, width = 2.5, className }: { size?: number; width?: number; className?: string }) {
  const r = (size - width) / 2;
  return (
    <svg aria-hidden width={size} height={size} viewBox={`0 0 ${size} ${size}`} className={cn('shrink-0', className)}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={width} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="var(--red)"
        strokeWidth={width}
        pathLength={100}
        strokeDasharray="62 100"
        className="origin-center motion-safe:animate-[spin_1.6s_linear_infinite]"
      />
    </svg>
  );
}
