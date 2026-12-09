import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { Button } from './primitives/button.js';

export interface WorksLayoutProps {
  label: string;
  selected: 'list' | 'grid';
  options: { id: 'list' | 'grid'; label: string; icon: string }[];
}

/** Presentation only; the host owns layout state and delegated actions. */
export function mountWorksLayout(container: Element) {
  const root = createRoot(container);
  return {
    render(props: WorksLayoutProps) {
      flushSync(() => root.render(<div className="works-layout-switch" role="group" aria-label={props.label}>
        {props.options.map(option => <Button key={option.id} variant="ghost" size="icon" className={`button icon-button quiet ${props.selected === option.id ? 'active' : ''}`} data-action="works-layout" data-id={option.id} data-layout={option.id} data-ui-tip={option.label} aria-label={option.label} aria-pressed={props.selected === option.id}><span dangerouslySetInnerHTML={{ __html: option.icon }} /></Button>)}
      </div>));
    },
    dispose() { root.unmount(); },
  };
}
