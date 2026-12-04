import type { SourcesMap, Source } from './types';
/**
 * Footnote numbering for one page. Call add() in display order in the page
 * frontmatter (deterministic), then components only look up numbers.
 */
export class Notes {
  private order: string[] = [];
  constructor(public sources: SourcesMap) {}
  add(ids: string[] | undefined | null): number[] {
    const out: number[] = [];
    for (const id of ids ?? []) {
      if (!this.sources[id]) continue;
      let i = this.order.indexOf(id);
      if (i < 0) { this.order.push(id); i = this.order.length - 1; }
      out.push(i + 1);
    }
    return out;
  }
  nums(ids: string[] | undefined | null): number[] { return this.add(ids); }
  list(): { n: number; s: Source }[] { return this.order.map((id, i) => ({ n: i + 1, s: this.sources[id] })); }
}
