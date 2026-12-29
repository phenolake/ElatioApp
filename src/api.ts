import { File as FsFile } from 'expo-file-system';

// Talks to BuyerJourney (same database as the website). The login cookie is kept by Android,
// so the team stays signed in (the server keeps logins for 30 days).
export const BASE = 'https://buyerjourney.workflowcloud.in';

export class LoginRequired extends Error {}

let onLoginRequired: (() => void) | null = null;
export function setLoginRequiredHandler(fn: () => void) {
  onLoginRequired = fn;
}

async function handle(res: Response) {
  let data: any = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = null;
  }
  if (res.status === 401) {
    onLoginRequired?.();
    throw new LoginRequired('Please log in again.');
  }
  if (!data) {
    // Usually the Cloudflare page or the login page (HTML) instead of JSON
    throw new Error(res.ok ? 'Unexpected answer from the server.' : `Server error (${res.status}). Try again.`);
  }
  if (!res.ok || data.error) throw new Error(data.error || `Server error (${res.status})`);
  return data;
}

function netError(e: any): never {
  if (e instanceof LoginRequired) throw e;
  if (e?.message && !/Network request failed/i.test(e.message)) throw e;
  throw new Error('No internet connection. Check mobile data or Wi-Fi and try again.');
}

export async function get<T = any>(path: string): Promise<T> {
  try {
    // Never reuse a stored copy: Android's HTTP cache was serving old attendance/task data.
    const url = BASE + path + (path.includes('?') ? '&' : '?') + '_=' + Date.now();
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      headers: { Accept: 'application/json', 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
    });
    return await handle(res);
  } catch (e) {
    netError(e);
  }
}

export async function post<T = any>(path: string, body: any): Promise<T> {
  try {
    const res = await fetch(BASE + path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    return await handle(res);
  } catch (e) {
    netError(e);
  }
}

export async function del<T = any>(path: string): Promise<T> {
  try {
    const res = await fetch(BASE + path, { method: 'DELETE', credentials: 'include', headers: { Accept: 'application/json' } });
    return await handle(res);
  } catch (e) {
    netError(e);
  }
}

export async function upload<T = any>(path: string, file: { uri: string; name: string; type: string }, fields: Record<string, string>): Promise<T> {
  const fd = new FormData();
  Object.entries(fields).forEach(([k, v]) => fd.append(k, v));
  // Expo's fetch (the app's global fetch) can't send React Native's { uri, name, type } parts
  // ("Unsupported FormDataPart implementation"). Give it a part that can read its own bytes.
  const part = { name: file.name, type: file.type, bytes: () => new FsFile(file.uri).bytes() };
  fd.append('file', part as any);
  try {
    const res = await fetch(BASE + path, { method: 'POST', credentials: 'include', headers: { Accept: 'application/json' }, body: fd });
    return await handle(res);
  } catch (e) {
    netError(e);
  }
}

export type User = {
  empid: string | number;
  username: string;
  fullname: string;
  role: string;
  team: string;
  is_admin: boolean;
  is_head: boolean;
};

export type Attendance = { id: number; time_in: string; time_out: string; status: string; late_by: string; overtime: string } | null;
export type PhotoFlags = { id: number | null; photo: boolean; video: boolean; subah: boolean; hisab: boolean; site_enter: boolean; site_exit: boolean };
export type TrackRow = { id: number; place: string; entry: string; exit: string; description: string; type: string; from: string; to: string; km: number | null; /** Photo ids, open with /api/m/file/<id> */ arrive_photo?: number | null; leave_photo?: number | null; /** Minutes (running entries: until now), and why a time is red. From servers with journey: true */ mins?: number | null; start_flag?: string; end_flag?: string; site?: boolean };
export type DaySummary = { visit: number; travel: number; lunch: number; work: number; total: number | null; check_in: string; check_out: string; sites: { place: string; mins: number }[]; red: number; visits?: number; boxes?: PhotoBox[]; /** Minutes without any record */ gap?: number; gaps?: { after: number; start: string; end: string; mins: number; open: boolean }[] };
/** Start and End photo of one entry. row = its id */
export type PhotoBox = { row: number; title: string; start: string; start_photo: number | null; end: string; end_photo: number | null; /** Left without Travel: no photo of leaving */ end_missing?: boolean };
export type Me = {
  user: User;
  today: string;
  now: string;
  shift: { in: string; out: string; weekly_off: string };
  attendance: Attendance;
  photos: PhotoFlags;
  open_site: TrackRow | null;
  /** What is running now in the Day Tracker (Visit, Travel, Lunch or Work). Missing on older servers. */
  open_entry?: TrackRow | null;
  tracker_count: number;
  /** Home-screen buttons admin allows for this person (set in BuyerJourney → Users). Missing on older servers. */
  buttons?: ButtonKey[];
};
export type ButtonKey = 'attendance' | 'photos' | 'tracker' | 'tasks' | 'payment' | 'team' | 'team_tasks' | 'web';
export type Task = {
  id: string;
  name: string;
  client: string;
  assigned_to: string;
  status: string;
  priority: string;
  task_date: string;
  deadline: string;
  time: string;
  done_date: string;
  contact: string;
  mobile: string;
  frequency: string;
  category: string;
  remarks: string;
  ext_status: string;
  ext_reason: string;
  ext_by: string;
  photo_required?: boolean;
  video_required?: boolean;
  files?: TaskFile[];
  /** 'Pass' / 'Fail' when known. Fail: the head didn't answer an extension request within 24 hours. */
  result?: string;
  /** Head's 24-hour task: the member's task it is about, and the open request to answer. */
  request_for?: string;
  request?: { id: string; name: string; by: string; reason: string; deadline: string };
};
export type TaskFile = { id: number; kind: 'photo' | 'video' | string; date: string; time: string; is_video: boolean; by: string };
