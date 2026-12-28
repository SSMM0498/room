/** What can be made from the page "Create" (`/publish`), in the order of its cards. The last ones are for administrators. */
export const CREATE_TYPES = ['circuit', 'model', 'tutorial', 'path', 'live'] as const;
export const ADMIN_CREATE_TYPES = ['course', 'official-path', 'product'] as const;
export type CreateType = (typeof CREATE_TYPES)[number] | (typeof ADMIN_CREATE_TYPES)[number];

/** Those published for others: they take a verified address. */
export const NEEDS_VERIFIED: CreateType[] = ['tutorial', 'path', 'live'];

/** These are made elsewhere: their card leads there. */
export const CREATE_ELSEWHERE: Partial<Record<CreateType, string>> = {
  circuit: '/arduino', model: '/design', product: '/admin?tab=shop&create=1',
};
