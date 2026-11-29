export function newestStatusTitle(status: string | undefined): string | undefined {
  return status?.split(/\n\s*\n/u).findLast((paragraph) => paragraph.trim()) ?? status;
}
