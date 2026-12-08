import React, { useRef } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { TitleCard } from './TitleCard.jsx';

export function ShelfRow({ shelf, onSelect, onQuickAction, onSeeAll }) {
  const scrollerRef = useRef(null);

  const scrollByAmount = (dir) => {
    if (!scrollerRef.current) return;
    const width = scrollerRef.current.clientWidth;
    scrollerRef.current.scrollBy({ left: dir * width * 0.8, behavior: 'smooth' });
  };

  if (!shelf?.items?.length) return null;

  return (
    <section className="relative animate-fade-in">
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
            {shelf.title}
          </h2>
          {shelf.subtitle && (
            <p className="mt-0.5 text-xs text-zinc-400 sm:text-sm">{shelf.subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-1 sm:flex">
            <button
              type="button"
              onClick={() => scrollByAmount(-1)}
              aria-label="Scroll left"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-zinc-300 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollByAmount(1)}
              aria-label="Scroll right"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/5 text-zinc-300 ring-1 ring-white/10 transition hover:bg-white/10 hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {onSeeAll && shelf.browseParams && (
            <button
              type="button"
              onClick={() => onSeeAll(shelf.browseParams)}
              className="inline-flex items-center gap-1 rounded-full bg-white/5 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-white/10 transition hover:bg-amber-400/15 hover:ring-amber-400/30"
            >
              See all
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="shelf-scroll -mx-1 flex gap-3.5 overflow-x-auto px-1 pb-2 pt-1"
      >
        {shelf.items.map((item) => (
          <TitleCard
            key={item.id}
            item={item}
            compact
            onSelect={onSelect}
            onQuickAction={onQuickAction}
          />
        ))}
      </div>
    </section>
  );
}
