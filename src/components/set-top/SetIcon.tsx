import React from 'react';
import { Layers } from 'lucide-react';
import type { MTGSet } from '../../types';

/** Symbol dodatku ze Scryfall (czarny SVG, odwrócony na jasny). */
export const SetIcon: React.FC<{ set?: Pick<MTGSet, 'icon_svg_uri'>; className?: string }> = ({ set, className = 'w-4 h-4' }) =>
  set?.icon_svg_uri ? (
    <img src={set.icon_svg_uri} alt="" loading="lazy" className={`${className} object-contain invert opacity-80 shrink-0`} />
  ) : (
    <Layers className={`${className} text-stone-500 shrink-0`} />
  );
