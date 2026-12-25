/** The signed-in account, re-read from the database so role and verification are current. */
export default defineEventHandler(async (event) => {
  const user = await requireUser(event);
  return { user: toSessionUser(user) };
});
