const PATHS: Record<string, string> = {
  search: `<circle cx="11" cy="11" r="6.5"></circle><path d="M16 16.5 20 20.5"></path>`,
  download: `<path d="M12 4v10"></path><path d="m8 10 4 4 4-4"></path><path d="M5 19h14"></path>`,
  link: `<path d="M10 13a5 5 0 0 0 7.07.07l1.83-1.83a5 5 0 0 0-7.07-7.07L10.5 5.5"></path><path d="M14 11a5 5 0 0 0-7.07-.07L5.1 12.76a5 5 0 0 0 7.07 7.07l1.33-1.33"></path>`,
  trash: `<path d="M4.5 7h15"></path><path d="M9 7V5.2A1.2 1.2 0 0 1 10.2 4h3.6A1.2 1.2 0 0 1 15 5.2V7"></path><path d="m7.5 7 .7 12.2A1.5 1.5 0 0 0 9.7 20.5h4.6a1.5 1.5 0 0 0 1.5-1.3L16.5 7"></path>`,
  lock: `<rect x="5.5" y="10.5" width="13" height="9" rx="2"></rect><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"></path>`,
  film: `<rect x="4" y="4" width="16" height="16" rx="2"></rect><path d="M8 4v16M16 4v16M4 8.5h4M4 12h4M4 15.5h4M16 8.5h4M16 12h4M16 15.5h4"></path>`,
  plus: `<path d="M12 5v14M5 12h14"></path>`,
  close: `<path d="M6 6 18 18M18 6 6 18"></path>`,
  spark: `<path d="M12 3.5 13.6 9 19 10.5 13.6 12 12 17.5 10.4 12 5 10.5 10.4 9Z"></path>`,
  image: `<rect x="4" y="5" width="16" height="14" rx="2"></rect><path d="m4 15 4.2-4.2a1 1 0 0 1 1.4 0L14 15"></path><path d="m13 14 1.3-1.3a1 1 0 0 1 1.4 0L20 16.5"></path><circle cx="9" cy="9" r="1"></circle>`,
};

export function icon(name: keyof typeof PATHS | string): string {
  return `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${PATHS[name] ?? ""}</svg>`;
}
