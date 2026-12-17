export interface SourceItem {
  url: string;
  title: string;
  summary: string | null;
  category: string | null;
  publishedOn: string;
}

export interface FetchContext {
  fetch: typeof fetch;
  known: (url: string) => boolean;
  // Nothing from this source is stored yet; a paging source then reads its newest page only.
  firstRun: boolean;
}

export interface Source {
  id: string;
  label: string;
  home: string;
  fetchItems(ctx: FetchContext): Promise<SourceItem[]>;
}
