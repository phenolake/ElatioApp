import { File, Paths } from 'expo-file-system';

// The client / site a member has fixed for their next expenses. Kept on this phone, one per cash book.
const file = () => new File(Paths.document, 'fixed-clients.json');

function readAll(): Record<string, string> {
  try {
    const f = file();
    return (f.exists && JSON.parse(f.textSync())) || {};
  } catch {
    return {};
  }
}

export const getFixedClient = (bookId: string): string => readAll()[bookId] || '';

/** Pass '' to remove the fixed client. Throws if the phone could not save it. */
export function setFixedClient(bookId: string, clientId: string) {
  const all = readAll();
  if (clientId) all[bookId] = clientId;
  else delete all[bookId];
  file().writeSync(JSON.stringify(all));
}
