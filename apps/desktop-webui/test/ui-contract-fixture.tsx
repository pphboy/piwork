import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { provideDialogIcons, Button, Dialog, DialogContent, DialogTitle, DialogTrigger, DialogHeader, DialogHeaderClose, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, Input, Sheet, SheetContent, SheetTitle, SheetTrigger, fieldClass } from '../src/ui/index.js';
import { sharedIcon } from '../../ui-shared/feedback-primitives.js';

provideDialogIcons(sharedIcon);

function Fixture() {
  const [count, setCount] = React.useState(0);
  return <><Button asChild disabled><a href="#changed" onClick={() => setCount(c => c + 1)}>Disabled link</a></Button><output>{count}</output>
    <DropdownMenu><DropdownMenuTrigger>Menu</DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem onSelect={() => setCount(c => c + 1)}>Action</DropdownMenuItem><DropdownMenuSub><DropdownMenuSubTrigger>More</DropdownMenuSubTrigger><DropdownMenuSubContent><DropdownMenuItem>Nested</DropdownMenuItem></DropdownMenuSubContent></DropdownMenuSub></DropdownMenuContent></DropdownMenu>
    <Dialog><DialogTrigger>Dialog</DialogTrigger><DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>Confirmation</DialogTitle><DialogHeaderClose label="Close dialog" /></DialogHeader><Button>Confirm</Button></DialogContent></Dialog>
    {(['left', 'right', 'top', 'bottom'] as const).map(side => <Sheet key={side}><SheetTrigger>Sheet {side}</SheetTrigger><SheetContent side={side}><SheetTitle>Sheet {side} title</SheetTitle></SheetContent></Sheet>)}
    {/* Same shared role rendered both ways; used by v6-controls to compare computed styles. */}
    <section aria-label="Parity">
      <div><button className="button primary" data-testid="native-size">A</button><Button variant="primary" data-testid="react-size">A</Button></div>
      <div><button className="button small ui-secondary" data-testid="native-inline">A</button><Button variant="secondary" size="sm" data-testid="react-inline">A</Button></div>
      <div><button className="button primary ui-size-icon" aria-label="native compact icon" data-testid="native-icon-compact">+</button><Button size="icon" aria-label="react compact icon" data-testid="react-icon-compact">+</Button></div>
      <div><button className="button icon-button quiet" aria-label="native hit icon" data-testid="native-icon-hit">+</button><Button variant="ghost" size="icon" className="icon-button quiet" aria-label="react hit icon" data-testid="react-icon-hit">+</Button></div>
      <div><button className="button icon-button quiet" disabled data-testid="native-icon-disabled">+</button><Button variant="ghost" size="icon" className="icon-button quiet" disabled data-testid="react-icon-disabled">+</Button><button className="button icon-button quiet" aria-disabled="true" data-testid="aria-icon-disabled">+</button></div>
      <div><button className="button ui-secondary" aria-pressed="true" data-testid="native-selected">A</button><Button variant="secondary" aria-pressed="true" data-testid="react-selected">A</Button></div>
      <div><button className="button ui-secondary" disabled data-testid="native-disabled">A</button><Button variant="secondary" disabled data-testid="react-disabled">A</Button></div>
      <div><button className="button ui-secondary" disabled aria-busy="true" data-testid="native-busy">A</button><Button variant="secondary" loading data-testid="react-busy">A</Button></div>
      <div><label className="field">Name<input className={fieldClass} data-testid="native-field-parity" /></label><label className="field">Name<Input data-testid="react-field-parity" /></label></div>
    </section>
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
