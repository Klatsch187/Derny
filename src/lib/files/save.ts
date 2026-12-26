import { host } from '../host';

/** Hands a generated file to the person: a download in the browser, a save dialog in the app. */
export const saveFile = (name: string, content: string | Uint8Array, type: string) => void host.saveFile(name, content, type);

export const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48) || 'ride';
