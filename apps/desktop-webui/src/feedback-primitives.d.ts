export const ICON_SIZE: Readonly<{ inline: 14; control: 16; display: 20 }>;
export function iconStrokeWidth(size: number): number;
export function pendingDots(): string;
export function sharedIcon(name: string, size?: number, fallbackPath?: string, extraClass?: string): string | undefined;
