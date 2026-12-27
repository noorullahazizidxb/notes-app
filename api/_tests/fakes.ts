/** In-memory stand-ins for Prisma and the Vercel request/response pair, used by API tests only. */
import type { VercelRequest, VercelResponse } from '@vercel/node';

export type FakeUser = {
  id: string;
  email: string;
  password: string | null;
  googleId: string | null;
  name: string | null;
};

export type FakeNote = {
  id: string;
  userId: string;
  title: string;
  content: string;
  tagsJson: string;
  isFavorite: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const users: FakeUser[] = [];
const notes: FakeNote[] = [];
let sequence = 0;

const uniqueViolation = (): Error => Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });

const matches = <T extends object>(row: T, where: Partial<T>): boolean =>
  Object.entries(where).every(([key, value]) => row[key as keyof T] === value);

export const db = {
  user: {
    findUnique: async ({ where }: { where: Partial<FakeUser> }) => users.find((u) => matches(u, where)) ?? null,
    create: async ({ data }: { data: Partial<FakeUser> & { email: string } }) => {
      if (users.some((u) => u.email === data.email)) throw uniqueViolation();
      const user: FakeUser = { id: `u${++sequence}`, password: null, googleId: null, name: null, ...data };
      users.push(user);
      return user;
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<FakeUser> }) => {
      const user = users.find((u) => u.id === where.id);
      if (!user) throw Object.assign(new Error('Record not found'), { code: 'P2025' });
      return Object.assign(user, data);
    },
  },
  note: {
    findUnique: async ({ where }: { where: { id: string } }) => notes.find((n) => n.id === where.id) ?? null,
    findMany: async ({ where }: { where: { userId?: string; id?: { in: string[] } } }) =>
      notes.filter((n) => (where.id ? where.id.in.includes(n.id) : n.userId === where.userId)),
    createMany: async ({ data }: { data: Array<Partial<FakeNote> & { userId: string; title: string }> }) => {
      for (const row of data) await db.note.create({ data: row });
      return { count: data.length };
    },
    updateMany: async ({ where, data }: { where: { id: string; userId: string; updatedAt: Date }; data: Partial<FakeNote> }) => {
      const note = notes.find(
        (n) => n.id === where.id && n.userId === where.userId && n.updatedAt.getTime() === where.updatedAt.getTime(),
      );
      if (note) Object.assign(note, data, { updatedAt: new Date(note.updatedAt.getTime() + 1) });
      return { count: note ? 1 : 0 };
    },
    count: async ({ where }: { where: { userId: string } }) => notes.filter((n) => n.userId === where.userId).length,
    create: async ({ data }: { data: Partial<FakeNote> & { userId: string; title: string } }) => {
      if (data.id && notes.some((n) => n.id === data.id)) throw uniqueViolation();
      const note: FakeNote = {
        id: `n${++sequence}`,
        content: '',
        tagsJson: '[]',
        isFavorite: false,
        createdAt: new Date(),
        updatedAt: new Date(),
        ...data,
      };
      notes.push(note);
      return note;
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<FakeNote> }) => {
      const note = notes.find((n) => n.id === where.id);
      if (!note) throw Object.assign(new Error('Record not found'), { code: 'P2025' });
      return Object.assign(note, data, { updatedAt: new Date() });
    },
    delete: async ({ where }: { where: { id: string } }) => {
      const index = notes.findIndex((n) => n.id === where.id);
      if (index < 0) throw Object.assign(new Error('Record not found'), { code: 'P2025' });
      return notes.splice(index, 1)[0];
    },
  },
  $transaction: async (operations: Promise<unknown>[]) => Promise.all(operations),
};

export const resetDb = (): void => {
  users.length = 0;
  notes.length = 0;
};

export const allUsers = (): FakeUser[] => users;

type CallOptions = {
  method?: string;
  body?: unknown;
  headers?: Record<string, string>;
  query?: Record<string, string>;
};

export type CallResult = {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
  headers: Record<string, string | string[]>;
  /** `name=value` pair of the session cookie, ready to send back in a Cookie header. */
  cookie: string;
};

export const call = async (
  handler: (req: VercelRequest, res: VercelResponse) => unknown,
  { method = 'POST', body, headers = {}, query = {} }: CallOptions = {},
): Promise<CallResult> => {
  const responseHeaders: Record<string, string | string[]> = {};
  const result: CallResult = { status: 200, body: undefined, headers: responseHeaders, cookie: '' };
  const res = {
    status(code: number) {
      result.status = code;
      return res;
    },
    json(value: unknown) {
      result.body = value;
      return res;
    },
    setHeader(name: string, value: string | string[]) {
      responseHeaders[name.toLowerCase()] = value;
      return res;
    },
    end() {
      return res;
    },
  };
  const req = {
    method,
    body,
    query,
    headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
  };
  await handler(req as unknown as VercelRequest, res as unknown as VercelResponse);
  const setCookie = responseHeaders['set-cookie'];
  result.cookie = String(Array.isArray(setCookie) ? setCookie[0] : (setCookie ?? '')).split(';')[0];
  return result;
};
