export type SearchResult = {
  id: string;
  title: string;
  subtitle: string;
  type: string;
  url: string;
  icon: string;
  metadata: Record<string, unknown>;
};

export type SearchGroup = {
  type: string;
  label: string;
  results: SearchResult[];
};

export type SearchResponse = {
  query: string;
  groups: SearchGroup[];
};
