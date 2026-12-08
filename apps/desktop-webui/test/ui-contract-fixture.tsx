import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Dialog, DialogContent, DialogTitle, DialogTrigger, DialogHeader, DialogHeaderClose, DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent, Sheet, SheetContent, SheetTitle, SheetTrigger } from '../src/ui/index.js';

function Fixture() {
  const [count, setCount] = React.useState(0);
  return <><Button asChild disabled><a href="#changed" onClick={() => setCount(c => c + 1)}>Disabled link</a></Button><output>{count}</output>
    <DropdownMenu><DropdownMenuTrigger>Menu</DropdownMenuTrigger><DropdownMenuContent><DropdownMenuItem onSelect={() => setCount(c => c + 1)}>Action</DropdownMenuItem><DropdownMenuSub><DropdownMenuSubTrigger>More</DropdownMenuSubTrigger><DropdownMenuSubContent><DropdownMenuItem>Nested</DropdownMenuItem></DropdownMenuSubContent></DropdownMenuSub></DropdownMenuContent></DropdownMenu>
    <Dialog><DialogTrigger>Dialog</DialogTrigger><DialogContent aria-describedby={undefined}><DialogHeader><DialogTitle>Confirmation</DialogTitle><DialogHeaderClose label="Close dialog" /></DialogHeader><Button>Confirm</Button></DialogContent></Dialog>
    {(['left', 'right', 'top', 'bottom'] as const).map(side => <Sheet key={side}><SheetTrigger>Sheet {side}</SheetTrigger><SheetContent side={side}><SheetTitle>Sheet {side} title</SheetTitle></SheetContent></Sheet>)}
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
