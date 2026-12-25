interface GHUser {
  id: number;
  login: string;
  avatar_url: string;
  name?: string | null;
  bio?: string | null;
  location?: string | null;
  company?: string | null;
  followers?: number | null;
  following?: number | null;
  public_repos?: number | null;
  html_url?: string;
  description?: string | null;
  language?: string | null;
  stargazers_count?: number;
}

interface AppElement extends HTMLElement {
  href: string;
  src: string;
  value: string;
  disabled: boolean;
  checked: boolean;
  dataset: DOMStringMap;
  alt: string;
  name: string;
  open: boolean;
}

declare const chrome: any;
